import assert from "node:assert/strict";
import test from "node:test";
import {CheckoutStream,VirtualScale,ScaleStream,hex,replay,inputs} from "../src/index.mjs";

function random(seed) {
  return size => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return (seed>>>4)%size;
  };
}

test("30,000 virtual actions agree with an independent load and basket model", () => {
  const pick = random(19561);
  for (const profile of ["ascii","pd2-5","pd2-6"]) {
    for (let run=0;run<50;run++) {
      const v = new VirtualScale(profile);
      let online = true, empty = true, ready = null, tare=0, total=0;
      const expected = [];
      for (let i=0;i<200;i++) {
        const choice = pick(20);
        const amount = 1+pick(9999);
        if (!online) {
          v.send("connect");
          online = true;
        } else if (choice < 5) {
          v.send("settle",amount);
          if (amount <= tare) empty = amount===tare;
          ready = amount>tare && empty ? amount-tare : null;
        } else if (choice < 8) {
          v.send("clear"); empty=true; ready=null;
        } else if (choice < 11) {
          const rate = 1+pick(5000);
          const weight = v.take(String(rate));
          assert.equal(weight,ready===null?null:String(ready));
          if (ready!==null) {
            total += Number((BigInt(ready)*BigInt(rate)*100n+500n)/1000n);
            expected.push(ready);
            empty=false; ready=null;
          }
        } else if (choice === 11) {
          v.cancelPending(); ready=null;
        } else if (choice === 12 && profile==="ascii" && ready!==null && !tare && ready<9999) {
          v.send("tare"); tare = ready; ready=null; empty=true;
        } else if (choice === 13 && v.canRemoveTray) {
          v.send("removeTray"); tare=0; ready=null; empty=true;
        } else if (choice === 14 || choice===15) {
          v.send("move",amount); ready=null;
          if (amount<tare) empty=false;
        } else if (choice===16 && v.canPause) {
          v.send("silence"); ready=null; empty=false;
        } else if (choice===17) {
          v.send("disconnect"); ready=null; empty=false; online=false;
        } else {
          v.send(choice===18 ? "corrupt":"overload"); ready=null; empty=false;
        }
        assert.equal(v.armed,empty);
        assert.equal(v.available,ready===null?null:String(ready));
        assert.equal(v.tareGrams,tare);
        assert.equal(v.totalPaise,total);
      }
      assert.deepEqual(v.basket,expected);
      assert.ok(replay(JSON.parse(JSON.stringify(v.export()))).ok);
    }
  }
});

test("batching cannot change eligibility or the recorded amount for 1,000 mixed streams", () => {
  const pick=random(836);
  const group=["ST,GS 0g\r\n","OL\r","ST,NT 250g\r","US,NT 0kg\r",
    "ST,NT 500g\n","ST,NT -25g\r","bad\n","17g\r","\r\n","ST,GS 1"];
  for(let i=0;i<1000;i++) {
    const chunk = new TextEncoder().encode(Array.from({length:20},()=>group[pick(group.length)]).join(""));
    const one = new CheckoutStream(), split = new CheckoutStream();
    one.feed(chunk,10);
    for (let pos=0;pos<chunk.length;) {
      const end = pos+pick(10)+1;
      split.feed(chunk.slice(pos,end),10);pos=end;
    }
    assert.deepEqual(one.current,split.current);
    assert.equal(one.armed,split.armed);
    assert.equal(one.take(10),split.take(10));
  }
});

test("the maximum 1,000-step case can be saved, loaded and replayed", () => {
  const msg = "ST,GS 500g\r";
  const wire = new TextEncoder().encode(msg.repeat(46).padEnd(512,"\n"));
  const chunk = hex(wire);
  const source = {format:"tarebench/1",title:"Large case",note:"Test memory bounds.",
    settings:{profile:"ascii"},steps:Array.from({length:1000},(_,ms)=>({
      ms,hex:chunk,state:"stable",grams:"500",basis:"gross"}))};
  const text = JSON.stringify(source,null,2);
  assert.ok(Buffer.byteLength(text)<2_000_000);
  const result=replay(JSON.parse(text));
  assert.equal(result.passed,1000);
  assert.equal(inputs(source).steps.length,1000);
});
test("every valid 5-digit kilogram response has the expected exact value", () => {
  const s = new ScaleStream({profile:"pd2-5",unit:"kg",places:3});
  const encoder = new TextEncoder();
  for(let i=0;i<100000;i++) {
    const row=s.feed(encoder.encode("\x02"+String(i).padStart(5,"0")+"\r"),i)[0];
    assert.equal(row.grams,String(i));
    assert.equal(row.usable,i>0);
  }
});
