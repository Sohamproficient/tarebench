# Test a cart after a reconnect

A parser can read every weight correctly and still put the wrong quantity on a sale. This test follows one selected, kilogram-priced line through two cable failures. [Try the simulated example](https://sohamproficient.github.io/tarebench/#cart) or open the offline app, choose **Guided demo** and expand **Does a reconnect change the bill?**

## What should happen

The example rate is ₹200 per kg, with no taxes, discounts or rounding increments. The expected weights, write counts and amounts are specified independently of the demo checkout.

| Time | Action | Expected line |
| --- | --- | --- |
| 0 ms | A settled 500 g is available when the cashier presses Weigh. | 500 g, ₹100, one scale write |
| 100–200 ms | Unplug. Press Weigh again. Type 750 g while that request is waiting. | 750 g, ₹150, still one scale write |
| 1100–1210 ms | Reconnect. Moving 340 g is followed by settled 330 g. | 750 g, ₹150. The manual edit wins. |
| 1250 ms | Press Weigh again. | 330 g, ₹66, two scale writes |
| 1400–1500 ms | Unplug, request a weight and deliver 999 g from the **old** port. | 330 g, ₹66. Keep the request pending. |
| 2400–2500 ms | Reconnect and deliver a fresh 620 g. | 620 g, ₹124, three scale writes |

At 1210 ms the broken example replaces the typed quantity, reducing the simulated line by ₹84. The next button press can restore the right quantity while the write counter still reveals an extra edit. Seven mismatched snapshots can come from a single bad write.

## Connect your own checkout

1. Use a test sale with one selected line and no customer details. Start connected, with a quantity of 1 kg and the scale write counter at zero. Run `npx tarebench cart-inputs > cart-inputs.json` or choose **Save inputs**.
2. Read the `steps` array of the `tarebench/cart/1` file in order. Use `ms` as simulated time. On `weigh`, deliver any included frame **before** requesting a settled reading. Leave the request pending if necessary. Do not block the next event while waiting for it.
3. For `disconnect`, close the current port and keep a reference to it. For `reconnect`, run the retry and attach a fresh port. Send `frame` to the current port and `retired` to the closed port. Each ASCII frame includes its terminating carriage return. For `type`, convert the input grams to kilograms and enter the quantity as the cashier would.
4. Let the current event’s callbacks finish. Record the selected quantity, cumulative number of scale-driven cart updates and, when available, the app’s line amount. Count a repeated write even when its value stays the same. Exclude any edits made by the cashier.

Return a JSON array with 13 entries in order. Its first entry with price coverage would look like this.

```json
{"ms":0,"grams":500,"writes":1,"amountPaise":10000}
```

Use non-negative whole numbers. ₹100 equals 10,000 paise. Read the line amount from the application itself. Recalculating it from grams in the adapter can conceal a bug in the checkout. Leave out `amountPaise` on every row if the price is unavailable. A partial column is rejected.

```sh
npx tarebench cart-check --amounts < observed.json
npx tarebench cart-check --json < observed.json
```

The first command requires prices. The second checks them when present and reports whether they were included. Exit codes are 0 for a match, 1 for a mismatch and 2 for invalid input. Use **Check my JSON** to inspect the same file locally. The browser, action and CLI accept up to 2 MB. **Save comparison** writes the report, which is separate from the observations file.

The public module exports `cartInputs()`, `compareCart(rows, {requireAmounts: true})` and `sampleCart()`. Try `sampleCart({keepEdit: false})` for a known failure. Keep these example observations separate from evidence gathered in another app.

## GitHub Actions

After your existing test step writes `observed.json`, add this step. Choose `cart` for an adapter that can only report the quantity and write count.

```yaml
- name: Check the cart and line totals
  uses: Sohamproficient/tarebench@v0.8.0
  with:
    scenario: cart-bill
    observations: observed.json
```

The action prints the first differing steps and fields. It omits captured values from its messages and exposes `passed`, `total` and `first-mismatch` as outputs.

## Reproduce the Posnic comparison

Use Node.js 20 or newer and a **trusted** local source tree. The [adapter](../examples/posnic-cart.mjs) executes JavaScript from that tree. Run the following from the TareBench root with each revision in turn.

```sh
node examples/posnic-cart.mjs ../POS
node examples/posnic-cart.mjs ../POS --observations > observed.json
node bin/tarebench.mjs cart-check < observed.json
```

| Source | Snapshots matched | First difference |
| --- | ---: | --- |
| [Posnic ddf0d85](https://github.com/Posnic/POS/tree/ddf0d85adbd14c0ee00cdb3e6eee630266fd0261) | 6/13 | 1210 ms, 330 g replaced 750 g |
| Same revision plus the manual edit guard alone | 10/13 | 1500 ms, a closed port supplied 999 g |
| Same revision plus the closed-port guard alone | 6/13 | 1210 ms, 330 g replaced 750 g |
| [Both changes in the fork](https://github.com/Sohamproficient/POS/tree/a9a4722a8fc3a40fade5f521cccfacd45898c598) | 13/13 | None |

The adapter runs the local hardware manager, scale parser, weight bridge and sales weight handler. It supplies an in-memory port, retry clock, Electron link and a minimal quantity field. It checks the value and number of writes. It does not start the desktop app, test real hardware or inspect any Posnic price. The ₹84 difference belongs to the TareBench example.

A separate [test branch in the fork](https://github.com/Sohamproficient/POS/tree/tarebench-replay/tests) uses the project's jQuery and a jsdom cart row. With the fork's test dependencies installed, run these commands from that branch with TareBench next to it.

```sh
node --test tests/scale-replay.test.js
node ../tarebench/bin/tarebench.mjs cart-inputs | node tests/replay-scale-cart.js | node ../tarebench/bin/tarebench.mjs cart-check
```

The self-contained test reads a checked-in copy of the input events. The pipeline obtains fresh inputs and grades the observations in TareBench. Both are simulations on a fork. Upstream adoption is a separate decision.
