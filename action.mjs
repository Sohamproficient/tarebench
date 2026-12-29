import {appendFileSync, readFileSync, realpathSync, statSync} from "node:fs";
import {isAbsolute, relative, resolve, sep} from "node:path";
import {cases, compare, compareCart, validate} from "./src/index.mjs";

const env = process.env;
const limit = 2_000_000;
function readJSON(root, name) {
  if (isAbsolute(name)) throw new Error();
  const file = realpathSync(resolve(root, name));
  const path = relative(root, file);
  if (isAbsolute(path) || path === ".." || path.startsWith(".." + sep)) throw new Error();
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > limit) throw new Error();
  const content = readFileSync(file);
  if (content.length > limit) throw new Error();
  return JSON.parse(content.toString("utf8").replace(/^\uFEFF/, ""));
}

// Only print known labels and validated numbers. File names, raw readings,
// case titles and parse errors may contain sensitive data or runner commands.
let problem = "Set both scenario and observations to compare your application.";
try {
  const scenario = env.INPUT_SCENARIO?.trim();
  const observations = env.INPUT_OBSERVATIONS?.trim();
  if (!scenario || !observations) throw new Error();
  problem = "Use a valid case number or a consistent case JSON file in the workspace (up to 2 MB).";
  const root = realpathSync(env.GITHUB_WORKSPACE);
  const cart = scenario === "cart" || scenario === "cart-bill";
  const fixture = cart ? null : /^\d+$/.test(scenario) ? cases[Number(scenario)-1] : readJSON(root, scenario);
  if (!cart) validate(fixture);
  problem = "Provide a JSON file of observations in the workspace (up to 2 MB).";
  const actual = readJSON(root, observations);
  problem = "Expected one snapshot per signal, in order, with matching millisecond timestamps.";
  if (cart) problem = "Provide 13 ordered cart snapshots with whole grams and writes." +
    (scenario==="cart-bill" ? " Include amountPaise in every snapshot." : " Supply amounts on every row or none.");
  const check = cart ? compareCart(actual,{requireAmounts:scenario==="cart-bill"}) : compare(fixture,actual);
  const {passed, total, results, ok} = check;
  const first = results.findIndex(row => !row.pass) + 1;
  const score = "TareBench matched " + passed + " of " + total + " snapshots." +
    (cart ? (check.amounts ? " Amounts checked." : " Quantities and writes only.") : "");
  const failures = [];
  for (const [i, row] of results.entries()) {
    if (!row.pass && failures.length < 10) {
      failures.push("Step " + (i+1) + " at " + row.step.ms + " ms differs in " + row.differences.join(", ") + ".");
    }
  }
  problem = "Could not write GitHub Actions results.";
  appendFileSync(env.GITHUB_OUTPUT, "passed=" + passed + "\ntotal=" + total + "\nfirst-mismatch=" + first + "\n");
  if (env.GITHUB_STEP_SUMMARY) {
    const lines = ["### " + score, "", ...failures.map(message => "- " + message)];
    if (total - passed > failures.length) lines.push("", "Showing the first ten differences.");
    appendFileSync(env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
  }
  console.log(score);
  for (const message of failures) console.log("::error::" + message);
  if (!ok) process.exitCode = 1;
} catch {
  console.log("::error::" + problem);
  process.exitCode = 2;
}
