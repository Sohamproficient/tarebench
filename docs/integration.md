# Compare a checkout app with a case

A parser can return the correct number and still expose it to checkout at the wrong time. Every test therefore checks the decision to expose the number as well as the value.

## No code needed to inspect the example

In **Replay lab**, expand **Test another app against this case** and choose **Try faulty app**. The example opens case 02 with one wrong decision. Select **Inspect failing signal** to see the row at 200 ms. **Try corrected app** checks the same signals with the corrected decisions. Both examples use the checked-in result arrays.

### Import the same results yourself

1. In **Replay lab**, choose **02 Cable unplugged**.
2. Expand **Test another app against this case** below the reading log.
3. Choose **Compare results** and open [disconnect.unsafe.json](../examples/disconnect.unsafe.json). One step fails. At 200 ms the simulated app marked the offline reading usable.
4. Open [disconnect.observed.json](../examples/disconnect.observed.json) through **Compare results**. All five snapshots should match.

Both files are prepared examples. A green result only describes the observations supplied. It does not prove the observations came from a specific app.

## How to read a comparison

The **Reference** score checks the expected answers against TareBench. After a comparison the **App** score tells you how many observations agreed. The two scores can differ. The **App** column then marks each match or mismatch. The state and grams in the table remain the reference values. The selected row lists any differences. Use **Next app mismatch** to cycle through multiple failures, including steps with equal timestamps.

**Save comparison** writes a separate `tarebench/comparison-1` JSON report. It includes the tool version, normalized settings, source (`import`, `sample-faulty` or `sample-corrected`), built-in case number when applicable, totals and a row for each step. Rows include expected and observed fields plus the names of mismatches. Unchecked basis values are omitted. Unexpected object or array values in an observed field are represented by an invalid-type marker.

The report omits raw bytes, case titles, notes and free-form adapter diagnostics. Actual field values supplied by an adapter can still contain private text. Review the file before sharing. Save the original case separately if another person needs to reproduce the result.

### Built-in suite results

**Run all 20** runs the built-in reference cases. It never grades the loaded custom case or the supplied app results. **Save results** writes `tarebench-suite.json` with the format `tarebench/suite-1`, the version, simulated evidence label, scope, overall totals and the results for each built-in case. If an expectation fails, its entry records the one-based step, timestamp and affected fields. The suite excludes the deliberate error.

To share a result for a different application, use **Save comparison**. The CLI's `--json` output contains more information, including input bytes and diagnostic fields. Review it for private content first.

## Test a different application in any language

**Save inputs** downloads an answer-free fixture for the selected case. The same workflow works from the command line. The following one-line command runs in a POSIX shell or Windows Command Prompt with Node on the path.

```sh
node bin/tarebench.mjs inputs 2 | node examples/pos-adapter.mjs | node bin/tarebench.mjs compare 2
```

The [adapter example](../examples/pos-adapter.mjs) uses the reference parser to demonstrate the wiring. To learn anything about your software, replace it with your own implementation. A simple way to do this is to expose the same method that handles incoming serial data in a test process.

1. Read the [input-only JSON](../examples/disconnect.inputs.json). Configure your parser once per case.
2. Advance a test clock to each `ms` before processing the corresponding event or bytes. Use the supplied receive boundaries. A step can contain a prefix, one message or several messages.
3. Capture your app’s **current** state immediately after the step. Include idle ticks and connection events. Report what your app would actually do, without looking at expected output.
4. Write a single JSON array to standard output. Send diagnostic logging to standard error. Each input needs one output object in the same order. The time must match exactly. For example, an offline step could return the following object.

```json
{"ms":200,"state":"offline","grams":null,"basis":null,"usable":false}
```

5. Run `compare` against the same case number or full case JSON. Add `--json` to keep the detailed differences. A file generated with `inputs` omits the expected answers and cannot serve as the comparison target.

