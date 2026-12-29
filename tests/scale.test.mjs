import test from "node:test";
import assert from "node:assert/strict";
import {ScaleStream, config, cases, fromHex, hex, STATES, replay} from "../src/index.mjs";

const enc = s => new TextEncoder().encode(s);
const five = {profile:"pd2-5", unit:"kg", places:3};
const six = {...five, profile:"pd2-6"};
function single(data, settings) {
  const s = new ScaleStream(settings);
  s.feed(enc(data),0);
  return s.current;
}

for (const item of cases) test("case · " + item.title, () => {
  const result = replay(item);
  assert.deepEqual(result.results.filter(r => !r.pass),[]);
  assert.equal(result.passed, item.steps.length);
  assert.equal(result.ok,true);
});
test("catalogue exercises all statuses, profiles and both positive and held weights", () => {
  const steps = cases.flatMap(c => c.steps);
  assert.equal(new Set(cases.map(c => c.title)).size,cases.length);
  assert.deepEqual(new Set(steps.map(step => step.state)),new Set(STATES));
  assert.deepEqual(new Set(cases.map(c => c.settings.profile)),new Set(["ascii","pd2-5","pd2-6"]));
  assert.equal(steps.length,100);
});

test("exact text conversion and gross/net classification", () => {
  for (const [value,expected,basis] of [
    ["ST, GS 1.000KG", "1000","gross"], ["st,nt,+001.001kg","1001","net"],
    ["ST , NT +  001.000001 g","1.000001","net"], ["ST, GS 0.000001 kg","0.001","gross"],
    ["ST,GS 1000kg","1000000","gross"], ["ST,GS 000000001g","1","gross"],
    ["\tST,NT\t001.0500KG\t","1050","net"], ["ST,GS 0.000001g","0.000001","gross"]
  ]) {
    const a = single(value+"\r\n");
    assert.deepEqual([a.state,a.grams,a.basis,a.usable],["stable",expected,basis,true],value);
  }
});
test("ineligible inputs erase any previous positive weight", () => {
  const fixtures = [
    ["ST,NT 0kg","zero","0"], ["ST,NT -0kg","negative",null],
    ["US,GS 2kg","moving","2000"], ["21kg","unverified","21000"],
    ["+0g","unverified","0"], ["OVERLOAD","overload",null],
    ["US,GS -25g","negative",null], ["OL","overload",null],
    ["ST,NT 1kg\rU","partial",null]
  ];
  for (const [line,state,grams] of fixtures) {
    const b = single("ST,GS 30g\r"+line+(state==="partial"?"":"\n"));
    assert.deepEqual([b.state,b.grams,b.usable],[state,grams,false],line);
  }
});
test("reject ambiguous numbers, price text, non-ASCII, extra data and excessive precision", () => {
  for (const bad of ["1.25", "ST,GS .5kg","ST,GS 1.", "ST,GS .g", "1 kg 20 g",
    "ST,GS 1000.000001kg","ST,GS 1234567890g","ST,GS 1.0000001kg",
    "ST,GS 1e3g","ST,GS NaN g","ST,NT 1,250g","ST,NT 50g Rs 10",
    "ST,GS 30lb", "ST,GS,1kg2","ST,NT 5g\u0000","ST,GS 1\u007fg",
    "ST,NT ½kg","NT 2kg","ST,GS10g", "ST,TW 50g","ST,GS --5kg","  "]) {
    const a = single(bad+"\n");
    assert.deepEqual([a.state,a.grams,a.usable],["invalid",null,false],bad);
  }
});
test("clock edge, blank delimiter and reconnect semantics", () => {
  const s = new ScaleStream({timeoutMs:100});
  assert.equal(s.tick(200).state,"waiting");
  s.feed(enc("ST,NT 100g\r"),201);
  const before = s.current;
  assert.deepEqual(s.feed(enc("\n\r\n"),300),[]);
  assert.equal(s.current,before);
  assert.equal(s.tick(301).state,"stale");
  assert.equal(s.current.grams,null);
  assert.equal(s.disconnect(302).state,"offline");
  assert.throws(() => s.feed(enc("ST,NT 10g\r"),303), /Connect/);
  assert.equal(s.tick(1000).state,"offline");
  assert.equal(s.connect(1100).state,"waiting");
  assert.equal(s.current.usable,false);
  s.feed(enc("ST,NT 10g\r"),1101);
  assert.equal(s.current.usable,true);
});
test("a late delimiter cannot complete an expired frame, even without a tick", () => {
  const d = new ScaleStream();
  d.feed(enc("ST,GS 1250g"),2);
  assert.equal(d.incomplete,true);
  assert.equal(d.feed(enc("\r"),2002)[0].state,"invalid");
  assert.equal(d.incomplete,false);
  assert.equal(d.feed(enc("ST,GS 2g\r"),2002)[0].grams,"2");
});
test("128-byte cap is exact and a long corruption never accepts a valid suffix", () => {
  assert.equal(single(" ".repeat(118)+"ST,GS 500g\r").grams,"500");
  const s = new ScaleStream();
  s.feed(new Uint8Array(20000).fill(65),5);
  assert.equal(s.current.state,"invalid");
  assert.equal(s.incomplete,true);
  const r = s.feed(enc("ST,GS 5g\rST,GS 8g\r"),8);
  assert.deepEqual(r.map(m => m.grams),[null,"8"]);
});
test("API rejects bad clocks, byte types and settings, returns immutable snapshots", () => {
  for (const value of [null, [], true, {profile:"toString"},{profile:"anything"},
    {typo:true},{unit:"g"},{places:0},{timeoutMs:99},{timeoutMs:60001},{timeoutMs:100.5},
    {profile:"pd2-5"},{...five,places:"2"},{...five,unit:"unknown"},{...six,places:4}]) {
    assert.throws(() => config(value));
  }
  const s = new ScaleStream();
  assert.throws(() => s.feed([55],0), /Uint8Array/);
  for (const clock of [-1,2.3,NaN,Infinity,"4",Number.MAX_SAFE_INTEGER+1]) assert.throws(() => s.tick(clock));
  s.tick(7);
  assert.throws(() => s.tick(6),/monotonic/);
  assert.ok(Object.isFrozen(s.settings) && Object.isFrozen(s.current));
  assert.throws(() => {s.settings.timeoutMs = 3;});
  assert.throws(() => {s.current.usable = true;});
});
test("CAS documented pound vector and explicit decimal placement", () => {
  const pounds = {...five,unit:"lb",places:2};
  assert.equal(single("\x0201234\r",pounds).grams,"5597.3298458");
  assert.equal(single("\x0201234\r",{...pounds,places:3}).grams,"559.73298458");
  assert.equal(single("\x0211234\r",pounds).state,"invalid");
  assert.equal(single("\x0201234\r",five).grams,"1234");
  assert.equal(single("\x0201234\r",{...five,unit:"g",places:2}).grams,"12.34");
  assert.equal(single("\x02999999\r",{...six,places:0}).state,"invalid");
});
test("CAS status bytes, reserved flags, bad framing, no implicit width detection", () => {
  const status = code => single("\x02?"+String.fromCharCode(code)+"\r",five);
  for (let code = 0x40; code <= 0x7e; code++) {
    const expected = code&2 ? "overload" : code&4 ? "negative" : code&1 ? "moving" : code&16 ? "zero" : "invalid";
    const a = status(code);
    assert.deepEqual([a.state,a.grams,a.usable],[expected,null,false]);
  }
  for (const value of ["\x02?1\r","01234\r","\x02 1250\r","\x0200.25\r","\x02?A?\r",
    "\x02001250\r","\x02\x0201250\r","\x02?A\n\r", "X"]) {
    assert.equal(single(value,five).state,"invalid",value);
  }
  assert.equal(single("\x0201234\n",five).state,"invalid");
  assert.equal(single("\x0201234",five).state,"partial");
  assert.equal(single("\x02001234\r",six).grams,"1234");
});
test("all possible two-way packet splits preserve output across every built-in step", () => {
  for (const item of cases) {
    for (const [index,row] of item.steps.entries()) {
      if (!row.hex) continue;
      const bytes = fromHex(row.hex);
      for (let cut = 0; cut <= bytes.length; cut++) {
        const stream = new ScaleStream(item.settings);
        for (const prev of item.steps.slice(0,index)) {
          if (prev.hex) stream.feed(fromHex(prev.hex),prev.ms);
          else stream[prev.event](prev.ms);
        }
        stream.feed(bytes.slice(0,cut),row.ms);
        stream.feed(bytes.slice(cut),row.ms);
        const a = stream.current;
        assert.deepEqual([a.state,a.grams,a.basis],[row.state,row.grams,row.basis],item.title+" split "+cut);
      }
    }
  }
});
test("fixed-seed fragmented streams match uninterrupted decoding, including noisy bursts", () => {
  let seed = 469;
  const next = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0);
  for (const settings of [undefined, five, six]) {
    for (let i=0;i<120;i++) {
      const junk = Uint8Array.from({length:next()%240},()=>next()>>>24);
      const clean = enc(settings === five ? "\r\x0200450\r" : settings === six ? "\r\x02000450\r" : "\rST,GS 450g\r");
      const payload = new Uint8Array([...junk,...clean]);
      const one = new ScaleStream(settings), part = new ScaleStream(settings);
      const out = one.feed(payload,0), pieces = [];
      for (let pos=0;pos<payload.length;) {
        const width = 1+next()%12;
        pieces.push(...part.feed(payload.slice(pos,pos+width),0));
        pos += width;
      }
      assert.deepEqual(pieces,out);
      assert.deepEqual(one.current,part.current);
      assert.equal(part.current.grams,"450");
      assert.equal(hex(payload),hex(fromHex(hex(payload))));
    }
  }
});
