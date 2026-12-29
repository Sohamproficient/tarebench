import test from "node:test";
import assert from "node:assert/strict";
import {VirtualScale, LoadLatch, replay, PROFILES} from "../src/index.mjs";

for (const profile of Object.keys(PROFILES)) {
  test(profile+" · virtual load, duplicate, fault and recovery", () => {
    const v = new VirtualScale(profile);
    assert.equal(v.current.state,"zero");
    assert.equal(v.take(),null);
    v.send("move",500);
    assert.equal(v.take(),null);
    v.send("settle",500);
    assert.equal(v.take(),"500");
    assert.equal(v.take(),null);
    v.send("move",501); v.send("settle",501);
    assert.equal(v.take(),null);
    for (const fault of ["corrupt","overload","silence","disconnect"]) {
      v.send("clear");
      v.send("settle",250);
      assert.equal(v.available,"250");
      v.send(fault);
      assert.equal(v.take(),null);
      if (!v.online) {
        assert.throws(() => v.send("clear"));
        v.send("connect");
        assert.throws(() => v.send("silence"));
      }
      v.send("settle",250);
      assert.equal(v.take(),null);
    }
    v.send("clear"); v.send("settle",9999);
    assert.equal(v.take(),"9999");
    assert.deepEqual(v.basket,[500,9999]);
    const trace = JSON.parse(JSON.stringify(v.export()));
    assert.equal(replay(trace).ok,true);
    assert.equal(trace.steps.length,v.length);
    assert.ok(!("basket" in trace));
    const copy = v.basket;
    copy.push(42);
    assert.deepEqual(v.basket,[500,9999]);
    const exported = v.export();
    assert.throws(() => {exported.steps[0].ms=5;});
    exported.steps.length = 0;
    assert.equal(v.length,trace.steps.length);
  });
  test(profile+" · every virtual gram load is represented exactly", () => {
    for (let n = 1;n <= 9999;n++) {
      const v = new VirtualScale(profile);
      v.send("settle",n);
      assert.equal(v.current.grams,String(n));
      assert.equal(v.available,String(n));
    }
  });
}
test("trial limits, state transitions and fault events fail before mutation", () => {
  const v = new VirtualScale();
  for (const n of [0,1.5,10000,undefined,null,"5",Infinity,NaN]) assert.throws(() => v.send("move",n));
  for (const command of ["connect","reset","unknown"]) assert.throws(() => v.send(command));
  assert.equal(v.length,1);
  v.send("silence");
  assert.equal(v.last.ms,2000);
  assert.throws(() => v.send("silence"));
  while (!v.full) v.send("clear");
  assert.throws(() => v.send("clear"),/full/);
  assert.equal(v.length,200);
  assert.equal(replay(v.export()).ok,true);
});
test("status-only zero, missing usable and invalid readings can never unlock a load", () => {
  const latch = new LoadLatch();
  const candidate = {state:"stable",grams:"500",usable:true};
  latch.observe({state:"zero",grams:null});
  latch.observe(candidate);
  assert.equal(latch.take(),null);
  latch.observe({state:"zero",grams:"0"});
  latch.observe({state:"partial"});
  latch.observe(candidate);
  assert.equal(latch.pending,"500");
  latch.observe({state:"moving",grams:"501"});
  assert.equal(latch.take(),null);
  latch.observe({...candidate,usable:false});
  latch.observe(candidate);
  assert.equal(latch.take(),null);
  latch.observe({state:"zero",grams:"0"});
  latch.observe(candidate);
  assert.equal(latch.take(),"500");
  assert.equal(latch.armed,false);
});

test("a malformed positive string from an adapter cannot unlock the basket", () => {
  for (const grams of ["Infinity","1e3","12.0","01","1,250","1000001","0","-1",1250]) {
    const latch = new LoadLatch();
    latch.observe({state:"zero",grams:"0"});
    latch.observe({state:"stable",usable:true,grams});
    assert.equal(latch.take(),null);
  }
});
