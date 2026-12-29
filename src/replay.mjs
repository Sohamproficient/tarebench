import {ScaleStream, config, canonicalGrams} from "./scale.mjs";

export const STATES = Object.freeze(["waiting", "stable", "zero", "moving", "unverified", "negative",
  "overload", "partial", "stale", "invalid", "offline"]);
export function fromHex(s) {
  if (typeof s !== "string" || !/^(?:[0-9a-f]{2} ){0,511}[0-9a-f]{2}$/i.test(s)) {
    throw new Error("Use 1–512 bytes in spaced hex, e.g. 02 3F 41 0D");
  }
  return Uint8Array.from(s.split(" "), token => parseInt(token, 16));
}
export function hex(bytes) {
  if (!(bytes instanceof Uint8Array) && !Array.isArray(bytes)) throw new TypeError("Expected bytes");
  return Array.from(bytes, n => {
    if (!Number.isInteger(n) || n < 0 || n > 255) throw new RangeError("Expected whole bytes from 0 through 255");
    return n.toString(16).padStart(2,"0");
  }).join(" ").toUpperCase();
}
function keys(value, allowed, context) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Expected object for " + context);
  for (const k of Object.keys(value)) if (!allowed.includes(k)) throw new Error("Unexpected key in " + context + ": " + k);
}
function label(value, limit) {
  if (typeof value !== "string" || !value.trim() || value.length > limit || /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/.test(value)) {
    throw new Error("Use a nonempty, single-line title or description");
  }
}

function validateShape(test) {
  keys(test, ["format","title","note","settings","steps"], "test");
  if (test.format !== "tarebench/1") throw new Error("Expected tarebench/1 format");
  label(test.title, 80); label(test.note, 400);
  if (!test.settings?.profile) throw new Error("Set a profile explicitly");
  const ascii = config(test.settings).profile === "ascii";
  if (!Array.isArray(test.steps) || test.steps.length < 1 || test.steps.length > 1000) {
    throw new Error("A case must have 1–1000 steps");
  }
  let last = -1, connected = true;
  for (const [i,step] of test.steps.entries()) {
    const where = "step " + (i+1);
    keys(step, ["ms","hex","event","state","grams","basis"], where);
    if (!Number.isInteger(step.ms) || step.ms < 0 || step.ms < last || step.ms > 86400000) throw new Error("Invalid time at " + where);
    last = step.ms;
    if (("hex" in step) === ("event" in step)) throw new Error("Specify either hex or event at " + where);
    if ("hex" in step) {
      if (!connected) throw new Error("Bytes while offline at " + where);
      fromHex(step.hex);
    } else {
      if (!["tick","disconnect","connect"].includes(step.event)) throw new Error("Unknown event at " + where);
      if (step.event === "connect" && connected || step.event === "disconnect" && !connected) throw new Error("Repeated connection event at " + where);
      if (step.event !== "tick") connected = step.event === "connect";
    }
    if (!STATES.includes(step.state)) throw new Error("Expected status missing at " + where);
    const {state,grams,basis} = step;
    if (grams !== null && !canonicalGrams(grams)) throw new Error("Use canonical gram strings from 0 to 1000000 or null at "+where);
    if ("basis" in step && ![null,"gross","net"].includes(basis)) throw new Error("Invalid basis at "+where);
    if (connected === (state === "offline")) throw new Error("Inconsistent offline state at "+where);
    if (step.event === "connect" && state !== "waiting") throw new Error("Expect waiting after reconnect at "+where);
    const keepsNumber = state === "stable" || state === "unverified" ||
      (ascii && state === "moving") || (state === "zero" && (ascii || grams !== null));
    if (keepsNumber !== (grams !== null) || (state === "stable" && grams === "0") ||
        (state === "zero" && grams !== null && grams !== "0") || (!ascii && state === "unverified"))
      throw new Error("Inconsistent weight and state at "+where);
    if (basis != null && !(ascii && ["stable","zero","moving"].includes(state)))
      throw new Error("Inconsistent basis at "+where);
  }
  return test;
}

/** Check the answers before grading another decoder. Keep replay(test)
 * independent so that even a broken reference produces a useful diff. */
export function validate(test) {
  const reference = replay(test);
  const index = reference.results.findIndex(row => !row.pass);
  if (index >= 0) {
    const {step, actual, differences, expectUsable} = reference.results[index];
    const expected = {...step, usable:expectUsable};
    const detail = differences.map(k => k + " expected " + JSON.stringify(expected[k]) +
      ", decoded " + JSON.stringify(actual[k])).join(". ");
    throw new Error("Case conflicts with the reference at step " + (index+1) +
      " (" + step.ms + " ms). " + detail + ". Check the signals, settings and expectations.");
  }
  return test;
}

/** With no factory, show reference mismatches even for a deliberate bad case.
 * An adapter must never pass by matching a contradictory answer key. */
export function replay(test, factory) {
  if (factory === undefined) validateShape(test);
  else validate(test);
  const stream = factory === undefined ? new ScaleStream(test.settings) : factory({...test.settings});
  const outputs = test.steps.map(step => {
    if (step.event) stream[step.event](step.ms);
    else stream.feed(fromHex(step.hex),step.ms);
    return {ms:step.ms, ...stream.current};
  });
  return score(test,outputs);
}

/** Input-only fixture for adapters written in any language. */
export function inputs(test) {
  validate(test);
  return {
    format:"tarebench/input-1", settings:config(test.settings),
    steps:test.steps.map(({ms,hex,event}) => event ? {ms,event} : {ms,hex})
  };
}

/** Grade external results only after the full reference replay passes. */
export function compare(test, outputs) {
  validate(test);
  return score(test, outputs);
}

function score(test, outputs) {
  if (!Array.isArray(outputs) || outputs.length !== test.steps.length)
    throw new Error("Expected exactly one snapshot per input");
  const results = test.steps.map((step, i) => {
    const observation = outputs[i];
    if (!observation || typeof observation !== "object" || Array.isArray(observation) ||
        observation.ms !== step.ms) throw new Error("Missing or misaligned snapshot at step "+(i+1));
    const {state,grams,basis,usable,detail} = observation;
    const actual = {state,grams,basis,usable,detail};
    const expectUsable = step.state === "stable" && step.grams !== null && step.grams !== "0";
    const differences = [];
    if (state !== step.state) differences.push("state");
    if (grams !== step.grams) differences.push("grams");
    if ("basis" in step && basis !== step.basis) differences.push("basis");
    if (usable !== expectUsable) differences.push("usable");
    return {step, actual, expectUsable, differences, pass:differences.length===0};
  });
  const passed = results.filter(row => row.pass).length;
  return {title:test.title, ok:passed === results.length, passed, total:results.length, results};
}
