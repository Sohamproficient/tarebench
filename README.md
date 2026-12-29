# TareBench

**[Try the guided demo](https://sohamproficient.github.io/tarebench/)** · [Download the offline app](https://github.com/Sohamproficient/tarebench/releases/download/v0.5.0/TareBench.html) · [Check an actual till with Fieldbook](https://github.com/Sohamproficient/tarebench-fieldbook)

TareBench is an offline simulator for developers who connect retail scales to checkout software. Replay a stream of readings, inspect the bytes and compare your app’s decisions against a test case.

In the [cable test](examples/disconnect.json), the scale reports **500 g**. At **200 ms** the cable comes out. A sample app still allows checkout. TareBench highlights the exact step where it should have stopped.

[32-second introduction](docs/TareBench-intro.mp4) · [Transcript](docs/intro.txt) · [Integration guide](docs/integration.md)

![A simulated load moves, settles at 1,250 g and expires after silence](docs/reading.svg)

## Try it in a minute

1. Download [TareBench.html](TareBench.html) using the download control in the file view. Open the saved file in a browser and choose **Guided demo**. No installation, account, scale or internet connection is needed after download.
2. Set tare on a 125 g tray. Add 500 g of sweets, let the reading settle and record it. At ₹200/kg the basket contains **one ₹100 item**. Try a duplicate and unplug the simulated scale.
3. Choose **Catch a checkout bug**. An example app accepts a reading after the cable comes out. The reading log highlights the failure at **200 ms**. Choose **Try corrected app** to see the same five steps pass.

**Inspect the replay** opens the seven signals from the tray demo instead. Two stable frames are both valid measurements. The example checkout records the first one and waits for a new zero before accepting another item.

## Explore a recording

Press `/` to search the lab by number, title or state. On a phone, tap **Browse 20 cases**. Choose **Replay**, pause at the first change and move the slider one step at a time. Click a point on the graph or a row in the log to inspect its input. Change speed from 0.5× to 4× without changing the recorded timestamps.

**Run all 20** checks the built-in cases and leaves the open case and any app comparison intact. **Save results** downloads a summary of those simulations. [How to read the scores](docs/integration.md#how-to-read-a-comparison)

## What can I test?

| Question | Where to start |
| --- | --- |
| What if a weight expires, arrives in pieces or follows a reconnect? | **Replay lab** has [20 cases](src/cases.mjs) with 100 timed checks. Select a row or use the arrow keys to see each input. |
| How do I catch a bad test? | **Try a deliberate error** shows a 1,000× unit mistake at 300 ms. A case that disagrees with the reference cannot grade another app. |
| Will my parser behave the same way? | **Test another app against this case** exports [signals without answers](examples/disconnect.inputs.json) and compares JSON results from any language. |
| How do rates and tray weights affect a test basket? | **Virtual scale** lets you set tare, simulate faults and save both a [case](examples/tray.json) and a [basket CSV](examples/tray-basket.csv). |
| What does one message mean? | **Scale input** decodes pasted text or a CAS Type 2 reply. The [Python model](interop/cas_type2.py) generates simulated CAS replies. |
| How can I report a real test? | Use **Field report** and the [hardware checklist](docs/scale-checklist.md) to record a specific device, driver and software build. |

## Test your own checkout

For a first comparison, choose **02 Cable unplugged**. Expand **Test another app against this case**. Use **Save inputs** and feed the exported steps to your parser. Choose **Compare results** and import the array your app produced. **Save comparison** records each checked field and the differences. [See the file formats and sample adapter](docs/integration.md).

You can also run the example in a POSIX shell or Windows Command Prompt. The included adapter uses the reference decoder to demonstrate the interface. Substitute your application for the middle command when testing real software.

```sh
node bin/tarebench.mjs inputs 2 | node examples/pos-adapter.mjs | node bin/tarebench.mjs compare 2
```

### JavaScript example

```js
import {CheckoutStream} from "./src/index.mjs";

const checkout = new CheckoutStream({profile:"ascii", timeoutMs:2000});
const bytes = new TextEncoder();
checkout.feed(bytes.encode("ST,GS 0g\r\n"), 0);
checkout.feed(bytes.encode("ST,NT 0.500kg\r\n"), 250);
console.log(checkout.take(250)); // "500"
console.log(checkout.take(260)); // null
```

Use `ScaleStream` to inspect frames, or `CheckoutStream` to check the time and consume each load once. Call `tick` during idle periods and tell the stream when a connection changes. [Integration details](docs/integration.md) cover clock boundaries and batched records.

## What the evidence covers

All included examples are **simulations**. The text decoder supports a subset of ST/US records. The five- and six-digit CAS profiles require explicit units and decimal settings. See [protocol references and limitations](docs/protocols.md). Device, driver and application compatibility must be checked on the actual setup.

The optional Web Serial listener reads continuous text only after you choose a port. It sends no application commands, makes no network requests and saves no raw capture. Use isolated test equipment. TareBench cannot measure physical accuracy or approve a live transaction.

The virtual basket uses fictional INR prices. At ₹235.95 per kg, a 500 g item rounds from ₹117.975 to ₹117.98. Earlier basket lines keep their original rate. See the [case and pricing rules](docs/case-format.md).

## Develop locally

The application and command-line tools use the standard library. Use Node.js 20 or newer. Python 3.10 or newer runs the optional interoperability checks. Windows users can substitute `py -3` for `python3`.

```sh
node --test
node bin/tarebench.mjs verify
python3 -m unittest discover -s tests
node tools/build.mjs
node tools/site.mjs
```

Check the failure path with `node bin/tarebench.mjs verify examples/wrong-unit.fail.json`. The deliberate error should exit with code 1. The twenty built-in cases exclude it.

The last two build commands regenerate the single-file app and prepare a static demo in `dist/`. Open `dist/index.html` locally. See [testing and contributions](CONTRIBUTING.md) for the browser suite and [release instructions](docs/release.md) for optional hosting.

## Help improve TareBench

A useful first contribution is a small reproducible example with an independently checked expected result. If you have a scale, a redacted field report is especially valuable. Please keep hardware observations and synthetic fixtures separate.

[Contributing](CONTRIBUTING.md) · [Changes](CHANGELOG.md) · [MIT license](LICENSE)

The offline app embeds two subsets of Inter, copyright 2020 The Inter Project Authors, distributed under the [SIL Open Font License 1.1](web/fonts/OFL.txt). Both notices travel with the HTML.
