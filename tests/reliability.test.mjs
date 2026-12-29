import assert from "node:assert/strict";
import test from "node:test";
import {ScaleStream, VirtualScale, LoadLatch, validate, compare, cases, hex, fromHex} from "../src/index.mjs";

const bytes = s => new TextEncoder().encode(s);

for (const [name,settings,prefix,mid,tail,clean] of [
  ["text",{},"ST,GS 1","2","50g\r","ST,GS 250g\r"],
  ["CAS",{profile:"pd2-5",unit:"kg",places:3},"\x0201","2","50\r","\x0200250\r"]
]) {
  test(name+" · slow fragments cannot produce a stale 1,250 g reading", () => {
    const stream = new ScaleStream(settings);
    stream.feed(bytes(prefix),0);
    stream.feed(bytes(mid),1999);
    stream.feed(bytes(tail),3998);
    assert.equal(stream.current.usable,false);
    assert.equal(stream.current.state,"invalid");
    stream.feed(bytes(clean),4000);
    assert.equal(stream.current.grams,"250");
  });
  test(name+" · the first byte starts an inclusive frame deadline", () => {
    const stream = new ScaleStream({...settings,timeoutMs:500});
    stream.feed(bytes(prefix),100);
    stream.feed(bytes(mid),510);
    assert.equal(stream.tick(599).state,"partial");
    assert.equal(stream.tick(600).state,"stale");
    const records = stream.feed(bytes(tail+clean),601);
    assert.deepEqual(records.map(r=>r.grams),[null,"250"]);
    stream.feed(bytes(prefix),700);
    stream.feed(bytes(mid),800);
    stream.feed(bytes(tail),1199);
    assert.equal(stream.current.grams,"1250");
  });
}

test("invalid virtual load edits cancel the pending weight", () => {
  const sim = new VirtualScale();
  sim.send("settle",500);
  assert.throws(()=>sim.send("settle",0));
  assert.equal(sim.available,null);
  assert.equal(sim.take(),null);
  sim.send("settle",125);
  assert.equal(sim.take(),"125");
  assert.deepEqual(sim.basket,[125]);
});
test("invalid adapter data cannot silently rearm a previous item", () => {
  const latch = new LoadLatch();
  const good = {state:"stable",grams:"350",usable:true};
  latch.observe({state:"zero",grams:"0",usable:true});
  assert.equal(latch.observe(good),null);
  latch.observe({state:"zero",grams:"0",usable:false});
  assert.equal(latch.observe(good),"350");
  latch.observe(null);
  assert.equal(latch.observe(good),null);
});
test("an offline weight cannot pass by agreeing with a faulty expectation", () => {
  const step={ms:0,event:"disconnect",state:"stable",grams:"500"};
  assert.throws(()=>compare({...cases[0],steps:[step]},[{...step,usable:true}]),/offline/i);
});
test("impossible expected measurements are rejected before evaluating an adapter", () => {
  const base = {ms:0,hex:"0D",state:"stable",grams:"500"};
  for (const extra of [{state:"offline"},{state:"invalid"},{state:"stale"},{state:"negative"},
    {state:"zero"},{grams:null},{grams:"0"},{grams:"1000000.000000001"},{grams:"1000001"},
    {state:"unverified",grams:null},{state:"moving",grams:null},{state:"zero",grams:null}]) {
    assert.throws(()=>validate({...cases[0],steps:[{...base,...extra}]}),/step 1/);
  }
  assert.throws(()=>validate({...cases[0],steps:Array(1)}),/step 1/);
  assert.throws(()=>validate({...cases[8],steps:[{...base,basis:"gross"}]}),/step 1/);
  assert.throws(()=>validate({...cases[8],steps:[{...base,state:"moving"}]}),/step 1/);
});
test("byte conversion never silently truncates an out-of-range value", () => {
  assert.equal(hex([0,2,255]),"00 02 FF");
  for (const bad of [[256],[-1],[1.5],["5"],Array(1),"AB",{}]) assert.throws(()=>hex(bad));
  assert.deepEqual(fromHex(hex(Uint8Array.of(0,128,255))),Uint8Array.of(0,128,255));
});
