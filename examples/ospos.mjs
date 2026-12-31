// Run against a trusted local Open Source POS checkout. No network or database.
import {spawnSync} from "node:child_process";
import {existsSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {VirtualScale, rupees, completeEan as ean13} from "../src/index.mjs";

const weight = "02{I:5}{W:5}";
const price = "03{I:5}{P:5}";

// Generate each load independently. Keep the expected result out of PHP's input.
export function labels() {
  const rows = [1, 234, 500, 1234].map(grams => {
    const scale = new VirtualScale();
    scale.send("settle", 125);
    scale.send("tare");
    scale.send("settle", 125 + grams);
    if (scale.take("10") !== String(grams)) throw new Error("Unexpected net weight");
    const line = scale.lines[0];
    return {
      code: ean13("0212345" + String(line.grams).padStart(5, "0")),
      item: "12345", quantity: grams / 1000, price: null,
      costAtTen: rupees(line.amountPaise)
    };
  });
  rows.push({code: ean13("030012300500"), item: "00123", quantity: 1, price: 500});
  const plain = ean13("200000000001");
  rows.push({code: plain, item: plain, quantity: 1, price: null});
  return rows;
}

export function casesFor(mode) {
  if (mode === "prefixes" || mode === "unanchored") {
    const anchor = mode === "prefixes" ? "^" : "";
    const a = anchor + weight, b = anchor + "20{I:5}{W:5}";
    const rows = [
      {code:"2023456002341", item:"23456", quantity:0.234},
      {code:"2013456002342", item:"13456", quantity:0.234},
      {code:"0212345002346", item:"12345", quantity:0.234},
      {code:"4006381333931", item:"4006381333931", quantity:1}
    ];
    return [[a,b],[b,a]].flatMap(formats => rows.map(({code,item,quantity}) => ({
      input:{formats,code}, expected:{item,quantity,price:null}
    })));
  }
  if (mode === "receiving") {
    // Put weight last to isolate total calculation even on the old parser.
    const loads = labels().filter(row => row.costAtTen);
    const singles = [2, 4].flatMap(scale => loads.map(row => ({
      input: {formats: [price, weight], code: row.code, scale, pack: 1, cost: 10},
      expected: {item: row.item, quantity: row.quantity, price: null, total: Number(row.costAtTen)}
    })));
    // A second three-place operand needs all six places before pricing.
    const gram = loads.find(row => row.quantity === 0.001);
    const packs = [2, 4, 5, 6].map(scale => ({
      input: {formats: [price, weight], code: gram.code, scale, pack: 0.125, cost: 800},
      expected: {item: gram.item, quantity: 0.001, price: null, total: 0.10}
    }));
    return [...singles, ...packs];
  }
  if (mode !== "parser") throw new Error("Unknown mode");
  return [[weight, price], [price, weight]].flatMap(formats =>
    labels().map(({code, item, quantity, price}) => ({
      input: {formats, code}, expected: {item, quantity, price}
    })));
}

// Stub CodeIgniter's base model and settings lookup only. Load the actual token
// classes and parser. The optional arithmetic probe needs no session or models.
const driver = String.raw`
namespace CodeIgniter { class Model { public function __construct() {} } }
namespace {
    function config($class) {
        global $formats;
        return (object)['settings' => ['barcode_formats' => json_encode($formats)]];
    }
    $app = $argv[1] . '/app';
    foreach (['Token', 'Token_barcode_ean', 'Token_barcode_weight', 'Token_barcode_price'] as $name) {
        require "$app/Models/Tokens/$name.php";
    }
    require "$app/Libraries/Token_lib.php";
    $reader = new \App\Libraries\Token_lib();
    if ($argv[2] === 'receiving') {
        if (!extension_loaded('bcmath')) throw new \RuntimeException('Enable PHP BCMath');
        require "$app/Libraries/Receiving_lib.php";
        define('PERCENT', 0);
        $lib = (new \ReflectionClass(\App\Libraries\Receiving_lib::class))->newInstanceWithoutConstructor();
    }
    $results = [];
    foreach (json_decode(stream_get_contents(STDIN), true, 32, JSON_THROW_ON_ERROR) as $scan) {
        $formats = $scan['formats'];
        $item = $scan['code'];
        $quantity = $price = null;
        $reader->parse_barcode($quantity, $price, $item);
        $row = compact('item', 'quantity', 'price');
        if (isset($scan['scale'])) {
            bcscale($scan['scale']);
            $amount = $lib->get_item_total($quantity, $scan['cost'], 0, PERCENT, $scan['pack']);
            if (!is_numeric($amount)) throw new \RuntimeException('Missing line total');
            $row['total'] = (float) $amount;
        }
        $results[] = $row;
    }
    echo json_encode($results, JSON_THROW_ON_ERROR);
}`;

export function compareScans(cases, observed) {
  if (!Array.isArray(observed) || observed.length !== cases.length)
    throw new Error("Expected one result per scan");
  const errors = [];
  cases.forEach(({input, expected}, i) => {
    const context = input.scale
      ? "pack " + input.pack + " cost " + input.cost + " bcscale " + input.scale
      : input.formats[0] + " first";
    for (const [key, value] of Object.entries(expected)) {
      const actual = observed[i]?.[key];
      if (actual !== value) errors.push({index: i, code: input.code, context, key, value, actual});
    }
  });
  return errors;
}

function run(args) {
  if (args.length === 1 && args[0] === "--labels") {
    console.log(JSON.stringify(labels(), null, 2));
    return;
  }
  if (args.length === 0 || args.length > 2 || args[0].startsWith("-") ||
      (args.length === 2 && !["--receiving","--prefixes","--unanchored"].includes(args[1])))
    throw new Error("Usage: node examples/ospos.mjs --labels | <trusted-ospos-directory> [--receiving | --prefixes | --unanchored]");
  const root = resolve(args[0]);
  if (!existsSync(resolve(root, "app/Libraries/Token_lib.php")))
    throw new Error("Expected an OSPOS checkout with app/Libraries/Token_lib.php");
  const mode = args.length === 2 ? args[1].slice(2) : "parser";
  const cases = casesFor(mode);
  const php = spawnSync("php", ["-r", driver, "--", root, mode], {
    input: JSON.stringify(cases.map(row => row.input)), encoding: "utf8", timeout: 15000
  });
  if (php.error) throw php.error;
  if (php.status !== 0 || php.stderr.trim())
    throw new Error(php.stderr.trim() || php.stdout.trim() || "PHP did not complete");
  const errors = compareScans(cases, JSON.parse(php.stdout));
  for (const {code, context, key, value, actual} of errors)
    console.error(code, context, key, "expected", JSON.stringify(value), "got", JSON.stringify(actual));
  const failed = new Set(errors.map(e => e.index)).size;
  console.log(mode + ": " + (cases.length - failed) + "/" + cases.length + " simulated scans matched");
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { run(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 2; }
}
