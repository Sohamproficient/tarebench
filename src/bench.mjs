import {hex, fromHex} from "./replay.mjs";
import {ScaleStream, config, canonicalGrams} from "./scale.mjs";

import {linePaise, ratePaise} from "./pricing.mjs";

// Example consumer. Observe the snapshot after each input or clock event.
// A second click, an error or a reconnect must never silently re-arm a load.
export class LoadLatch {
  #armed = false;
  #pending = null;
  get armed() { return this.#armed; }
  get pending() { return this.#pending; }
  cancel() { this.#pending = null; }
  observe(snapshot) {
    this.cancel();
    if (snapshot?.state === "zero" && snapshot.grams === "0" &&
        (snapshot.usable === false || snapshot.usable === undefined)) {
      this.#armed = true;
    } else if (snapshot?.state === "stable" && snapshot.usable === true &&
        canonicalGrams(snapshot.grams) && snapshot.grams !== "0") {
      if (this.#armed) this.#pending = snapshot.grams;
    } else if (!["moving", "partial"].includes(snapshot?.state) || snapshot?.usable === true) {
      this.#armed = false;
    }
    return this.#pending;
  }
  take() {
    const weight = this.#pending;
    if (weight !== null) this.#armed = false;
    this.#pending = null;
    return weight;
  }
}

/** A clock-aware example for checkout adapters. Process every completed
 * record, then a possible partial tail. A late fresh value cannot hide a gap. */
export class CheckoutStream {
  #stream;
  #latch = new LoadLatch();
  constructor(settings) { this.#stream = new ScaleStream(settings); }
  get current() { return this.#stream.current; }
  get armed() { return this.#latch.armed; }
  tick(at) {
    const state = this.#stream.tick(at);
    this.#latch.observe(state);
    return state;
  }
  connect(at) {
    const state = this.#stream.connect(at);
    this.#latch.observe(state);
    return state;
  }
  disconnect(at) {
    const state = this.#stream.disconnect(at);
    this.#latch.observe(state);
    return state;
  }
  feed(bytes, at) {
    this.tick(at);
    const records = this.#stream.feed(bytes,at);
    for (const record of records) this.#latch.observe(record);
    if (records.at(-1) !== this.current) this.#latch.observe(this.current);
    return records;
  }
  available(at) {
    this.tick(at);
    return this.#latch.pending;
  }
  take(at) {
    this.tick(at);
    return this.#latch.take();
  }
}

const SIM_LIMIT = 200;
const encoded = line => hex(new TextEncoder().encode(line));

// Generate expected snapshots from the requested action, independently of
// ScaleStream. No serial writes. Virtual time moves only on user actions.
function stimulus(action, grams, ms, settings, tare) {
  const ascii = settings.profile === "ascii";
  const row = (state, grams = null, basis = null) => ({ms, state, grams, basis});
  const data = (input, ...expect) => ({...row(...expect), hex:encoded(input)});
  const event = (event, state) => ({...row(state), event});
  switch (action) {
    case "connect": return event("connect","waiting");
    case "disconnect": return event("disconnect","offline");
    case "silence": return event("tick","stale");
    case "corrupt": return data(ascii ? "ST,GS 5?\r\n" : "\x020X00\r", "invalid");
    case "overload": return data(ascii ? "OL\r\n" : "\x02?B\r", "overload");
    case "clear": grams = tare; break;
    case "move": case "settle":
      if (!Number.isInteger(grams) || grams < 1 || grams > 9999) throw new RangeError("Choose 1 to 9,999 whole grams.");
      break;
    default: throw new Error("Unknown virtual scale action");
  }
  grams -= tare;
  const moving = action === "move";
  const state = moving ? "moving" : grams ? "stable" : "zero";
  if (ascii) {
    const absolute = Math.abs(grams);
    const kg = Math.floor(absolute/1000) + "." + String(absolute%1000).padStart(3,"0");
    const flag = (moving ? "US" : "ST") + (tare ? ",NT " : ",GS ");
    if (grams < 0) return data(flag + "-" + kg + "kg\r\n","negative");
    return data(flag + kg + "kg\r\n", state, String(grams),tare ? "net" : "gross");
  }
  if (moving) return data("\x02?A\r","moving");
  const width = settings.profile === "pd2-5" ? 5 : 6;
  return data("\x02" + String(grams).padStart(width,"0") + "\r", state, String(grams));
}

export class VirtualScale {
  #test;
  #stream;
  #gate = new LoadLatch();
  #lines = [];
  #tare = 0;
  constructor(profile = "ascii") {
    const settings = config(profile === "ascii" ? {profile} : {profile, unit:"kg", places:3});
    this.#test = {
      format:"tarebench/1", title:"Virtual scale · " + profile,
      note:"Simulated input only. Check the weight and status after each signal. The basket and button clicks are outside this decoder test.",
      settings, steps:[]
    };
    this.#stream = new ScaleStream(settings);
    this.send("clear");
  }
  get current() { return this.#stream.current; }
  get last() { return this.#test.steps.at(-1); }
  get length() { return this.#test.steps.length; }
  get available() { return this.#gate.pending; }
  get armed() { return this.#gate.armed; }
  get profile() { return this.#test.settings.profile; }
  get basket() { return this.#lines.map(line => line.grams); }
  get lines() { return [...this.#lines]; }
  get totalPaise() { return this.#lines.reduce((sum,line) => sum+line.amountPaise,0); }
  get tareGrams() { return this.#tare; }
  get canTare() {
    return !this.full && this.profile === "ascii" && !this.#tare &&
      this.available !== null && Number(this.available) < 9999;
  }
  get canRemoveTray() {
    return !this.full && this.#tare > 0 && this.current.state === "zero" && this.current.grams === "0";
  }
  get full() { return this.length >= SIM_LIMIT; }
  get online() { return this.current.state !== "offline"; }
  get canPause() { return this.online && !["waiting","stale"].includes(this.current.state); }
  export() { return {...this.#test, steps:this.#test.steps.slice()}; }
  take(rate = "200") {
    if (this.available === null) return null;
    const grams = Number(this.available);
    const row = Object.freeze({
      ms:this.last.ms, grossGrams:grams+this.#tare, tareGrams:this.#tare, grams,
      ratePaise:ratePaise(rate), amountPaise:linePaise(grams,rate)
    });
    const entry = this.#gate.take();
    this.#lines.push(row);
    return entry;
  }
  cancelPending() { this.#gate.cancel(); }
  send(action, grams) {
    if (action === "move" || action === "settle") this.cancelPending();
    if (this.full) throw new RangeError("Trial full. Save it or start a new trial.");
    if (this.online === (action === "connect")) throw new Error(this.online ? "Already connected" : "Reconnect first");
    if (action === "silence" && !this.canPause) throw new Error("Send a new signal before waiting.");
    const ms = this.length ? this.last.ms + (action === "silence" ? this.#test.settings.timeoutMs : 250) : 0;
    let tare = this.#tare;
    if (action === "tare") {
      if (!this.canTare) throw new Error("Settle an empty container in text mode first. Leave room for a load.");
      tare = Number(this.available);
      action = "clear";
    } else if (action === "removeTray") {
      if (!this.canRemoveTray) throw new Error("Remove the contents before clearing tare.");
      tare = 0;
      action = "clear";
    }
    const step = Object.freeze(stimulus(action, grams, ms, this.#test.settings,tare));
    if (step.event) this.#stream[step.event](ms);
    else this.#stream.feed(fromHex(step.hex),ms);
    this.#tare = tare;
    this.#test.steps.push(step);
    this.#gate.observe(this.current);
    return this.current;
  }
}
