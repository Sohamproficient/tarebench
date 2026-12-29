"""Verify synthetic responses against fixed protocol vectors and a separate decoder."""
import json
from pathlib import Path
import subprocess
import sys
import unittest

from interop.cas_type2 import Type2

ROOT = Path(__file__).resolve().parents[1]


def command(args, data=None):
    return subprocess.run(args, cwd=ROOT, input=data, capture_output=True,
                          check=True, timeout=15).stdout


class Type2Test(unittest.TestCase):
    def test_manual_example(self):
        model = Type2(5, "lb", 2)
        self.assertEqual(model.reply(b"W", weight="12.34"), bytes.fromhex("02 30 31 32 33 34 0D"))
        self.assertEqual(model.reply(b"W", weight="0"), b"\x0200000\r")
        with self.assertRaises(ValueError):
            model.reply(b"W", weight="100.00")

    def test_fixed_width(self):
        self.assertEqual(Type2(5, "kg", 3).reply(b"W", weight="1.25"), b"\x0201250\r")
        self.assertEqual(Type2(6, "kg", 3).reply(b"W", weight="1.250"), b"\x02001250\r")
        self.assertEqual(Type2(6, "g", 0).reply(b"W", weight="999999"), b"\x02999999\r")

    def test_status_and_command(self):
        for width in (5, 6):
            m = Type2(width, "kg", 3)
            for status, expected in [("moving", b"A"), ("overload", b"B"),
                                     ("negative", b"D"), ("zero-flag", b"P")]:
                self.assertEqual(m.reply(b"W", status=status), b"\x02?" + expected + b"\r")
        self.assertEqual(Type2(6, "kg", 3).reply(b"!"), b"X")
        with self.assertRaises(ValueError):
            Type2(5, "kg", 3).reply(b"!")

    def test_invalid_settings_and_commands(self):
        for args in [(4, "kg", 3), (6, "g", -1), (6, "kg", True),
                     (5.0, "g", 2), (5, "oz", 2), (6, "kg", 4)]:
            with self.assertRaises(ValueError):
                Type2(*args)
        m = Type2(5, "kg", 3)
        for request in (b"", b"WW", b"W\r", "W", 87):
            with self.assertRaises(ValueError):
                m.reply(request, weight="1")
        for options in [dict(weight="1", status="negative"), {}, dict(status="unknown")]:
            with self.assertRaises(ValueError):
                m.reply(b"W", **options)

    def test_no_floats_rounding_or_ambiguous_inputs(self):
        m = Type2(5, "kg", 2)
        for x in ["", 0.1, "1,50", " 0", "١", "1.000", "-2", "NaN", "1e2", "1000", "2."]:
            with self.assertRaises(ValueError):
                m.reply(b"W", weight=x)

    def test_checked_in_dialogues(self):
        for width, unit, places, values, filename in [
            ("5", "lb", "2", ["12.34", "moving", "overload", "negative", "zero-flag", "0"], "five-lb"),
            ("6", "kg", "3", ["0", "moving", "1.250", "negative", "overload"], "six-kg")
        ]:
            data = command([sys.executable, "-m", "interop.generate", "--width", width,
                            "--unit", unit, "--places", places, *values])
            reference = (ROOT / "interop" / "dialogues" / (filename+".txt")).read_text(encoding="utf8")
            self.assertEqual(data.decode().replace("\r\n", "\n"), reference)

    def test_generator_to_node_decoder(self):
        for width in ("5", "6"):
            data = command([sys.executable, "-m", "interop.generate", "--width", width,
                            "--unit", "kg", "--places", "3", "--raw",
                            "0", "moving", "1.250", "overload", "negative", "zero-flag", "0.001"])
            out = command(["node", "bin/tarebench.mjs", "decode", "pd2-"+width, "kg", "3"], data)
            rows = [json.loads(line) for line in out.splitlines()]
            self.assertEqual([(r["state"], r["grams"], r["usable"]) for r in rows], [
                ("zero", "0", False), ("moving", None, False), ("stable", "1250", True),
                ("overload", None, False), ("negative", None, False), ("zero", None, False),
                ("stable", "1", True)
            ])


if __name__ == "__main__":
    unittest.main()
