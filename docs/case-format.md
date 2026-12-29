# TareBench case format 1

One JSON object defines a sequence of received bytes and clock or connection events. The reference is [validate](../src/replay.mjs). The browser and CLI accept files up to 2,000,000 bytes.

```json
{
  "format": "tarebench/1",
  "title": "Expire one gram",
  "note": "One positive reading followed by two seconds of silence.",
  "settings": {"profile": "ascii", "timeoutMs": 2000},
  "steps": [
    {"ms": 0, "hex": "53 54 2C 47 53 20 31 67 0D", "state": "stable", "grams": "1", "basis": "gross"},
    {"ms": 2000, "event": "tick", "state": "stale", "grams": null, "basis": null}
  ]
}
```

## Rules

- `title` and `note` are required nonempty single-line strings up to 80 and 400 UTF-16 code units. Avoid control characters and directional overrides.
- `profile` is required. Use `ascii`, `pd2-5` or `pd2-6`. CAS profiles also require `unit` of `g`, `kg` or `lb` and integer `places` from 0 through 3. Omit both for text. `timeoutMs` defaults to 2,000 and accepts integers from 100 to 60,000.
- Include 1–1,000 steps. Each has `ms` between 0 and 86,400,000 inclusive. Use nondecreasing integers. Steps with equal times run in file order.
- Each step has exactly one of `hex` or `event`. Use 1–512 hexadecimal bytes separated by single spaces. CR is `0D`, LF is `0A` and STX is `02`. Raw input is limited to 128 bytes per record before the delimiter.
- A case starts online and waiting. Use `disconnect`, `connect` and `tick`. Each connect or disconnect must change the connection state. Bytes while offline are invalid test input.
- Every expected snapshot specifies `state` and `grams`. Weight is an exact decimal **string** or null. Use no leading zeroes except for zero or a fraction below one. Do not include insignificant trailing fractional zeroes. The accepted range is 0 to 1,000,000 g inclusive with at most nine fractional digits.
- `basis` is optional. Its allowed values are `"gross"`, `"net"` and null. Omitting it skips the check. Specifying null requires the app to return an explicit null.
- `usable` is derived for the expected answer. Only a stable positive reading qualifies. An observed result must provide the actual Boolean, even for a hold. Unexpected fields in a full case are rejected.

## Expected states

| State | Grams in the reference decoder | Meaning |
| --- | --- | --- |
| waiting | null | Open with no new reading |
| partial | null | Input has started but no complete record yet |
| stable | positive | Eligible for review |
| moving | numeric for text, null for CAS flags | Display only |
| zero | "0" for a numeric zero, null for a flag | No positive load |
| unverified | numeric | Text omitted stability |
| negative | null | Below zero or negative flag |
| overload | null | Device reports overload |
| invalid | null | Corruption, unsupported data or invalid framing |
| stale | null | Timeout reached |
| offline | null | Connection closed |

The validator also rejects contradictory answers. An offline connection cannot produce a stable quantity. Reconnection begins in waiting. A stable weight must be positive. A negative or invalid reading cannot carry grams. A CAS motion flag carries no number, and the zero flag is distinct from an all-zero digit field. A well-formed case can still have incorrect answers. The reference replay shows every disagreement. For example, a clock tick alone cannot supply a missing weight, a blank line cannot refresh a timeout and a valid gram value can still be off by a factor of 1,000.

### Two ways to check a case

- `replay(test)` and CLI `verify` keep a well-formed case inspectable, even if its answers disagree with the reference. This makes a deliberate negative control useful. A structural error still rejects the case.
- `validate(test)`, `inputs(test)`, `compare(test, observations)` and `replay(test, factory)` require every asserted field to agree with the reference first. A contradiction identifies the first bad step, timestamp and fields. Fix the signals, settings or expectation before comparing an app. If the decoder itself is wrong, preserve the failing case for investigation.

An independent expected value is important. Agreement with this decoder alone cannot prove that a device really uses the chosen profile.

## Reading the graph

The graph uses elapsed signal time when timestamps are distinct. If two or more signals share a timestamp, **Weight by step** uses their order in the file. A single reading is drawn at the centre with one time label. Follow the selected step in the log for exact values, especially when several points occupy the same pixel. Missing weights break the trace. A dot on the baseline can indicate a missing measurement, so always check the state.

The slider selects a step. For playback, the viewer clamps each interval to 60–1,500 ms, divides it by the selected speed and uses a minimum delay of 24 ms. Browser scheduling can add more delay. Verification and exports always use the original timestamps.

## Packet boundaries

The expected snapshot is the state after the entire step. Several records in a chunk can supersede each other. A partial tail immediately removes eligibility. For individual record assertions, put each record in its own step, even with the same timestamp.

Blank separators do not refresh the prior reading. An existing reading expires after the configured period of silence. A separate deadline for unfinished records starts at the first byte and includes the terminator. Fragments cannot extend that deadline. At the default setting a frame starting at 0 ms must complete before 2,000 ms. Late fragments and oversized or corrupt lines are discarded through the next terminator. Disconnect clears the buffer. Reconnection never restores a prior reading.

## Input-only version

`tarebench/input-1` contains just `format`, normalized `settings` and `steps`. Steps retain `ms` and their `hex` or `event`. See [the sample input](../examples/disconnect.inputs.json) and [the corresponding results](../examples/disconnect.observed.json). An input-only file is for adapters. Use a full case in **Open case**.

## Virtual scale

A new trial starts with a numeric zero at 0 ms. Most actions add 250 ms. **Wait 2 s** adds 2,000 ms. Each trial accepts up to 200 signals, including its first zero. A basket action changes the example consumer only. The exported case captures wire data and expected decoder snapshots, without the basket or button presses. Replaying it tests decoding alone.

### Tray and amount rules

The mass box accepts 1–9,999 whole grams with no separators or exponent notation. In text mode a stable empty tray of 1–9,998 g can be tared before recording it. The mass box then takes the gross total. An item lighter than the tray gives a negative indication. Return to zero before continuing. A simulated cable reconnect preserves the configured tray and requires a fresh zero. CAS tray controls are hidden because the two CAS profiles do not expose a gross or net flag.

Rates are fictional INR per kilogram with one to six integer digits and up to two decimal places, from ₹0.01 to ₹999,999.99. Type digits with an optional decimal point, omitting currency symbols and grouping commas. Rates become whole paise before multiplication. For each line the app adds 500 to the product of net grams and paise per kilogram, divides by 1,000 and takes the integer part. This rounds a half-paisa upwards. It sums rounded lines and leaves the original weights unchanged.

A 125 g tray and 625 g gross yield 500 g net. At ₹235.95/kg the exact amount is ₹117.975. The line shows ₹117.98. A later rate change applies only to future items.

The CSV has one row per recorded test item, in recording order. The fields give evidence type, item number, simulated signal time in milliseconds, gross grams, tray grams, net grams, rupees per kg and rounded rupees. Each row is labelled simulated. This is separate from the case JSON. Save both files before resetting or closing a trial if you need both views.
