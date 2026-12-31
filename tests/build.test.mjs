import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {Script} from "node:vm";
import {VERSION} from "../src/index.mjs";
import {build} from "../tools/build.mjs";

const read = name => readFileSync(new URL("../"+name,import.meta.url),"utf8").replace(/\r\n/g,"\n");
test("bundled single-file app is reproducible, self-contained and has a valid classic script", () => {
  const page = read("TareBench.html");
  assert.equal(page,build(),"Run node tools/build.mjs to update the HTML file");
  assert.equal(VERSION,JSON.parse(read("package.json")).version);
  assert.match(page,/default-src 'none'/);
  assert.doesNotMatch(page,/<(?:script|link|iframe|img)\b[^>]+(?:src|href)=/i);
  const script = page.match(/<script>([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(()=>new Script(script));
  assert.doesNotMatch(script,/\b(?:fetch|XMLHttpRequest|WebSocket|localStorage|sendBeacon|sessionStorage)\b/);
});
test("each static DOM lookup has exactly one target", () => {
  const shell = read("web/shell.html")+read("web/demo.html");
  const ids = [...shell.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for (const file of ["web/barcode.mjs","web/device.mjs","web/lab.mjs","web/bench.mjs","web/demo.mjs","web/comparison.mjs","web/plot.mjs","web/controls.mjs"]) {
    for (const [,id] of read(file).matchAll(/\$\("([^"]+)"\)/g)) assert.ok(ids.includes(id),file+": missing "+id);
  }
});

test("offline typography has two licensed local fonts and no remote styles", () => {
  const html = read("TareBench.html");
  assert.match(html,/font-src data:/);
  assert.ok(html.includes(read("LICENSE")));
  assert.ok(html.includes(read("web/fonts/OFL.txt")));
  const css = html.match(/<style>([\s\S]+?)<\/style>/)[1];
  assert.doesNotMatch(css,/@import|url\(\s*['"]?(?:https?:)?\/\//i);
  const encoded = [...css.matchAll(/data:font\/woff;base64,([a-zA-Z0-9+/=]+)/g)];
  assert.equal(encoded.length,2);
  for (const [i,weight] of [400,700].entries()) {
    const woff = Buffer.from(encoded[i][1],"base64");
    assert.equal(woff.subarray(0,4).toString(),"wOFF");
    assert.equal(woff.readUInt32BE(8),woff.length);
    assert.deepEqual(woff,readFileSync(new URL("../web/fonts/Inter-"+weight+".woff",import.meta.url)));
  }
});
