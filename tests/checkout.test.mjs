import assert from "node:assert/strict";
import test from "node:test";
import {CheckoutStream,VirtualScale,linePaise,ratePaise,rupees,basketCSV,replay} from "../src/index.mjs";
const bytes = text => new TextEncoder().encode(text);

test("checkout checks expiry exactly when recording and blocks duplicate clicks", () => {
  const basket = new CheckoutStream();
  basket.feed(bytes("ST,GS 0g\rST,GS 250g\r"),0);
  assert.equal(basket.available(1999),"250");
  assert.equal(basket.take(2000),null);
  basket.feed(bytes("ST,GS 250g\r"),2100);
  assert.equal(basket.take(2100),null);
  basket.feed(bytes("ST,GS 0g\rUS,GS 245g\rST,GS 250g\r"),2200);
  assert.equal(basket.take(2200),"250");
  assert.equal(basket.take(2200),null);
});
test("a missed timer cannot hide a gap before a fresh stable message", () => {
  const basket = new CheckoutStream({timeoutMs:500});
  basket.feed(bytes("ST,GS 0g\r"),20);
  basket.feed(bytes("ST,GS 300g\r"),520);
  assert.equal(basket.current.grams,"300");
  assert.equal(basket.available(520),null);
});
test("a corrupt line before a stable line in one chunk cancels permission", () => {
  const basket = new CheckoutStream();
  basket.feed(bytes("ST,GS 0g\r"),0);
  const records = basket.feed(bytes("OL\rST,GS 500g\r"),200);
  assert.deepEqual(records.map(r=>r.state),["overload","stable"]);
  assert.equal(basket.current.usable,true);
  assert.equal(basket.take(200),null);
  basket.feed(bytes("ST,GS 0g\rST,GS 125g\rST,GS 2"),300);
  assert.equal(basket.available(300),null);
  basket.feed(bytes("50g\r"),310);
  assert.equal(basket.take(310),"250");
});
test("numeric zero is required after disconnect or status-only CAS zero", () => {
  const basket = new CheckoutStream({profile:"pd2-5",unit:"kg",places:3});
  basket.feed(bytes("\x0200000\r\x0200125\r"),0);
  basket.disconnect(50);
  assert.equal(basket.armed,false);
  basket.connect(200);
  basket.feed(bytes("\x02?P\r\x0200125\r"),240);
  assert.equal(basket.take(250),null);
  basket.feed(bytes("\x0200000\r\x0200125\r"),300);
  assert.equal(basket.take(310),"125");
});
test("removing a tray too early or taring a recorded item is blocked", () => {
  for (const profile of ["pd2-5","pd2-6"]) {
    const cas = new VirtualScale(profile);
    cas.send("settle",500);
    assert.throws(()=>cas.send("tare"));
    assert.equal(cas.take(),"500");
  }
  const trial = new VirtualScale();
  assert.throws(()=>trial.send("tare"));
  trial.send("settle",9999);
  assert.throws(()=>trial.send("tare"));
  trial.send("settle",125);
  trial.take();
  assert.throws(()=>trial.send("tare"));
  trial.send("clear");
  trial.send("settle",125);
  trial.send("tare");
  assert.throws(()=>trial.send("tare"));
  trial.send("settle",250);
  assert.throws(()=>trial.send("removeTray"));
  assert.equal(trial.available,"125");
});
test("tray, net, unit price and line totals are independent across a full checkout", () => {
  const cart = new VirtualScale();
  cart.send("settle",125);
  cart.send("tare");
  assert.equal(cart.tareGrams,125);
  assert.deepEqual([cart.current.grams,cart.current.basis],["0","net"]);
  assert.equal(cart.take(),null);
  cart.send("move",610);
  assert.equal(cart.take(),null);
  cart.send("settle",625);
  assert.throws(()=>cart.take("1.005"));
  assert.equal(cart.take("235.95"),"500");
  assert.equal(cart.take("1.00"),null);
  cart.send("clear");
  cart.send("settle",375);
  assert.equal(cart.take("200"),"250");
  cart.send("clear");
  cart.send("removeTray");
  assert.equal(cart.tareGrams,0);
  assert.equal(cart.current.basis,"gross");
  cart.send("settle",250);
  cart.take("0.02");
  assert.equal(rupees(cart.totalPaise),"167.99");
  assert.deepEqual(cart.basket,[500,250,250]);
  assert.equal(replay(cart.export()).ok,true);
  assert.ok(!JSON.stringify(cart.export()).includes("235.95"));
  const csv=basketCSV(cart);
  assert.match(csv,/simulated,1,1000,625,125,500,235\.95,117\.98\r\n/);
  assert.match(csv,/simulated,2,1500,375,125,250,200\.00,50\.00\r\n/);
  assert.match(csv,/simulated,3,2250,250,0,250,0\.02,0\.01\r\n/);
  assert.throws(()=>{cart.lines[0].grams=1;});
});
test("negative net, disconnect and reconnect all require a fresh zero", () => {
  const v=new VirtualScale();
  v.send("settle",125);
  v.send("tare");
  v.send("settle",100);
  assert.equal(v.current.state,"negative");
  v.send("settle",625);
  assert.equal(v.take(),null);
  v.send("clear");
  v.send("settle",625);
  v.send("disconnect");
  assert.equal(v.take(),null);
  v.send("connect");
  v.send("settle",625);
  assert.equal(v.take(),null);
  v.send("clear");
  v.send("settle",625);
  assert.equal(v.take(),"500");
  assert.equal(replay(v.export()).ok,true);
});
test("editing a pending reading cannot revive it until a fresh sample", () => {
  const trial = new VirtualScale();
  trial.send("settle",500);
  trial.cancelPending();
  assert.equal(trial.available,null);
  assert.equal(trial.take(),null);
  trial.send("settle",250);
  assert.equal(trial.take(),"250");
});
test("currency grammar rejects truncation, exponents and non-positive rates", () => {
  for (const s of ["",0,111,"-1","0","0.00","01.00","1.234","1e2","2,000","12.","1000000","Infinity","=50+5"])
    assert.throws(()=>ratePaise(s));
  assert.equal(ratePaise("0.01"),1);
  assert.equal(ratePaise("999999.99"),99999999);
  for (const g of [0,-10,10000,12.5,NaN,"100"]) assert.throws(()=>linePaise(g,"200"));
  assert.throws(()=>rupees(-1));
  assert.equal(rupees(linePaise(625-125,"200")),"100.00");
  assert.equal(rupees(linePaise(500,"0.01")),"0.01");
  assert.equal(rupees(linePaise(499,"0.01")),"0.00");
});
test("all whole gram amounts at six rates match an independent integer calculation", () => {
  for (const n of [1,2,499,20000,23595,99999999]) {
    const rate=rupees(n);
    for (let grams=1; grams<=9999;grams++) {
      const value = BigInt(grams)*BigInt(n);
      const expected = value/1000n + (value%1000n >= 500n ? 1n : 0n);
      assert.equal(BigInt(linePaise(grams,rate)),expected);
    }
  }
});

