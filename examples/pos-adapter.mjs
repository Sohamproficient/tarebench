// Example for trusted input from the local "inputs" command. Replace the
// ScaleStream construction and calls with your application's own decoder.
import {readFileSync} from "node:fs";
import {ScaleStream, fromHex} from "../src/index.mjs";

const trial = JSON.parse(readFileSync(0,"utf8"));
if (trial.format !== "tarebench/input-1") throw new Error("Expected input-only JSON");
const scale = new ScaleStream(trial.settings);
const observed = trial.steps.map(({ms,hex,event}) => {
  if (hex) scale.feed(fromHex(hex),ms);
  else if (event === "connect") scale.connect(ms);
  else if (event === "disconnect") scale.disconnect(ms);
  else if (event === "tick") scale.tick(ms);
  else throw new Error("Unknown event");
  const {state,grams,basis,usable} = scale.current;
  return {ms,state,grams,basis,usable};
});
console.log(JSON.stringify(observed));
