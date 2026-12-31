# Does the same label always give 234 g?

[Print six EAN-13 labels](ospos-labels.svg) · [Run the adapter](../examples/ospos.mjs) · [Report a different result](https://github.com/Sohamproficient/tarebench/issues/new?title=OSPOS%20scan%20result&body=OSPOS%20revision%3A%20%0AFormat%20order%3A%20%0ASynthetic%20label%20from%20this%20sheet%3A%20%0AExpected%20and%20observed%3A%20%0AInput%20method%20%28typed%2C%20scanner%20or%20adapter%29%3A%20%0A)

A label carries a net weight. If a second barcode format resets that weight to one unit, a 234 g item can ring up as 1 kg. This independent test for [Open Source POS](https://github.com/opensourcepos/opensourcepos) checks format order and receiving totals separately.

## When two prefixes overlap

[Open Barcode lab](https://sohamproficient.github.io/tarebench/#barcode) or open the offline HTML and choose **Barcode lab**. Start with `2023456002341`. From the left the digits mean prefix `20`, item `23456`, weight `00234` and check digit `1`. A rule that searches for `02` anywhere can start at the second digit and consume the check digit.

| First matching rule | Item | Grams | At ₹200/kg |
| --- | --- | ---: | ---: |
| `02{I:5}{W:5}` at digit 2 | `34560` | 2,341 | ₹468.20 |
| `20{I:5}{W:5}` at digit 1 | `23456` | 234 | ₹46.80 |

Choose **Swap rules**, then **Match only at the start**. Both orders now give 234 g. A leading `^` in each fixed-prefix format is enough for the proposed first-match parser. It is an opt-in configuration change. Leave existing patterns that intentionally search inside the label alone.

The browser models numeric prefixes with an optional leading `^`, an item field of 1–9 digits, then 1–5 digits of grams or whole rupees. These must total 12 digits before the EAN check digit. Other regular expressions are outside its scope. The one rule matching at the start supplies the reference. If there is no unique reference, receipt comparison stays off. An actual register may use different rules, item prices, taxes or rounding. Both weight readings here use one synthetic rate, rounded half up to paise per line.

To check another label, enter its 13 digits or enter 12 and choose **Complete**. You can also build one by choosing a rule and supplying an item and value. Save the SVG or print at actual size. Always use test stock and check the scanned digits before trying a test sale. Changing the rules, label or rate clears the previous receipt.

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
node examples/ospos.mjs ../opensourcepos --prefixes
node examples/ospos.mjs ../opensourcepos --unanchored
node examples/ospos.mjs ../opensourcepos --receiving
```

The first command exports the expected labels as JSON. The other commands exit with 0 for a match, 1 for differences and 2 for setup or execution errors. Each mismatch names the label, test conditions and differing field.

- **Parser.** TareBench tares a virtual 125 g tray and uses the settled net weight to build each weight label. The adapter sends six labels in both format orders through OSPOS's own token classes and `Token_lib::parse_barcode()`. A minimal model base and configuration lookup stand in for CodeIgniter.
- **Prefix checks.** Four labels in both orders cover the overlapping `20` example, a different `20` item, a direct `02` label and a plain item. The `--prefixes` run uses explicit start anchors. The `--unanchored` run removes them and keeps the same expectations. This negative control should report a mismatch on [190cb92](https://github.com/opensourcepos/opensourcepos/pull/4969). A failing control here is useful evidence that the shifted match is reproducible.
- **Receiving.** Weight is last so a format-order failure cannot hide a calculation problem. The adapter sends the decoded quantities to `Receiving_lib::get_item_total()` without constructing the session or database models. It checks four weights at a unit cost of 10 with BCMath scales 2 and 4. It also checks 0.001 × 0.125 × 800 at scales 2, 4, 5 and 6. The exact product before pricing is 0.000125 and the total should be 0.10. All examples have zero discount.

## Results on two revisions

| OSPOS source | Parser | Receiving totals |
| --- | ---: | ---: |
| [Master at 4b96cf3](https://github.com/opensourcepos/opensourcepos/commit/4b96cf38925df68ca2d2d673b695803a70083ab0) | 7/12 | 6/12 |
| [Proposed change at 190cb92](https://github.com/opensourcepos/opensourcepos/pull/4969/commits/190cb92c12d72116b42d51c3c8371f1a8f1db427) | 12/12 | 6/12 |

With price first, the older parser returned a null price for `0300123005006`. The proposed change kept 500 and preserved both leading zeros in the item number. Both revisions produced 2.30 instead of 2.34 for 234 g at a cost of 10 with BCMath scale 2.

A separate local experiment on 190cb92 matched all 12 receiving checks after applying the [proposed intermediate multiplication change](https://github.com/opensourcepos/opensourcepos/pull/4969) alone. It formats each quantity to three decimal places and passes 6 as the scale of the first `bcmul()`. The remaining arithmetic keeps the configured precision.

These are simulated, method-level results using PHP 8.5.14 via WebAssembly and Node.js 24. They do not cover the register UI, stock transfers, persistence, a physical scanner or the full upstream test suite.

### A regression case for Token_libTest

On the unmodified parser from PR #4969 at `190cb92`, the anchored run matched **8/8** and the unanchored run matched **7/8**. The latter returned item `34560` and quantity `2.341` for `2023456002341` with `02` first. On master at `4b96cf3`, anchors alone matched **5/8** because a later non-match can reset the earlier weight. The parser change and explicit prefix rule address different problems.

This example fits `tests/Libraries/Token_libTest.php` in the proposed change. It tests the order in which the first rule must be skipped. The adapter above checks both orders and the additional controls.

```php
public function testParseBarcode_SkipsPrefixInsideLabel(): void
{
    $formats = ['^02{I:5}{W:5}', '^20{I:5}{W:5}'];
    $this->injectOsposSettings(['barcode_formats' => json_encode($formats)]);
    $item = '2023456002341';
    $quantity = $price = null;

    $this->tokenLib->parse_barcode($quantity, $price, $item);

    $this->assertSame('23456', $item);
    $this->assertSame(0.234, $quantity);
    $this->assertNull($price);
}
```

## Help check another setup

If you try a different OSPOS revision, scanner or configuration, [share the smallest example](https://github.com/Sohamproficient/tarebench/issues/new?title=OSPOS%20label%20check&body=OSPOS%20revision%3A%20%0AFormat%20order%3A%20%0ASynthetic%20label%3A%20%0AExpected%20and%20observed%3A%20%0AInput%20method%3A%20%0A). Include the format order, one synthetic code from the sheet and what appeared. For totals include the cost, receiving multiplier and BCMath scale. Leave out receipts, real labels, customer details and device identifiers.
