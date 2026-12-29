#!/usr/bin/env node
import { readFileSync, statSync } from "node:fs";
import { cases, replay, inputs, compare, cartInputs, compareCart, ScaleStream, VERSION } from "../src/index.mjs";

const usage = `TareBench ${VERSION}
  node bin/tarebench.mjs verify [case.json ...] [--json]
  node bin/tarebench.mjs list
  node bin/tarebench.mjs export <case-number>
  node bin/tarebench.mjs inputs <case-number | case.json>
  node bin/tarebench.mjs compare <case-number | case.json> [--json] < observed.json
  node bin/tarebench.mjs cart-inputs
  node bin/tarebench.mjs cart-check [--amounts] [--json] < cart.json
  node bin/tarebench.mjs decode [ascii | pd2-5 UNIT PLACES | pd2-6 UNIT PLACES] < raw.bin

verify tests the reference decoder. compare checks external observations.
Exit 0 = passed or command completed, 1 = mismatch, 2 = bad input or command.
decode prints one JSON line per complete record, including held or invalid data.
UNIT is kg, g or lb. PLACES is an integer from 0 through 3.`;

const MAX_SIZE = 2_000_000;
function parse(data) {
  if (data.length > MAX_SIZE) throw new Error("Maximum file size is 2 MB");
  return JSON.parse(data.toString("utf8").replace(/^\uFEFF/, ""));
}
function loadCase(path) {
  const info = statSync(path);
  if (!info.isFile() || info.size > MAX_SIZE) throw new Error("Expected a file up to 2 MB");
  return parse(readFileSync(path));
}
function choose(arg, files = true) {
  if (/^\d+$/.test(arg) && cases[Number(arg)-1]) return cases[Number(arg)-1];
  if (files && !/^\d+$/.test(arg)) return loadCase(arg);
  throw new Error("Choose a case from 'list'");
}
async function readObservations() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_SIZE) throw new Error("Maximum file size is 2 MB");
    chunks.push(chunk);
  }
  return parse(Buffer.concat(chunks));
}
const print = value => console.log(JSON.stringify(value,null,2));
function report(results,json) {
  const ok = results.every(r => r.ok);
  if (json) print({version:VERSION, ok, results});
  else {
    for (const r of results) {
      console.log(r.ok ? "PASS" : "FAIL", r.title, r.passed + "/" + r.total);
      for (const [index,{step, actual, expectUsable, differences, pass}] of r.results.entries()) if (!pass) {
        const expected = {...step,usable:expectUsable};
        for (const field of differences) {
          const display = v => JSON.stringify(v)?.slice(0,100) ?? "(missing)";
          console.log("  step", index+1, "·", step.ms+"ms",field,"expected",display(expected[field]),"got",display(actual[field]));
        }
      }
    }
    console.log(results.length, "case(s),",results.reduce((n,r) => n+r.total,0),"checks");
  }
  if (!ok) process.exitCode = 1;
}
async function main([action = "--help", ...args]) {
  switch (action) {
    case "cart-inputs":
      if (args.length) throw new Error(usage);
      print(cartInputs());
      break;
    case "cart-check": {
      if (args.some(arg=>!["--json","--amounts"].includes(arg)) || new Set(args).size!==args.length) throw new Error(usage);
      const result = compareCart(await readObservations(),{requireAmounts:args.includes("--amounts")});
      if (!args.includes("--json")) console.log(result.amounts ? "Checking quantity, writes and amount." : "Checking quantity and writes only.");
      report([result],args.includes("--json"));
      break;
    }
    case "list":
      if (args.length) throw new Error(usage);
      cases.forEach(({title}, i) => console.log(i + 1, title));
      break;
    case "inputs":
    case "export": {
      if (args.length !== 1) throw new Error(usage);
      const source = choose(args[0], action==="inputs");
      print(action==="inputs" ? inputs(source) : source);
      break;
    }
    case "compare":
    case "verify": {
      const json = args.includes("--json");
      const files = args.filter(x => x !== "--json");
      if (action === "compare") {
        if (files.length !== 1) throw new Error(usage);
        report([compare(choose(files[0]), await readObservations())],json);
      } else report((files.length ? files.map(loadCase) : cases).map(test => replay(test)),json);
      break;
    }
    case "decode": {
      const [profile = "ascii", unit, places] = args;
      if (profile === "ascii" ? args.length > 1 : args.length !== 3 || !/^[0-3]$/.test(places)) throw new Error(usage);
      const stream = new ScaleStream(profile === "ascii" ? {profile} : {profile,unit,places:Number(places)});
      for await (const chunk of process.stdin) {
        for (const record of stream.feed(chunk, Math.floor(performance.now()))) console.log(JSON.stringify(record));
      }
      if (stream.incomplete) throw new Error("Truncated final frame");
      break;
    }
    case "--version": console.log(VERSION); break;
    case "--help": case "-h": console.log(usage); break;
    default: throw new Error(usage);
  }
}
main(process.argv.slice(2)).catch(err => {
  console.error("TareBench:", err.message.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/g," "));
  process.exitCode = 2;
});
