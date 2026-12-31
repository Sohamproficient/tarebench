# Does the same label always give 234 g?

[Print six EAN-13 labels](ospos-labels.svg) · [Run the adapter](../examples/ospos.mjs) · [Report a different result](https://github.com/Sohamproficient/tarebench/issues/new?title=OSPOS%20scan%20result&body=OSPOS%20revision%3A%20%0AFormat%20order%3A%20%0ASynthetic%20label%20from%20this%20sheet%3A%20%0AExpected%20and%20observed%3A%20%0AInput%20method%20%28typed%2C%20scanner%20or%20adapter%29%3A%20%0A)

A label carries a net weight. If a second barcode format resets that weight to one unit, a 234 g item can ring up as 1 kg. This independent test for [Open Source POS](https://github.com/opensourcepos/opensourcepos) checks format order and receiving totals separately.

## Try one scan

Use an isolated test register with a sample item numbered `12345`, sold by the kilogram. Display at least three quantity decimals. Keep real stock and transactions out of this test.

1. Configure `02{I:5}{W:5}` first and `03{I:5}{P:5}` second.
2. Enter `0212345002346` in a fresh sale. Check for item `12345` and quantity **0.234**. Clear the test cart.
3. Reverse the formats and repeat in a fresh sale. Both orders should give the same result.

You can type the digits or scan the sheet. Check in a text editor that the scanner sends all 13 digits, including the leading zero. Start each trial with an empty cart so repeated additions do not obscure the result.

| Synthetic label | Item returned by the parser | Quantity | Price override |
| --- | --- | ---: | ---: |
| `0212345000014` | `12345` | 0.001 | None |
| `0212345002346` | `12345` | 0.234 | None |
| `0212345005002` | `12345` | 0.500 | None |
| `0212345012345` | `12345` | 1.234 | None |
| `0300123005006` | `00123` | 1 | 500 |
| `2000000000015` | `2000000000015` | 1 | None |

The price example checks the raw P field. The last label should pass through unchanged. For a register test, add corresponding test items first. The labels include EAN-13 check digits. The test does not assume OSPOS verifies the digits.

## Reproduce on a developer machine

From a TareBench source checkout, use Node.js 20+ and PHP CLI 8.2+ on your path. The commands execute code from the OSPOS directory, so use a trusted local checkout. The last command also needs BCMath. No Composer install, shop credentials, network connection or device is needed.

```sh
node examples/ospos.mjs --labels
node examples/ospos.mjs ../opensourcepos
node examples/ospos.mjs ../opensourcepos --receiving
```

The first command exports the expected labels as JSON. The other commands exit with 0 for a match, 1 for differences and 2 for setup or execution errors. Each mismatch names the label, test conditions and differing field.

- **Parser.** TareBench tares a virtual 125 g tray and uses the settled net weight to build each weight label. The adapter sends six labels in both format orders through OSPOS's own token classes and `Token_lib::parse_barcode()`. A minimal model base and configuration lookup stand in for CodeIgniter.
- **Receiving.** Weight is last so a format-order failure cannot hide a calculation problem. The adapter sends the decoded quantities to `Receiving_lib::get_item_total()` without constructing the session or database models. It checks four weights at a unit cost of 10 with BCMath scales 2 and 4. It also checks 0.001 × 0.125 × 800 at scales 2, 4, 5 and 6. The exact product before pricing is 0.000125 and the total should be 0.10. All examples have zero discount.

## Results on two revisions

| OSPOS source | Parser | Receiving totals |
| --- | ---: | ---: |
| [Master at 4b96cf3](https://github.com/opensourcepos/opensourcepos/commit/4b96cf38925df68ca2d2d673b695803a70083ab0) | 7/12 | 6/12 |
| [Proposed change at 190cb92](https://github.com/opensourcepos/opensourcepos/pull/4969/commits/190cb92c12d72116b42d51c3c8371f1a8f1db427) | 12/12 | 6/12 |

With price first, the older parser returned a null price for `0300123005006`. The proposed change kept 500 and preserved both leading zeros in the item number. Both revisions produced 2.30 instead of 2.34 for 234 g at a cost of 10 with BCMath scale 2.

A separate local experiment on 190cb92 matched all 12 receiving checks after applying the [proposed intermediate multiplication change](https://github.com/opensourcepos/opensourcepos/pull/4969) alone. It formats each quantity to three decimal places and passes 6 as the scale of the first `bcmul()`. The remaining arithmetic keeps the configured precision.

These are simulated, method-level results using PHP 8.5.14 via WebAssembly and Node.js 24. They do not cover the register UI, stock transfers, persistence, a physical scanner or the full upstream test suite.

## Help check another setup

If you try a different OSPOS revision, scanner or configuration, [share the smallest example](https://github.com/Sohamproficient/tarebench/issues/new?title=OSPOS%20label%20check&body=OSPOS%20revision%3A%20%0AFormat%20order%3A%20%0ASynthetic%20label%3A%20%0AExpected%20and%20observed%3A%20%0AInput%20method%3A%20%0A). Include the format order, one synthetic code from the sheet and what appeared. For totals include the cost, receiving multiplier and BCMath scale. Leave out receipts, real labels, customer details and device identifiers.
