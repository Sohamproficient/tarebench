"""Generate test responses or a request/reply transcript on stdout."""
import argparse
import sys

from .cas_type2 import Type2


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--width", type=int, required=True, choices=(5, 6))
    parser.add_argument("--unit", required=True, choices=("g", "kg", "lb"))
    parser.add_argument("--places", type=int, required=True, choices=range(4))
    parser.add_argument("--raw", action="store_true", help="output just the response bytes")
    parser.add_argument("readings", nargs="+",
                        help="decimal weight or moving, overload, negative, zero-flag")
    args = parser.parse_args()
    model = Type2(args.width, args.unit, args.places)
    responses = []
    for token in args.readings:
        try:
            if token in ("moving", "overload", "negative", "zero-flag"):
                responses.append(model.reply(b"W", status=token))
            else:
                responses.append(model.reply(b"W", weight=token))
        except ValueError as exc:
            parser.error(str(exc))
    if args.raw:
        sys.stdout.buffer.write(b"".join(responses))
    else:
        for label, reply in zip(args.readings, responses):
            print(f"# simulated {label} [{args.width} digits, {args.unit}, {args.places} places]")
            print("> 57")
            print("<", reply.hex(" ").upper())


if __name__ == "__main__":
    main()
