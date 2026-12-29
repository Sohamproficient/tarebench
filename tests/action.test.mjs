import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, symlinkSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {cases, compare, inputs, VERSION, sampleCart} from "tarebench";

const fixture = name => readFileSync(new URL("../examples/" + name, import.meta.url), "utf8");
const good = fixture("disconnect.observed.json");
const action = fileURLToPath(new URL("../action.mjs", import.meta.url));
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "tarebench runner "));
  t.after(() => rmSync(dir, {force:true, recursive:true}));
  const root = join(dir, "workspace");
  mkdirSync(root);
  writeFileSync(join(root,"good.json"), good);
  writeFileSync(join(root,"bad.json"), fixture("disconnect.unsafe.json"));
  writeFileSync(join(root,"case.json"), "\uFEFF" + fixture("disconnect.json"));
  writeFileSync(join(dir,"outside.json"), good);
  let count = 0;
  function run(scenario, observations) {
    const output = join(dir,"output-" + ++count);
    const summary = output + "-summary";
    const env = {...process.env, GITHUB_WORKSPACE:root, GITHUB_OUTPUT:output, GITHUB_STEP_SUMMARY:summary,
      INPUT_SCENARIO:scenario, INPUT_OBSERVATIONS:observations};
    const result = spawnSync(process.execPath,[action],{env,cwd:dir,encoding:"utf8",timeout:10000});
    assert.ifError(result.error);
    assert.equal(result.stderr,"");
    const read = file => existsSync(file) ? readFileSync(file,"utf8") : "";
    return {status:result.status, log:result.stdout, output:read(output), summary:read(summary)};
  }
  return {root,dir,run};
}

test("the public package entry and the case 02 input-only fixture stay in sync", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json",import.meta.url)));
  assert.equal(pkg.version,VERSION);
  assert.deepEqual(inputs(cases[1]),JSON.parse(fixture("disconnect.inputs.json")));
  assert.equal(compare(cases[1],JSON.parse(good)).ok,true);
});

test("the action checks a numbered case and a local case from a different working directory", t => {
  const {run} = setup(t);
  for (const name of ["02","case.json"]) {
    const result = run(name,"good.json");
    assert.equal(result.status,0,result.log);
    assert.equal(result.output,"passed=5\ntotal=5\nfirst-mismatch=0\n");
    assert.match(result.summary,/5 of 5/);
  }
});

test("a stale sale fails at the correct time without echoing input or injecting commands", t => {
  const {run,root} = setup(t);
  const bad = JSON.parse(fixture("disconnect.unsafe.json"));
  bad[1].usable = "\n::warning::private-value";
  writeFileSync(join(root,"crafted.json"), JSON.stringify(bad));
  for (const name of ["bad.json","crafted.json"]) {
    const result = run("2",name);
    assert.equal(result.status,1);
    assert.equal(result.output,"passed=4\ntotal=5\nfirst-mismatch=2\n");
    assert.match(result.log,/::error::Step 2 at 200 ms differs in usable/);
    assert.doesNotMatch(result.log+result.summary,/warning|private-value/);
  }
});

test("missing, misaligned, oversized and contradictory inputs cannot produce a pass", t => {
  const {run,root} = setup(t);
  writeFileSync(join(root,"lie.json"),fixture("wrong-unit.fail.json"));
  writeFileSync(join(root,"huge.json")," ".repeat(2_000_001));
  writeFileSync(join(root,"bad-json"),"private-value");
  writeFileSync(join(root,"late.json"),good.replace('"ms": 200','"ms": 201'));
  for (const pair of [["","good.json"],["2",""],["999","good.json"],["lie.json","good.json"],
    ["2","late.json"],["2","bad-json"],["2","huge.json"],["2","../outside.json"],["2",join(root,"good.json")]]) {
    const result = run(...pair);
    assert.equal(result.status,2,pair.join(" "));
    assert.equal(result.output,"");
    assert.doesNotMatch(result.log,/private-value/);
  }
});

test("resolve file links before checking the workspace boundary",{skip:process.platform==="win32"},t => {
  const {run,root,dir} = setup(t);
  symlinkSync(join(dir,"outside.json"),join(root,"link.json"));
  assert.equal(run("2","link.json").status,2);
});

test("cart jobs identify the first lost edit and can require amount coverage",t=>{
  const {run,root}=setup(t);
  const save=rows=>writeFileSync(join(root,"cart.json"),JSON.stringify(rows));
  save(sampleCart());
  assert.equal(run("cart-bill","cart.json").status,0);
  const lost=sampleCart({keepEdit:false});
  lost[0].note="private";
  save(lost);
  const failed=run("cart","cart.json");
  assert.equal(failed.status,1);
  assert.match(failed.output,/first-mismatch=7\n/);
  assert.match(failed.log,/Step 7 at 1210 ms differs in grams, writes, amountPaise/);
  assert.doesNotMatch(failed.log+failed.summary,/private|750|330|6600/);
  save(sampleCart().map(({ms,grams,writes})=>({ms,grams,writes})));
  assert.match(run("cart","cart.json").summary,/Quantities and writes only/);
  assert.equal(run("cart-bill","cart.json").status,2);
});
