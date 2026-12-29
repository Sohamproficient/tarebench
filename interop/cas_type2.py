"""Synthetic CAS Type 2 responses. No serial, clocks or device access.

The two field widths represent different published references. See
docs/protocols.md for limits, source links and diagnostic conventions.
"""
from dataclasses import dataclass
import re


_FLAGS = {"moving": 0x41, "overload": 0x42, "negative": 0x44, "zero-flag": 0x50}


@dataclass(frozen=True)
class Type2:
    """Reply to one command using explicit width, unit and decimal position."""

    width: int
    unit: str
    places: int

    def __post_init__(self) -> None:
        if type(self.width) is not int or self.width not in (5, 6):
            raise ValueError("Choose a five- or six-digit field")
        if self.unit not in ("kg", "lb", "g"):
            raise ValueError("Specify kg, lb or g")
        if type(self.places) is not int or not 0 <= self.places <= 3:
            raise ValueError("Choose 0 through 3 decimal places")

    def _digits(self, weight: str) -> bytes:
        if not isinstance(weight, str) or not re.fullmatch(r"[0-9]{1,6}(?:\.[0-9]{1,3})?", weight):
            raise ValueError("Use an unsigned decimal string")
        whole, _, fraction = weight.partition(".")
        if len(fraction) > self.places:
            raise ValueError("Weight has more places than the configured field")
        integer = int(whole + fraction.ljust(self.places, "0"))
        size = 4 if self.width == 5 and self.unit == "lb" else self.width
        if integer >= 10**size:
            raise ValueError("Weight exceeds the field width")
        return str(integer).zfill(self.width).encode("ascii")

    def reply(self, request: bytes, *, weight: str | None = None,
              status: str | None = None) -> bytes:
        """A single W request returns digits or one status flag, never both."""
        if type(request) is not bytes or len(request) != 1:
            raise ValueError("Send one command byte")
        if request != b"W":
            if self.width == 6:
                return b"X"
            raise ValueError("Unknown command behavior unspecified in this profile")
        if (weight is None) == (status is None):
            raise ValueError("Pass exactly one of weight or status")
        if status is not None:
            if status not in _FLAGS:
                raise ValueError("Unknown status")
            return bytes((2, 63, _FLAGS[status], 13))
        assert weight is not None
        return b"\x02" + self._digits(weight) + b"\r"
