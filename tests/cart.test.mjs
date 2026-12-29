import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {cartInputs,compareCart,sampleCart} from "tarebench";

const command=fileURLToPath(new URL("../bin/tarebench.mjs",import.meta.url));
function cli(args,status,input) {
  const run=spawnSync(process.execPath,[command,...args],{input,encoding:"utf8",timeout:10000});
  assert.ifError(run.error);
  assert.equal(run.status,status,run.stdout+run.stderr);
  return run.stdout;
}
const quantities = ()=>sampleCart().map(({ms,grams,writes})=>({ms,grams,writes}));

test("cart export is input-only, reusable and matches the CLI",()=>{
  const copy=cartInputs();
  assert.equal(copy.steps.length,13);
  assert.equal(copy.steps.filter(step=>"grams" in step).length,1);
  assert.equal(copy.steps.find(s=>s.action==="type").grams,750);
  assert.ok(copy.steps.every(s=>!("writes" in s || "amountPaise" in s)));
  assert.deepEqual(JSON.parse(cli(["cart-inputs"],0)),copy);
  copy.steps[0].frame="broken";
  copy.steps.length=1;
  assert.equal(cartInputs().steps[0].frame,"ST,NT 500g\r");
  assert.equal(compareCart(sampleCart()).passed,13);
});

test("a stable response cannot overwrite a typed value until the next button press",()=>{
  const check=compareCart(sampleCart({keepEdit:false}));
  assert.equal(check.ok,false);
  const bad=check.results.find(row=>!row.pass);
  assert.equal(bad.step.ms,1210);
  assert.equal(bad.actual.grams,330);
  assert.equal(bad.step.grams,750);
  assert.equal(bad.step.amountPaise-bad.actual.amountPaise,8400);
  assert.deepEqual(bad.differences,["grams","writes","amountPaise"]);
  const fixed=sampleCart();
  assert.deepEqual(fixed[6],{ms:1210,grams:750,writes:1,amountPaise:15000});
  assert.deepEqual(fixed[7],{ms:1250,grams:330,writes:2,amountPaise:6600});
  assert.deepEqual(fixed.at(-1),{ms:2500,grams:620,writes:3,amountPaise:12400});
});

test("detect old-port data, duplicate writes, stale totals and missing fresh reads independently",()=>{
  for (const [index,field,value] of [[10,"grams",999],[6,"writes",2],[6,"amountPaise",14999],[12,"grams",330]]) {
    const rows=sampleCart();
    rows[index][field]=value;
    const result=compareCart(rows);
    assert.equal(result.passed,12);
    assert.deepEqual(result.results[index].differences,[field]);
  }
});

test("reports strip extra keys and do not imply that unreported amounts passed",()=>{
  const rows=quantities();
  rows[0].note="private";
  const check=compareCart(rows);
  assert.equal(check.ok,true);
  assert.equal(check.amounts,false);
  assert.doesNotMatch(JSON.stringify(check),/private|amountPaise/);
  assert.throws(()=>compareCart(rows,{requireAmounts:true}),/amountPaise/);
  rows[0].amountPaise=10000;
  assert.throws(()=>compareCart(rows),/amountPaise at step 2/);
});

test("reject malformed, reordered, sparse or misleading data without mutating it",()=>{
  const rows=sampleCart();
  for(const invalid of [null,{},[],new Array(13),rows.slice(1),[...rows,rows[0]],rows.slice().reverse()]) {
    assert.throws(()=>compareCart(invalid),TypeError);
  }
  for(const field of ["grams","writes","amountPaise"]) {
    for(const value of [null,undefined,NaN,Infinity,-1,0.1,false,"500",[],2**53]) {
      const copy=sampleCart();
      copy[3][field]=value;
      assert.throws(()=>compareCart(copy),new RegExp(field));
    }
  }
  rows.forEach(Object.freeze);
  Object.freeze(rows);
  assert.equal(compareCart(rows).ok,true);
});

test("CLI makes an omitted price column, a real disagreement and invalid input distinguishable",()=>{
  const cliRows=JSON.stringify(quantities());
  assert.match(cli(["cart-check"],0,cliRows),/quantity and writes only/);
  cli(["cart-check","--amounts"],2,cliRows);
  const args=["cart-check","--json","--amounts"];
  assert.equal(JSON.parse(cli(args,0,"\uFEFF"+JSON.stringify(sampleCart()))).results[0].amounts,true);
  const unsafe=JSON.stringify(sampleCart({keepEdit:false}));
  assert.equal(JSON.parse(cli(args,1,unsafe)).ok,false);
  assert.match(cli(["cart-check"],1,unsafe),/step 7 · 1210ms grams expected 750 got 330/);
  for (const bad of ["[]","not json"," ".repeat(2_000_001)]) cli(["cart-check"],2,bad);
  cli(["cart-inputs","extra"],2);
  cli(["cart-check","--typo"],2);
});

test("the Posnic adapter fails closed on missing or incompatible input",()=>{
  const adapter=fileURLToPath(new URL("../examples/posnic-cart.mjs",import.meta.url));
  const here=fileURLToPath(new URL(".",import.meta.url));
  for (const args of [[],[here,"--other"],[here]]) {
    const child=spawnSync(process.execPath,[adapter,...args],{encoding:"utf8",timeout:10000});
    assert.ifError(child.error);
    assert.equal(child.status,2);
    assert.equal(child.stdout,"");
    assert.ok(child.stderr.length>0);
  }
});
