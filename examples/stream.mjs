import { ScaleStream } from "../src/index.mjs";
const port = new ScaleStream({profile:"ascii", timeoutMs:2000});
const bytes = new TextEncoder();
for (const [at, chunk] of [[0,"US,NT 1."], [100,"246kg\r"], [200,"ST,NT 1.250kg\r"]]) {
  port.feed(bytes.encode(chunk),at);
  console.log(at, port.current);
}
console.log(2200, port.tick(2200)); // stale
