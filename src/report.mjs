import {VERSION} from "./scale.mjs";

export const setupLabels = [
  "Test date", "POS application, version and package", "Operating system and build",
  "Manufacturer and exact model", "Revision and firmware, if available",
  "Cable, connection and adapter", "Driver name and version", "Port settings, units and output mode",
  "Successful attempts / total attempts"
];
export const checks = [
  "Units and precision", "Stable reading", "Movement", "Zero and tare",
  "Malformed input", "Cable disconnect", "Reconnect", "Timeout", "Manual entry fallback", "Restart"
];
export const attempts = ["Attempt 1", "Attempt 2", "Attempt 3"];
export const outcomes = ["Not tested","Passed","Partial","Failed","Not applicable"];

/** Explicit local export. Only the listed form fields may enter the report. */
export function formatFieldReport(data, blank = false) {
  // Indent free text as code in Markdown to avoid rendering pasted HTML or remote images.
  const lines = ["# Scale field report", "", "Private "+(blank ? "checklist" : "draft")+" · self-reported, not independently verified.",
    "Generated locally by TareBench "+VERSION+". No simulation results are imported.","",
    "Use one physical device, synthetic products and at least three attempts where possible.",
    "Remove customer, payment, credential, address, phone and shop information before sharing.","",
    "## Environment",""];
  function add(field) {
    const content = blank ? "" : String(data.get(field) ?? "").trim();
    lines.push("**"+field+"**","","    "+(content || "(not recorded)").replace(/\r\n?|\n|\u2028|\u2029/g,"\n    "),"");
  }
  setupLabels.forEach(add);
  lines.push("## Checks","");
  for (const c of checks) {
    const outcome = data.get(c);
    lines.push("- "+c+" — "+(blank || !outcomes.includes(outcome) ? "Not tested" : outcome));
  }
  lines.push("","## Individual attempts","","Compare the display, app quantity, unit, expected amount and actual amount.","");
  attempts.forEach(add);
  lines.push("","## Method and results","");
  ["Steps","Observations","Limitations"].forEach(add);
  lines.push("Attach redacted evidence separately. This report does not certify compatibility.","");
  return lines.join("\n");
}
