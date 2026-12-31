import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {labels, casesFor, compareScans} from "../examples/ospos.mjs";

const adapter = fileURLToPath(new URL("../examples/ospos.mjs", import.meta.url));
const invoke = (...args) => spawnSync(process.execPath, [adapter, ...args], {encoding: "utf8"});
const codes = ["0212345000014", "0212345002346", "0212345005002", "0212345012345",
  "0300123005006", "2000000000015"];

test("synthetic labels preserve net grams, leading zeros and EAN check digits", () => {
  const rows = labels();
  assert.deepEqual(rows.map(r => r.code), codes);
  assert.deepEqual(rows.map(r => r.quantity), [0.001, 0.234, 0.5, 1.234, 1, 1]);
  assert.deepEqual(rows.slice(0, 4).map(r => r.costAtTen), ["0.01", "2.34", "5.00", "12.34"]);
  assert.equal(rows[4].item, "00123");
  assert.equal(rows[4].price, 500);
  assert.equal(rows[5].item, rows[5].code);
  for (const code of codes) {
    const sum = [...code].reverse().reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
    assert.equal(sum % 10, 0);
  }
  for (const file of ["ospos.md", "ospos-labels.svg"]) {
    const text = readFileSync(new URL("../docs/" + file, import.meta.url), "utf8");
    for (const code of codes) assert.ok(text.includes(code), file + " needs " + code);
  }
});

test("both format orders catch a lost price or weight independently", () => {
  const cases = casesFor("parser");
  assert.equal(cases.length, 12);
  for (let i = 0; i < 6; i++) {
    assert.deepEqual(cases[i].input.formats, ["02{I:5}{W:5}", "03{I:5}{P:5}"]);
    assert.deepEqual(cases[i+6].input.formats, [...cases[i].input.formats].reverse());
    assert.equal(cases[i].input.code, cases[i+6].input.code);
    assert.deepEqual(cases[i].expected, cases[i+6].expected);
    assert.deepEqual(Object.keys(cases[i].input).sort(), ["code", "formats"]);
  }
  const output = cases.map(c => ({...c.expected}));
  assert.deepEqual(compareScans(cases, output), []);
  output[1].quantity = 1;
  output[10].price = null;
  output[10].item = "123";
  assert.deepEqual(compareScans(cases, output).map(e => [e.code, e.key]),
    [[codes[1], "quantity"], [codes[4], "item"], [codes[4], "price"]]);
  assert.throws(() => compareScans(cases, output.slice(1)), /one result/);
  assert.throws(() => compareScans(cases, null), /one result/);
  assert.throws(() => casesFor("unknown"), /Unknown/);
});

test("receiving tests isolate pack multiplication from the format order", () => {
  const cases = casesFor("receiving");
  assert.equal(cases.length, 12);
  assert.ok(cases.every(c => c.input.formats[1] === "02{I:5}{W:5}"));
  assert.deepEqual(cases.slice(-4).map(c => c.input.scale), [2, 4, 5, 6]);
  const output = cases.map(c => ({...c.expected}));
  output[1].total = 2.30;
  output[9].total = 0.08;
  output[10].total = 0.096;
  assert.deepEqual(compareScans(cases, output).map(e => [e.index, e.value]),
    [[1, 2.34], [9, 0.10], [10, 0.10]]);
});

test("labels export without PHP and bad arguments stop before running a checkout", () => {
  const result = invoke("--labels");
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), labels());
  for (const args of [[], ["--wrong"], [adapter], [adapter, "--unknown"]]) {
    const failure = invoke(...args);
    assert.equal(failure.status, 2);
    assert.match(failure.stderr, /Usage|Expected an OSPOS checkout/);
  }
});
