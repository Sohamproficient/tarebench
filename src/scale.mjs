/** Small, transport-independent decoder. Times are monotonic milliseconds supplied
 * by the caller. No rounding or guessing the unit of an unlabelled frame. */
export const VERSION = "0.5.0";
export const PROFILES = Object.freeze({
  ascii: "ST / US · text",
  "pd2-5": "CAS Type 2 · 5 digits",
  "pd2-6": "CAS Type 2 · 6 digits"
});
const UNIT_NG = { g: 1000000000n, kg: 1000000000000n, lb: 453592370000n };
const MAX_NG = 1000000000000000n; // diagnostic ceiling of 1,000 kg

// Decimal text is compared without rounding to a binary floating point value.
export function canonicalGrams(value) {
  return typeof value === "string" &&
    /^(?:0|[1-9]\d{0,5})(?:\.\d{0,8}[1-9])?$|^1000000$/.test(value);
}

function gramsText(digits, places, unit) {
  const divisor = 10n ** BigInt(places);
  const numerator = BigInt(digits) * UNIT_NG[unit];
  if (numerator % divisor !== 0n) return null;
  const nano = numerator / divisor;
  if (nano > MAX_NG) return null;
  const fraction = String(nano % UNIT_NG.g).padStart(9, "0").replace(/0+$/, "");
  return String(nano / UNIT_NG.g) + (fraction ? "." + fraction : "");
}

export function config(input = {}) {
  if (input == null || typeof input !== "object" || Array.isArray(input)) {
    throw new TypeError("Settings must be an object");
  }
  const { profile = "ascii", timeoutMs = 2000, unit, places } = input;
  for (const key of Object.keys(input)) {
    if (!["profile", "timeoutMs", "unit", "places"].includes(key)) throw new Error("Unknown setting: " + key);
  }
  if (typeof profile !== "string" || !Object.hasOwn(PROFILES, profile)) throw new Error("Unknown profile");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 60000) {
    throw new RangeError("Timeout must be 100–60000 ms");
  }
  if (profile === "ascii") {
    if (unit !== undefined || places !== undefined) throw new Error("Text frames must carry a unit");
    return Object.freeze({ profile, timeoutMs });
  }
  if (!["g","kg","lb"].includes(unit) || !Number.isInteger(places) || places < 0 || places > 3) {
    throw new Error("CAS requires an explicit unit and 0–3 decimal places");
  }
  return Object.freeze({ profile, timeoutMs, unit, places });
}

function reading(state, grams = null, basis = null, detail = "") {
  return Object.freeze({state, grams, basis, detail, usable: state === "stable" && grams !== null && grams !== "0"});
}
function invalid(detail) { return reading("invalid", null, null, detail); }

function parseText(line) {
  if (/^(?:OL|OVERLOAD)$/i.test(line.trim())) return reading("overload");
  // Require a whole record. In particular, a trailing number on a price line is not a weight.
  const match = /^[ \t]*(?:(ST|US)[ \t]*,[ \t]*(GS|NT)(?:[ \t]*,[ \t]*|[ \t]+))?([+-]?)[ \t]*(\d{1,9})(?:\.(\d{1,6}))?[ \t]*(kg|g)[ \t]*$/i.exec(line);
  if (!match) return invalid("Expected a single decimal value with g or kg");
  const [, flag, mode, sign, whole, fraction = "", unit] = match;
  if (sign === "-") return reading("negative");
  const grams = gramsText(whole + fraction, fraction.length, unit.toLowerCase());
  if (grams === null) return invalid("Outside the supported range");
  const basis = mode ? (mode.toUpperCase() === "GS" ? "gross" : "net") : null;
  if (!flag) return reading("unverified", grams, basis, "No stability flag");
  if (flag.toUpperCase() === "US") return reading("moving", grams, basis);
  return reading(grams === "0" ? "zero" : "stable", grams, basis);
}

