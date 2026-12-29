import test from "node:test";
import assert from "node:assert/strict";
import {cases,validate,inputs,compare,replay,ScaleStream} from "../src/index.mjs";

const stable = {ms:0,hex:"53 54 2C 47 53 20 31 67 0D",state:"stable",grams:"1",basis:"gross"};
const tick = (ms,grams="1") => ({ms,event:"tick",state:"stable",grams});
const echoed = item => item.steps.map(({ms,state,grams,basis}) => ({ms,state,grams,basis,usable:state==="stable"}));

const conflicts = [
  ["a tick before the first byte", [tick(0,"500")]],
  ["a blank line before a measurement", [{...stable,hex:"0D 0A"}]],
  ["motion invented in silence", [stable,{...tick(500),state:"moving"}]],
  ["a weight change with no new data", [stable,tick(50,"2")]],
  ["a gross-to-net change with no new data", [stable,{...tick(1500),basis:"net"}]],
  ["an expired reading", [stable,tick(2000)]],
  ["a blank separator refreshing the clock", [stable,{...stable,ms:1999,hex:"0A"},tick(2000)]],
  ["a valid-looking suffix after a partial timeout", [
    {ms:0,hex:"53 54",state:"partial",grams:null},{...stable,ms:2000,hex:"2C 47 53 20 31 67 0D"}]],
  ["a fabricated reading after reconnect", [
    stable,{ms:10,event:"disconnect",state:"offline",grams:null},
    {ms:11,event:"connect",state:"waiting",grams:null},tick(12)]],
  ["a wrong unit conversion on a real frame", [{...stable,grams:"1000"}]],
  ["a missing decimal position in a CAS reading", [{ms:0,hex:"02 30 30 30 35 30 0D",state:"stable",grams:"500"}],
    {profile:"pd2-5",unit:"kg",places:3}],
  ["an ignored custom deadline", [stable,tick(100)],{profile:"ascii",timeoutMs:100}]
];

for (const [name,steps,settings={profile:"ascii"}] of conflicts) {
  test("reject "+name+" before testing an external app", () => {
    const item = {...cases[0],steps,settings};
    const error = new RegExp("conflicts with the reference at step "+steps.length+" \\("+steps.at(-1).ms+" ms\\)");
    assert.equal(replay(item).ok,false);
    assert.throws(()=>validate(item),error);
    assert.throws(()=>inputs(item),error);
    assert.throws(()=>compare(item,echoed(item)),error);
    let called = false;
    assert.throws(()=>replay(item,options=>{ called = true; return new ScaleStream(options); }),error);
    assert.equal(called,false);
  });
}
test("equal timestamps, omitted basis, CR completion, exact expiry and reset can agree", () => {
  const item = {...cases[0],steps:[
    {ms:0,hex:stable.hex.slice(0,-3),state:"partial",grams:null},
    {...stable,hex:"0D"},tick(0),tick(1999),
    {ms:2000,event:"tick",state:"stale",grams:null},{...stable,ms:2000}
  ]};
  assert.equal(validate(item),item);
  assert.equal(compare(item,echoed(item)).ok,true);
  assert.equal(inputs(item).steps.length,6);
});
test("matching golden fixtures pass the adapter gate even with omitted basis", () => {
  for (const item of cases) {
    const copy = structuredClone(item);
    for (const step of copy.steps) delete step.basis;
    assert.equal(compare(copy,echoed(copy)).ok,true);
    assert.equal(replay(copy,settings=>new ScaleStream(settings)).ok,true);
  }
});
test("an edited answer is checked again after a previous pass", () => {
  const item = structuredClone(cases[1]);
  assert.equal(compare(item,echoed(item)).ok,true);
  item.steps[0].grams = "1";
  assert.throws(()=>compare(item,echoed(item)),/step 1/);
});
