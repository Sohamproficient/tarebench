# Continuous-output scale test checklist

Use one physical scale, one connection setup and one application build per report. This is a blank procedure. A simulated stream belongs in a separate parser test. Never count it as a successful device run.

## Before testing

- Use an isolated checkout with test data and disabled payment or receipt submission. Close other software using the port.
- Record the model and firmware, application build and package source, OS build, adapter and driver version, nonsensitive port settings, display units, decimal places and output mode.
- Confirm continuous serial output using the device manual. A print button, a keyboard wedge or a poll-only protocol needs a different procedure.
- Use an ordinary item within the device’s normal capacity. Do not adjust calibration, exceed the rated range or disturb an active till.
- Use a fictional product priced per kilogram, with taxes, promotions and discounts disabled. For an arithmetic check at 200 currency units per kg, a displayed 250 g should yield 0.250 kg and a line amount of 50.00. Recalculate for the actual displayed value and configured rounding rules.

## Test procedure

1. Launch the named application. Record the exact path through device setup, the selected mode and the first empty reading. Note whether the scale shows gross or net.
2. Put an item on the scale. Compare the physical display with the preview while the load settles. Record whether a moving weight can be accepted.
3. Once stable, compare the display, entered quantity, unit conversion and line amount. A second unchanged reading should not add another line without an intentional new action. Record the actual behavior.
4. Remove the item. Check the return to zero. If supported, tare an empty container using normal controls. Repeat with a load and compare the net value. Remove the container and restore the initial state.
5. If the setup permits a safe disconnect, interrupt the test connection after a stable reading. Observe the message, the time until the displayed quantity clears and whether the old weight can still be used. Reconnect and verify that the first new complete reading is required.
6. If a safe pause is supported, leave the port open with no new data. Record the configured timeout and observed expiry. If a pause cannot be produced, mark it untested.
7. Check manual entry while the device is unavailable, then restart the app. Confirm whether the selection persists and whether a previous weight returns unexpectedly. Cancel the test transaction.
8. Repeat the core load, stable, remove sequence at least three times, preferably with two different quantities. Record individual failures. For glitches that cannot be produced safely on a device, use a separate synthetic test instead.

## Record the outcome

| Attempt | Scale display and unit | App quantity and unit | Expected amount | Actual amount | Motion and zero behavior | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

Report the number of successes out of attempts, the exact steps to reproduce any difference, connection behavior, limitations and workarounds. Mark checks as passed, failed, partial, untested or inapplicable. Record standalone parser checks separately from end-to-end checkout runs.

Attach only evidence you have permission to share. Remove device serial numbers, store details, names, personal paths, payment or account information, secrets and unrelated terminal output. A single report describes only the specified device and setup. It does not certify accuracy or compatibility across a model family.
