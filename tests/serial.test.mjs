import test from "node:test";
import assert from "node:assert/strict";
import {listen} from "../src/index.mjs";

function portMock(sequence = []) {
  const events = [];
  const reader = {
    read:async () => sequence.length ? {value:Uint8Array.of(sequence.shift())} : {done:true},
    cancel:async () => {events.push("cancel");},
    releaseLock(){ events.push("release"); }
  };
  const port = {
    async open(options){ events.push("open "+options.baudRate); },
    async close(){ events.push("close"); },
    get writable() {throw new Error("Write access attempted");},
    readable:{getReader() { events.push("lock"); return reader; }}
  };
  return {events, port, reader, signal:new AbortController()};
}
const options = {baudRate:9600};
test("serial listener delivers bytes after open, releases the lock and closes", async () => {
  const m = portMock([4,7,8]);
  await listen(m.port,options,b=>m.events.push(b[0]),m.signal.signal,()=>m.events.push("ready"));
  m.signal.abort();
  assert.deepEqual(m.events,["open 9600","lock","ready",4,7,8,"release","close"]);
});
test("aborting before or during open never starts reading", async () => {
  const m = portMock();
  m.signal.abort();
  await listen(m.port,options,assert.fail,m.signal.signal);
  assert.deepEqual(m.events,[]);
  const n = portMock();
  n.port.open = async () => n.signal.abort();
  await listen(n.port,options,assert.fail,n.signal.signal);
  assert.deepEqual(n.events,["close"]);
});
test("aborting during a pending read cancels and ignores a late chunk", {timeout:2500},async () => {
  const m = portMock();
  let resolveRead;
  m.reader.read = () => new Promise(resolve => {
    resolveRead=resolve;
    queueMicrotask(()=>m.signal.abort());
  });
  m.reader.cancel = async () => {
    m.events.push("cancel"); resolveRead({value:Uint8Array.of(5)});
  };
  await listen(m.port,options,assert.fail,m.signal.signal);
  assert.deepEqual(m.events,["open 9600","lock","cancel","release","close"]);
});
test("close is attempted after an unavailable reader, disconnect or consumer error", async () => {
  for (const mode of ["unavailable","read","callback","release"]) {
    const m = portMock([7]);
    const fail = () => {throw new Error("test failure");};
    if (mode === "unavailable") m.port.readable = null;
    if (mode === "read") m.reader.read = fail;
    if (mode === "release") m.reader.releaseLock = fail;
    await assert.rejects(listen(m.port,options,mode==="callback"?fail:()=>{},m.signal.signal));
    assert.equal(m.events.at(-1),"close");
    if (["read","callback"].includes(mode)) assert.ok(m.events.includes("release"));
  }
});
test("failed open must never close a port already held by another app", async () => {
  const m = portMock();
  m.port.open = async () => { throw new Error("busy");};
  await assert.rejects(listen(m.port,options,assert.fail,m.signal.signal),/busy/);
  assert.deepEqual(m.events,[]);
});
test("a slow close never delays clearing the display after an unplug", async () => {
  const m = portMock([8]);
  let displayed, finishClose;
  m.port.close = () => new Promise(resolve => { finishClose=resolve; });
  const end = listen(m.port,options,b=>{displayed=b[0];},m.signal.signal,()=>{},()=>{
    assert.equal(displayed,8);
    displayed=null;
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(displayed,null);
  assert.equal(m.events.at(-1),"release");
  finishClose();
  await end;
});
test("asynchronous processing failures still clear, release and close", async () => {
  const m=portMock([10]);
  await assert.rejects(listen(m.port,options,async()=>{throw new Error("lost consumer");},
    m.signal.signal,()=>{},()=>m.events.push("clear")),/lost consumer/);
  assert.deepEqual(m.events.slice(-3),["clear","release","close"]);
});
