import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, existsSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {replay} from "../src/index.mjs";

for (const name of ["README.md","CONTRIBUTING.md","docs/integration.md","docs/case-format.md","docs/protocols.md","docs/release.md","docs/scale-checklist.md"]) {
  test(name+" · local links resolve and JSON snippets are valid", () => {
    const file = new URL("../"+name,import.meta.url);
    const body = readFileSync(file,"utf8");
    for (const [,link] of body.matchAll(/\]\(([^)]+)\)/g)) {
      if (!link.startsWith("http")) assert.ok(existsSync(new URL(link,file)),link);
    }
    for (const [,block] of body.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)) {
      const data = JSON.parse(block);
      if (data.format === "tarebench/1") assert.ok(replay(data).ok);
    }
  });
}

test("documented JavaScript examples parse as ES modules", () => {
  for (const name of ["README.md","docs/integration.md"]) {
    const doc = readFileSync(new URL("../"+name,import.meta.url),"utf8");
    const snippets = [...doc.matchAll(/\x60{3}js\r?\n([\s\S]*?)\r?\n\x60{3}/g)];
    assert.ok(snippets.length > 0);
    for (const [,input] of snippets) {
      const result=spawnSync(process.execPath,["--check","--input-type=module"],{input,encoding:"utf8"});
      assert.equal(result.status,0,result.stderr);
    }
  }
});
