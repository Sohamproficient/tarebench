// Feed case 02 to a trusted local checkout of Posnic/POS. The parser provides
// the weight and stability. This adapter owns the simulated cable events.
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {readFileSync} from "node:fs";

const checkout = process.argv[2];
if (!checkout) throw new Error("Pass the directory of a trusted Posnic/POS checkout");
const {ScaleReader} = createRequire(import.meta.url)(resolve(checkout, "src/scale-parser.js"));
const {steps} = JSON.parse(readFileSync(new URL("disconnect.inputs.json", import.meta.url), "utf8"));
const reader = new ScaleReader();
let connected = true;
let basis = null;
reader.on("weight", ({raw}) => {
  basis = /\bNT\b/i.test(raw) ? "net" : /\bGS\b/i.test(raw) ? "gross" : null;
});
reader.on("invalid", () => { basis = null; });

const results = steps.map(({ms, hex, event}) => {
  if (event === "disconnect" || event === "connect") {
    connected = event === "connect";
    reader.reset();
    basis = null;
  } else if (hex) {
    reader.push(Buffer.from(hex.replaceAll(" ", ""), "hex"));
  } else {
    throw new Error("This example only handles cable events and ASCII frames");
  }
  const grams = reader.weight === null ? null : String(Number((reader.weight * 1000).toFixed(6)));
  const state = !connected ? "offline" : grams === null ? "waiting" : reader.isStable ? "stable" : "moving";
  return {ms, state, grams, basis, usable: reader.stableWeight > 0};
});
console.log(JSON.stringify(results, null, 2));
