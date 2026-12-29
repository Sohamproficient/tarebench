"""Run the real CLI over a local pseudo-terminal. No serial device is opened."""
import json
import os
from pathlib import Path
import selectors
import subprocess
import unittest

from interop.cas_type2 import Type2

ROOT = Path(__file__).resolve().parents[1]


@unittest.skipUnless(os.name == "posix" and hasattr(os, "openpty"),
                     "A POSIX pseudo-terminal is required")
class VirtualPortTest(unittest.TestCase):
    def exchange(self, profile, chunks, expected):
        import tty
        master, slave = os.openpty()
        try:
            tty.setraw(slave)
            with subprocess.Popen(
                ["node", "bin/tarebench.mjs", "decode", *profile], cwd=ROOT,
                stdin=slave, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            ) as proc:
                try:
                    for chunk in chunks:
                        self.assertEqual(os.write(master, chunk), len(chunk))
                    received = b""
                    with selectors.DefaultSelector() as ready:
                        ready.register(proc.stdout, selectors.EVENT_READ)
                        while received.count(b"\n") < len(expected):
                            self.assertTrue(ready.select(5), "No decoded record within five seconds")
                            packet = os.read(proc.stdout.fileno(), 65536)
                            self.assertTrue(packet, "Decoder closed before all replies")
                            received += packet
                    records = [json.loads(line) for line in received.splitlines()]
                    actual = [(r["state"], r["grams"], r["usable"]) for r in records]
                    self.assertEqual(actual, expected)
                finally:
                    # Stop the continuous terminal listener only after reading all rows.
                    if proc.poll() is None:
                        proc.terminate()
                    proc.communicate(timeout=5)
        finally:
            os.close(slave)
            os.close(master)

    def test_read_only_text(self):
        self.exchange(["ascii"], [
            b"ST,GS 0g\r\nUS,NT 49", b"0g\r\nST,NT 0.", b"500kg\r\n",
            b"noise\x00\r\nOL\r\nST,GS 125g\r",
        ], [("zero", "0", False), ("moving", "490", False),
            ("stable", "500", True), ("invalid", None, False),
            ("overload", None, False), ("stable", "125", True)])

    def test_python_to_node_five_digit(self):
        model = Type2(5, "lb", 2)
        self.exchange(["pd2-5", "lb", "2"], [
            model.reply(b"W", status="moving"), model.reply(b"W", weight="12.34"),
            model.reply(b"W", status="negative"), model.reply(b"W", weight="0"),
        ], [("moving", None, False), ("stable", "5597.3298458", True),
            ("negative", None, False), ("zero", "0", False)])

    def test_python_to_node_six_digit(self):
        model = Type2(6, "kg", 3)
        self.exchange(["pd2-6", "kg", "3"], [
            model.reply(b"W", status="zero-flag"), model.reply(b"W", weight="1.250"),
            model.reply(b"W", status="overload"), model.reply(b"!"),
        ], [("zero", None, False), ("stable", "1250", True),
            ("overload", None, False), ("invalid", None, False)])
