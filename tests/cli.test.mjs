import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {cases,compare,inputs,VERSION} from "../src/index.mjs";

const root = fileURLToPath(new URL("../",import.meta.url));
function run(args, input, expected = 0, script = "bin/tarebench.mjs") {
  const result = spawnSync(process.execPath,[script,...args],{cwd:root,encoding:"utf8",input,timeout:10000});
  assert.ifError(result.error);
  assert.equal(result.status,expected,JSON.stringify(args)+"\n"+result.stderr+"\n"+result.stdout.slice(0,500));
  return expected === 2 ? result.stderr : result.stdout;
}
const example = name => readFileSync(new URL("../examples/"+name+".json",import.meta.url),"utf8");

test("CLI exports a reproducible fixture and reports version and totals", () => {
  assert.equal(run(["--version"]).trim(),VERSION);
  assert.equal(run(["list"]).trim().split("\n").length,cases.length);
  assert.deepEqual(JSON.parse(run(["export","2"])),cases[1]);
  const result = JSON.parse(run(["verify","--json"]));
  assert.equal(result.ok,true);
  assert.equal(result.results.length,20);
  assert.equal(result.results.reduce((n,c)=>n+c.total,0),100);
  assert.match(run(["verify","examples/disconnect.json","examples/cas-type2.json"]),/10 checks/);
});
test("numbers from the case browser work as printed and errors identify the step", () => {
  assert.deepEqual(JSON.parse(run(["export","01"])),cases[0]);
  assert.deepEqual(JSON.parse(run(["inputs","02"])),inputs(cases[1]));
  assert.match(run(["compare","02"],example("disconnect.unsafe"),1),/step 2 · 200ms usable/);
  for (const id of ["00","021","2.0"]) assert.match(run(["export",id],"",2),/Choose a case/);
});
test("negative control returns 1, malformed usage returns 2", () => {
  assert.match(run(["verify","examples/wrong-unit.fail.json"],"",1),/300ms grams expected "1250" got "1.25"/);
  for (const args of [["export","0"],["export","-1"],["decode","pd2-6"],["decode","ascii","kg"],
                       ["verify","package.json"],["verify","bin"],["compare","2"],["missing"]]) {
    assert.match(run(args,"[]",2),/TareBench/);
  }
});
test("CLI decode handles raw records and detects truncation at EOF", () => {
  const out = run(["decode"],"US,GS 50g\r\nST,NT 0.50kg\r\nBAD\n");
  const rows = out.trim().split("\n").map(x=>JSON.parse(x));
  assert.deepEqual(rows.map(row=>row.state),["moving","stable","invalid"]);
  assert.equal(rows[1].grams,"500");
  assert.equal(JSON.parse(run(["decode","pd2-5","lb","2"],"\x0201234\r")).grams,"5597.3298458");
  assert.match(run(["decode"],"ST,GS 1k",2),/Truncated/);
});
test("external path rejects missing snapshots and bad timestamps", () => {
  const rows = JSON.parse(example("disconnect.observed"));
  assert.equal(compare(cases[1],rows).ok,true);
  assert.throws(()=>compare(cases[1],rows.slice(1)),/one snapshot/);
  rows[1].ms++;
  assert.throws(()=>compare(cases[1],rows),/misaligned/);
  assert.match(run(["compare","2"]," ".repeat(2000001),2),/2 MB/);
});
test("input-only fixtures contain no answers and are detached from source", () => {
  const fixture = inputs(cases[1]);
  assert.deepEqual(fixture,JSON.parse(example("disconnect.inputs")));
  for (const step of fixture.steps) assert.deepEqual(Object.keys(step),step.hex?["ms","hex"]:["ms","event"]);
  fixture.steps[0].ms=99;
  assert.equal(cases[1].steps[0].ms,0);
});
test("external app workflow and incorrect usable decision", () => {
  const clean = run(["inputs","examples/disconnect.json"]);
  assert.deepEqual(JSON.parse(clean),JSON.parse(example("disconnect.inputs")));
  const actual = run([],clean,0,"examples/pos-adapter.mjs");
  assert.deepEqual(JSON.parse(actual),JSON.parse(example("disconnect.observed")));
  assert.match(run(["compare","2"],actual),/PASS/);
  const bad = JSON.parse(run(["compare","2","--json"],example("disconnect.unsafe"),1));
  assert.equal(bad.ok,false);
  assert.deepEqual(bad.results[0].results[1].differences,["usable"]);
  assert.match(run(["compare","2"],example("disconnect.unsafe"),1),/200ms usable expected false got true/);
});
test("an inconsistent case is unfit for comparison or input export, but verify still explains it", () => {
  const path = "examples/wrong-unit.fail.json";
  assert.match(run(["inputs",path],"",2),/300 ms.*grams expected "1250", decoded "1.25"/);
  assert.match(run(["compare",path],"[]",2),/conflicts with the reference at step 2/);
  assert.equal(JSON.parse(run(["verify",path,"--json"],"",1)).results[0].passed,3);
});
