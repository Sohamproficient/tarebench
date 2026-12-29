import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {cases, ScaleStream, fromHex, hex, validate, replay} from "../src/index.mjs";

const example = name => JSON.parse(readFileSync(new URL("../examples/"+name+".json",import.meta.url),"utf8"));
const valid = () => structuredClone(cases[1]);
test("examples are the same fixtures shipped in the lab", () => {
  assert.deepEqual(example("disconnect"),cases[1]);
  assert.deepEqual(example("cas-type2"),cases[8]);
});
test("negative control flags only the unit mistake", () => {
  const result = replay(example("wrong-unit.fail"));
  assert.deepEqual(result.results.filter(r=>!r.pass).map(({step,actual})=>[step.ms,step.grams,actual.grams]),[[300,"1250","1.25"]]);
  assert.equal(result.ok,false);
  assert.equal(result.passed,3);
});
test("custom decoder cannot pass by labelling every snapshot usable", () => {
  const result = replay(valid(), options => new class extends ScaleStream {
    get current() { return {...super.current,usable:true}; }
  }(options));
  assert.deepEqual(result.results.map(r=>r.pass),[true,false,false,false,true]);
});
test("basis is optional, null explicitly asserts no basis", () => {
  const item = valid();
  delete item.steps[0].basis;
  assert.equal(replay(item).ok,true);
  item.steps[0].basis = null;
  assert.equal(replay(item).ok,false);
});
test("validate rejects ambiguous events, disconnected bytes, unknown properties and malformed labels", () => {
  for (const patch of [
    {steps:[]},{steps:null},{steps:Array(1001).fill(valid().steps[0])},{note:" \n"},
    {format:"tarebench/2"},{title:"\u202Efake"},{title:"a".repeat(81)},{note:"b".repeat(401)},
    {settings:{}},{settings:{profile:"pd2-6"}},{unexpected:"hello"}
  ]) assert.throws(() => validate({...valid(),...patch}));
  for (const patch of [
    {ms:-1},{ms:86400001},{ms:0.05},{hex:""},{event:"tick"},{state:"OK"},
    {state:null},{basis:"actual"},{grams:"-1"},{grams:3},{grams:"0.0"},
    {grams:"012"},{grams:"1.0000000001"},{grams:"1e3"},{other:true}
  ]) {
    const item = valid();
    Object.assign(item.steps[0],patch);
    assert.throws(() => validate(item),JSON.stringify(patch));
  }
  for (const event of ["reconnect","disconnect","tick"]) {
    const item = valid(); item.steps[2].event = event;
    assert.throws(() => validate(item));
  }
  const item = valid();
  item.steps[2].ms = 1;
  assert.throws(() => validate(item));
  item.steps = Array(1000).fill(item.steps[0]);
  assert.equal(validate(item),item);
});
test("hex is reversible, bounded and strict", () => {
  assert.equal(hex(fromHex("ab 01 CD")),"AB 01 CD");
  assert.equal(fromHex("00 ".repeat(511)+"FF").length,512);
  for (const value of [null,5,undefined,"","00 "," 00","A","GG","0x00","AA\t00","FF  01","FF ".repeat(512)+"00"])
    assert.throws(() => fromHex(value));
});
