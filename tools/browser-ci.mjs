// Optional CI runner. The standalone application has no package dependencies.
// Serve only the test page and the two public entry points on an ephemeral local port.
import {createServer} from "node:http";
import {readFileSync} from "node:fs";
import {once} from "node:events";
import {strict as assert} from "node:assert";
import {chromium,firefox,webkit} from "playwright";
import {siteFiles} from "./site.mjs";

const engine = process.argv[2];
const engines = {chromium,firefox,webkit};
assert.ok(Object.hasOwn(engines,engine),"Expected chromium, firefox or webkit");
const site = siteFiles();
const routes = new Map([
  ["/",site.get("index.html")],
  ["/TareBench.html",site.get("TareBench.html")],
  ["/tests/browser.html",readFileSync(new URL("../tests/browser.html",import.meta.url))]
]);
const server = createServer((req,res)=>{
  if (req.method !== "GET" || !routes.has(req.url)) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"});
  res.end(routes.get(req.url));
});
server.listen(0,"127.0.0.1");
await once(server,"listening");
const base = "http://127.0.0.1:"+server.address().port;
let browser;
try {
  browser = await engines[engine].launch();
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror",err=>errors.push(err.message));
  await page.goto(base+"/tests/browser.html");
  await page.locator("#status").filter({hasText:"checks passed"}).waitFor({timeout:45000});
  const status = await page.locator("#status").innerText();
  console.log(engine,status);
  const failures = await page.locator("#results .fail").allTextContents();
  assert.deepEqual(failures,[]);
  assert.match(status,/^[1-9]\d* \/ [1-9]\d* checks passed\. 0 failed\.$/);
  // Keyboard-only tour against the actual Pages entry point at a phone width.
  await page.setViewportSize({width:375,height:812});
  await page.goto(base+"/");
  const next = page.locator("#demoNext");
  await next.focus();
  for (let i=0;i<6;i++) await page.keyboard.press("Enter");
  assert.match(await page.locator("#demoStatus").innerText(),/offline/i);
  assert.equal(await page.locator("#demoPrice").innerText(),"₹100.00");
  await page.locator("#demoBug").click();
  assert.match(await page.locator("#externalResult").innerText(),/4 \/ 5 matched/);
  await page.locator("#fixedApp").click();
  assert.match(await page.locator("#externalResult").innerText(),/5 \/ 5 matched/);
  for (const entry of ["/TareBench.html","/"]) {
    await page.goto(base+entry+"#barcode");
    await page.locator("#bcPreview img").waitFor({state:"visible",timeout:5000});
    assert.match(await page.locator("#bcDelta").innerText(),/421\.40/);
    await page.locator("#bcAnchor").check();
    assert.equal(await page.locator("#bcFirstTotal").innerText(),"₹46.80");
  }
  assert.deepEqual(errors,[]);
} finally {
  try { await browser?.close(); } finally { server.close(); }
}