function parseCAS(line, settings) {
  if (line === "X") return invalid("Device rejected the command");
  if (line.charCodeAt(0) !== 2) return invalid("Missing STX");
  const body = line.slice(1);
  if (body.length === 2 && body[0] === "?") {
    const bits = body.charCodeAt(1);
    if ((bits & 0x40) === 0 || (bits & 0x80)) return invalid("Unexpected status byte");
    // CAS status messages are not measurements. Even a zero flag carries no weight field.
    const flags = [[2,"overload"], [4,"negative"], [1,"moving"], [16,"zero"]];
    const active = flags.filter(([mask]) => bits & mask).map(([,name]) => name);
    return active.length ? reading(active[0], null, null, active.join(" + ")) : invalid("Unknown CAS status");
  }
  const width = settings.profile === "pd2-5" ? 5 : 6;
  if (body.length !== width || !/^[0-9]+$/.test(body)) return invalid("Expected " + width + " CAS digits");
  if (width === 5 && settings.unit === "lb" && body[0] !== "0") return invalid("Expected a leading zero in five-digit lb mode");
  const grams = gramsText(body, settings.places, settings.unit);
  if (grams === null) return invalid("Outside the supported range");
  return reading(grams === "0" ? "zero" : "stable", grams, null, "Unit and decimal position from settings");
}

/** Feed Uint8Array chunks at receive time, then call tick() even when the port
 * goes silent. The current state is deliberately cleared on a partial frame. */
export class ScaleStream {
  #lastAt = -1;
  #lastByte = -1;
  #frameStart = -1;
  #online = true;
  #buf = "";
  #bad = false;
  #state = reading("waiting");
  #settings;

  constructor(settings) { this.#settings = config(settings); }
  get settings() { return this.#settings; }
  get current() { return this.#state; }
  get incomplete() { return this.#bad || this.#buf.length > 0; }
  #advance(at) {
    if (!Number.isSafeInteger(at) || at < 0 || at < this.#lastAt) throw new RangeError("Time must be monotonic, nonnegative integer ms");
    this.#lastAt = at;
    if (!this.#online) return;
    const timeout = this.#settings.timeoutMs;
    const silent = this.#lastByte >= 0 && at - this.#lastByte >= timeout;
    const expired = this.#frameStart >= 0 && at - this.#frameStart >= timeout;
    if (silent || expired) {
      // A trickle of bytes must not extend the lifetime of an unfinished record.
      // Even a valid-looking suffix must be discarded through its delimiter.
      if (this.incomplete) this.#bad = true;
      this.#buf = "";
      this.#frameStart = -1;
      this.#lastByte = -1;
      this.#state = reading("stale");
    }
  }
  tick(at) { this.#advance(at); return this.#state; }
  #reset(at, online) {
    this.#advance(at);
    this.#online = online;
    this.#buf = ""; this.#bad = false; this.#lastByte = -1; this.#frameStart = -1;
    this.#state = reading(online ? "waiting" : "offline");
    return this.#state;
  }
  disconnect(at) { return this.#reset(at, false); }
  connect(at) { return this.#reset(at, true); }

  feed(bytes, at) {
    if (!(bytes instanceof Uint8Array)) throw new TypeError("Expected a Uint8Array");
    this.#advance(at);
    if (!this.#online) throw new Error("Connect before feeding bytes");
    const records = [];
    const ascii = this.#settings.profile === "ascii";
    for (const b of bytes) {
      const end = b === 13 || (ascii && b === 10);
      if (end) {
        if (!this.#buf && !this.#bad) continue; // ignore blank delimiters, never refresh stale data
        this.#state = this.#bad ? invalid("Corrupt, truncated or oversized record")
          : ascii ? parseText(this.#buf) : parseCAS(this.#buf, this.#settings);
        this.#lastByte = at;
        records.push(this.#state);
        this.#buf = ""; this.#bad = false; this.#frameStart = -1;
        continue;
      }
      this.#lastByte = at;
      if (!ascii && b === 88 && !this.#buf && !this.#bad) {
        this.#state = parseCAS("X", this.#settings);
        records.push(this.#state);
        continue;
      }
      if (this.#frameStart < 0) this.#frameStart = at;
      const control = b < 32 && !(ascii ? b === 9 : b === 2 && !this.#buf);
      if (control || b > 126 || this.#buf.length >= 128) this.#bad = true;
      if (this.#bad) {
        this.#state = invalid("Discarding corrupt data to the next delimiter");
      } else {
        this.#buf += String.fromCharCode(b);
        this.#state = reading("partial");
      }
    }
    return records;
  }
}