test("the two tray examples reproduce the browser demonstration", async () => {
  const {readFileSync} = await import("node:fs");
  const read = file => readFileSync(new URL("../examples/"+file,import.meta.url),"utf8");
  const demo=new VirtualScale();
  demo.send("settle",125);
  demo.send("tare");
  demo.send("move",615);
  demo.send("settle",625);
  demo.take("200");
  assert.deepEqual(demo.export(),JSON.parse(read("tray.json")));
  assert.equal(basketCSV(demo).replace(/\r\n/g,"\n"),read("tray-basket.csv").replace(/\r\n/g,"\n"));
  assert.equal(demo.totalPaise,10000);
});

test("all allowed masses round to the nearest paisa at boundary and fractional rates", () => {
  // A separate exact-integer calculation checks both the decimal rate parser
  // and the result of rounding a line. Include values near half-paisa ties.
  for (const [price, paise] of [
    ["0.01",1n],["0.5",50n],["1.00",100n],["19.99",1999n],
    ["200",20000n],["235.95",23595n],["999999.99",99999999n]
  ]) {
    for (let grams=1; grams<=9999; grams++) {
      const raw = BigInt(grams)*paise;
      const expected = raw/1000n + (raw%1000n>=500n ? 1n : 0n);
      assert.equal(linePaise(grams,price),Number(expected));
    }
  }
});
test("a final full-trial reading can be consumed once and the basket stays exportable", () => {
  const sim = new VirtualScale();
  for (let n=0; n<100; n++) {
    if (n>0) sim.send("clear");
    sim.send("settle",9999);
    assert.equal(sim.take("999999.99"),"9999");
    assert.equal(sim.take(),null);
  }
  assert.ok(sim.full);
  assert.equal(sim.length,200);
  assert.equal(sim.basket.length,100);
  assert.equal(rupees(sim.totalPaise),"999899990.00");
  assert.equal(basketCSV(sim).trim().split("\r\n").length,101);
  assert.throws(()=>sim.send("clear"),/full/i);
  assert.ok(replay(sim.export()).ok);
});
