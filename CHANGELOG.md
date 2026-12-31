# Changes

## 0.8.0 · Test a barcode before a sale

- Open Barcode lab online or offline to validate an EAN-13, build a test label, save an SVG or print it. Compare the first matching rule with the one at the start of the label, then check a test receipt.
- Run the Open Source POS adapter against a trusted local checkout. The prefix checks cover overlapping formats in both orders. Receiving totals have their own test.
- Include the adapter, its guide and the six-label sheet in the Node package. No runtime dependencies or network requests are needed for the lab.

## 0.7.0 · Check the bill after a reconnect

- Replay a lost manual edit and a late reading from a closed port. The guided demo shows the first mismatch and its cost at a simulated ₹200 per kg.
- Export 13 cart events and compare an app’s quantities, write counts and optional line totals. The CLI, browser, library and GitHub Action share one set of expectations.
- Use the Posnic checkout adapter on a trusted source tree without a physical scale. The existing parser adapter and 20 reference cases are unchanged.

## 0.6.0 · Test a checkout in CI

- Install the Node library and CLI from a versioned npm tarball on GitHub.
- Compare your app’s observations in GitHub Actions. A mismatch reports the step, timestamp and affected fields without printing captured values.
- Run the five-step simulated cable test against a local copy of Posnic’s scale parser. Connection events are simulated by the adapter.

## 0.5.0 · Public beta candidate

- Search cases by number, name or signal state. On a phone, open the list from **Browse 20 cases**.
- Pause and resume playback, change speed, pick a point on the graph or move the slider. The chart now uses the input order when timestamps coincide. A single sample shows exactly one time.
- Kept the active case and app comparison in place during a complete built-in run. Added a separate JSON summary of the simulated suite. Reference and app results appear side by side with the reading.
- Added persistent import errors. Switching tools cancels unfinished file reads. Tare and record actions recheck the current load if the browser restored a form value.
- Improved small-screen layouts and embedded the interface fonts for offline use. Added browser coverage for long recordings, price limits, keyboard navigation and screen widths from 320 to 1,600 pixels.
- The command line accepts case numbers with leading zeroes and identifies mismatches by step and time. The case format and decoder API are unchanged.

## 0.4.0 · Public beta candidate

- Added an interactive six-move checkout, a silent 32-second introduction and a text transcript. The demo uses its own basket and can export the exact signal sequence.
- Added an in-browser comparison between a faulty and corrected app. Inspect an app mismatch in the log and save a field-by-field JSON report.
- Fixed a false pass in external comparisons. A case must agree with the reference before it can grade an app. This covers missing, partial and expired readings, wrong units, and reconnection. Reference replay still shows deliberate failures.
- Added simulated Web Serial browser checks, POSIX pseudo-terminal tests and a static site build with an optional manual Pages workflow.
- **API change** — `validate`, `inputs`, `compare` and `replay(test, factory)` reject contradictory answer keys. Use `replay(test)` without an adapter to inspect a disagreement. The version 1 case format is unchanged.
- All included examples are synthetic. Physical device support remains unverified.

## 0.3.0 · Review build

- Added a tray example with gross and net readings, sample pricing in rupees, integer-paisa line amounts and an exportable simulated basket.
- Corrected expired fragments. Both silence and the total age of an unfinished frame are checked against the timeout.
- Cancelled pending weights after edits. A fresh stable signal is required before recording. Added a clock-aware checkout consumer that observes every record in a packet.
- Rejected inconsistent offline expectations and malformed weights. Pasted line breaks cannot silently join digits. Late file reads cannot overwrite more recent selections.
- Cleared live readings before waiting for port shutdown. Improved keyboard inspection and confirmation before a trial reset.
- Added four replay scenarios and regression, pricing and stress tests. The catalogue now has 20 scenarios with 100 expected snapshots.
- Existing coherent version 1 case files still work. Stricter validation can reject older files containing contradictory expected states or values above the diagnostic ceiling.

## 0.2.0 · Review build

- Added a virtual scale, a one-load basket example and export of user-created test cases.
- Expanded the replay library to 16 cases and 80 timed snapshots. New cases cover mixed status flags, delayed CAS replies, container tare and oversized text records.
- Added answer-free fixtures, independent app comparison and a deliberate failure for an unsafe offline decision.
- Added the Python Type 2 reply model, two request and reply transcripts and cross-language checks.
- Added tests for the decoder, replay format, CLI, browser, port lifecycle and offline bundle.

## 0.1.0 · Initial prototype

- Introduced the text and CAS decoders, replay lab, sample viewer, optional serial listener and private field report form.
