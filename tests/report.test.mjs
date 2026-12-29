import test from "node:test";
import assert from "node:assert/strict";
import {formatFieldReport, checks, attempts} from "../src/report.mjs";

test("blank export ignores filled values and clears all outcomes", () => {
  const form = new Map([["Steps","private note"],["Test date","2026-12-28"],["Attempt 2","unexpected"]]);
  for (const check of checks) form.set(check,"Passed");
  const blank = formatFieldReport(form,true);
  assert.doesNotMatch(blank,/private note|2026-12-28|unexpected|Passed/);
  assert.equal(blank.match(/Not tested/g).length,10);
});
test("report uses an allowlist, preserves independent trials and safely indents multiline content", () => {
  const form = new Map([
    ["Stable reading","Partial"], ["custom","do not include"],["Timeout","false pass"],
    ["Observations","Line 1\r\n![image](example)\r<script>\u2028# header"]
  ]);
  attempts.forEach((a,i)=>form.set(a,"Trial "+(i+1)));
  const report = formatFieldReport(form);
  assert.match(report,/Stable reading — Partial/);
  assert.match(report,/Timeout — Not tested/);
  assert.equal(report.match(/    Trial [123]/g).length,3);
  assert.doesNotMatch(report,/do not include|false pass/);
  assert.ok(report.includes("    Line 1\n    ![image](example)\n    <script>\n    # header"));
  assert.ok(report.includes("No simulation results are imported."));
});
