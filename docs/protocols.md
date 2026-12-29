# Wire profiles and evidence

These are deliberately narrow diagnostic profiles. Each has simulated tests only. A matching frame on one machine says little about another firmware revision or a different menu setting.

## Continuous text

The reference for the field meanings is [KERN KFB/KFN-TM, version 2.4, sections 10.2–10.3](https://dok.kern-sohn.com/manuals/files/English/KFB_KFN_TM-BA_IA-e-1624.pdf#page=50). The continuous example distinguishes motion from stability, includes a gross or net flag, and terminates with CR and LF.

| Example | Interpretation |
| --- | --- |
| `ST,GS 1.250kg` | Stable gross weight of 1,250 g |
| `US,NT 0.498kg` | Moving net weight of 498 g, display only |
| `ST,NT 0.000kg` | Numeric zero |
| `500g` | Unit present, stability unknown |
| `ST,GS 500` | Invalid because no unit was sent |
| `ST,NT -12g` | Negative, numerical value withheld |

TareBench also accepts a comma before the value, optional signs, spaces or tabs, mixed case, g, kg, and lone CR or LF. `OL` and `OVERLOAD` are diagnostic extensions. These choices do not describe every vendor. The decoder rejects price lines, unitless values, decimal commas, non-ASCII data and extra numbers. A text number permits one to nine integer digits and at most six decimal digits.

## CAS Type 2

Two documents describe different field widths. TareBench requires an explicit choice.

| Profile | Reference | Simulated interpretation |
| --- | --- | --- |
| `pd2-5` | [PD-II service manual, section 3.1.1, printed p. 16](https://www.caslatinoamerica.com/portafolio/adjuntos/11/PDII_ENG_Manual%20de%20servicio.pdf#page=17) | Five ASCII digits. Pound mode requires a leading zero. |
| `pd2-6` | [CAS USA OPOS scale protocol sheet v1.4, ECR Type 2](https://www.cas-usa.com/media/software/interface-scales/OPOS%20scale%20Protocol%20sheet_v14%20-%2020160726.pdf#page=5) | Six-byte weight field. The simulator implements a digits-only subset. |

The reference request is the byte `57` in hex, the letter W. The port configuration in the OPOS sheet is 9600 baud, seven data bits, even parity and one stop bit. Fixtures describe payload bytes after parity handling. Check the actual device manual before choosing a profile. The browser never polls a scale.

A regular reply begins with `02`, contains the configured number of ASCII digits, and ends with `0D`. Neither the unit nor the decimal location travels in that field. The example `02 30 31 32 33 34 0D` in the service manual represents **12.34 lb** at two places. TareBench returns the exact string `5597.3298458` in grams. With kg and three places that same byte sequence represents 1,234 g. The decoder cannot identify a wrong setting on its own.

A status reply has the shape `02 3F ss 0D`. In the following table all bytes are hexadecimal.

| ss | Meaning | Reported grams |
| --- | --- | --- |
| 41 | Motion | null |
| 42 | Overload | null |
| 44 | Negative | null |
| 50 | Zero flag | null |

Bit 6 must be set. The decoder accepts printable seven-bit status bytes and ignores unspecified bits 3 and 5. If several known flags are set, it reports overload first, then negative, moving, zero. That order is a local display policy. The detail field preserves the active known flags. A status without a known flag is invalid. A zero flag never supplies numeric zero. Only a valid all-zero digit field does that. A standalone `58` is treated as a rejection. The Python model generates that response to an unknown command in the six-digit profile only.

Units g, kg and lb with 0–3 places are configurable for diagnostics. Some settings are synthetic. No claim is made that a particular model offers them. The test model does not emulate baud timing, handshaking, calibration, polling loops or firmware state. TareBench uses a diagnostic ceiling of 1,000 kg regardless of the scale’s actual capacity. Conversion uses integer arithmetic with 453.59237 g per pound. It never rounds to a retail increment.

## Independent Python instrument

```python
from interop.cas_type2 import Type2

model = Type2(width=5, unit="lb", places=2)
assert model.reply(b"W", weight="12.34") == bytes.fromhex("02 30 31 32 33 34 0D")
assert model.reply(b"W", status="moving") == bytes.fromhex("02 3F 41 0D")
```

The model accepts decimal strings and rejects input that would need rounding. It validates field width. The separate decoder enforces the diagnostic weight ceiling. Run this at the repository root to print a dialogue.

```sh
python3 -m interop.generate --width 6 --unit kg --places 3 0 moving 1.250 negative overload
```

The [five-digit](../interop/dialogues/five-lb.txt) and [six-digit](../interop/dialogues/six-kg.txt) dialogue files use `>` for a simulated request and `<` for its response. A line beginning with `#` identifies a synthetic reading. Use `--raw` only with a binary-safe pipe. On Windows, the Python interoperability test transfers bytes directly to Node without shell re-encoding.

## Live observations

**Scale input** listens only to compatible continuous text devices that expose a serial port. A USB plug alone does not identify the protocol. HID keyboard scales and command-only devices need a different adapter. Use a supported desktop browser with Web Serial available in a secure context such as localhost. Match the device’s settings. Leave the input view or click **Disconnect** to end a session. A live display expires after 2,000 ms of silence. A single unfinished record must also finish within that interval measured from its first byte. Browser timers and OS buffering can delay display updates. Never use this display to control an actual sale.

Directly pasted samples, mock streams and emulators remain synthetic evidence. Use [the field checklist](scale-checklist.md) for actual equipment.