```sh
node bin/tarebench.mjs compare 2 < examples/disconnect.observed.json
node bin/tarebench.mjs compare 2 --json < examples/disconnect.unsafe.json
```

The second example should return exit code 1. In PowerShell, use `Get-Content -Raw examples/disconnect.unsafe.json | node bin/tarebench.mjs compare 2 --json` for text input.

## In-process JavaScript

```js
import {cases, replay, ScaleStream, CheckoutStream} from "./src/index.mjs";

const result = replay(cases[1], settings => new ScaleStream(settings));
console.log(result.results.filter(row => !row.pass));

const checkout = new CheckoutStream({timeoutMs:2000});
const encoder = new TextEncoder();
checkout.feed(encoder.encode("ST,GS 0g\r\n"), 0);
checkout.feed(encoder.encode("ST,GS 500g\r\n"), 250);
console.log(checkout.available(250)); // "500"
console.log(checkout.take(250));      // "500"
console.log(checkout.take(250));      // null
```

The optional factory supplies a synchronous adapter with `feed(Uint8Array, ms)`, `tick(ms)`, `connect(ms)`, `disconnect(ms)` and a `current` snapshot. The snapshot supplies `state`, `grams`, `basis` and `usable`. The functions `inputs(test)` and `compare(test, observations)` expose the file workflow directly. The input format is [documented separately](case-format.md).

`ScaleStream.feed` returns all completed records, including invalid ones. Its `current` getter returns only the last snapshot, which can be partial. Supply nondecreasing integer timestamps in milliseconds. Call `tick` while idle and before using a value. Tell the stream about connection changes. `incomplete` indicates a partial input or a discarded record awaiting its delimiter.

For a checkout that needs one weight per load, use **CheckoutStream**. It runs the same decoder and also checks each completed record, any partial tail and the elapsed time before each new packet. This matters if an overload and a fresh stable record arrive together. The current reading can be stable while the checkout remains locked. Use **available(ms)** for a preview and **take(ms)** to consume the weight once. Both calls check the clock again, including when an idle timer was missed. Call connect and disconnect on link changes.

**LoadLatch** is the lower-level consumer. It requires numeric zero before a stable positive load. Motion or a partial frame hides the pending weight. A missed deadline, invalid data, a lost connection, a status-only zero or a negative reading requires another numeric zero. Calling **cancel()** discards a pending candidate without consuming the load. When integrating the latch directly, present all transitions in order. A final snapshot alone may hide an earlier error in the same packet.

Neither example identifies a physical item, detects a faulty zero signal or measures the accuracy of the underlying scale. For a live application test its own policies independently. The simulated basket and test prices do not control the optional serial listener.

## Command reference

| Command after `node bin/tarebench.mjs` | Input and output |
| --- | --- |
| `list` | Print built-in case numbers and names |
| `export 2` | Write a full test case, including expected answers |
| `verify` | Run the built-in suite |
| `verify file.json --json` | Run one or more named case files and print details |
| `inputs 2` | Emit an input-only fixture for a case number or file |
| `compare 2` | Read one array of observations from standard input |
| `decode ascii` | Read raw text bytes, write one JSON object per completed record |
| `decode pd2-5 lb 2` | Decode raw CAS bytes using the selected width, unit and decimal places |
| `--version` | Print the build version |

Case numbers such as `02` and `2` select the same case with `inputs`, `export` or `compare`. The text report identifies a failing step by its position and timestamp.

`verify` and `compare` return 0 on a match, 1 on a mismatch and 2 for command, file or alignment errors. A disagreement between a well-formed case and the reference returns 1 with `verify`. That case is invalid as an answer key, so `inputs` and `compare` return 2. In-process `validate(test)` and `replay(test, factory)` also check the reference before running an adapter. `decode` is a stream inspector. A complete invalid frame prints an invalid record, while a truncated final frame causes exit 2. Use a timed case for silence and reconnect behavior. Text hex dumps must be converted to bytes before using `decode`. The browser’s CAS sample field accepts spaced hex directly.
