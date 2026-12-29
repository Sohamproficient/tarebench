import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync,readFileSync,readdirSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {build} from "../tools/build.mjs";
import {writeSite,siteFiles} from "../tools/site.mjs";

const names = ["LICENSE.txt","TareBench-intro.mp4","TareBench.html","index.html","intro.txt"];
test("static demo has only the approved files, a working offline copy and local links",()=>{
  const files=siteFiles();
  assert.deepEqual([...files.keys()].sort(),names);
  const home=files.get("index.html");
  assert.match(files.get("LICENSE.txt").toString(),/MIT License[\s\S]+SIL Open Font License/);
  assert.match(home,/<body data-entry="demo">/);
  assert.equal(files.get("TareBench.html"),build());
  assert.doesNotMatch(build(),/href="\.\/TareBench/);
  const targets=[...home.matchAll(/<a href="\.\/([^"]+)"/g)].map(m=>m[1]);
  assert.deepEqual(targets.sort(),names.slice(1).filter(n=>n!=="index.html"));
  assert.match(files.get("intro.txt").toString(),/1,250 g/);
  assert.equal(files.get("TareBench-intro.mp4").subarray(4,8).toString(),"ftyp");
  assert.equal(home.match(/<script>([\s\S]+?)<\/script>/)[1],build().match(/<script>([\s\S]+?)<\/script>/)[1]);
});
test("site builds repeatably from a path with spaces and stops on unrelated files",t=>{
  const directory=mkdtempSync(join(tmpdir(),"TareBench local ₹ "));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const expected=siteFiles();
  writeSite(directory);
  writeSite(directory);
  assert.deepEqual(readdirSync(directory).sort(),names);
  for (const [name,bytes] of expected) assert.deepEqual(readFileSync(join(directory,name)),Buffer.from(bytes));
  writeFileSync(join(directory,"local-draft.md"),"local");
  assert.throws(()=>writeSite(directory),/Unexpected content/);
  assert.equal(readFileSync(join(directory,"local-draft.md"),"utf8"),"local");
});
test("Pages workflow is opt-in and uploads only the static bundle",()=>{
  const yml=readFileSync(new URL("../.github/workflows/pages.yml",import.meta.url),"utf8");
  assert.match(yml,/workflow_dispatch:/);
  assert.match(yml,/if: inputs.confirm &&/);
  assert.doesNotMatch(yml,/^\s*(push|pull_request|schedule):/m);
  assert.match(yml,/path: dist\s/);
});
