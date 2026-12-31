// EAN-13 test labels. Keep item IDs and leading zeros as strings throughout.
import {ratePaise} from "./pricing.mjs";

export function completeEan(payload) {
  if (typeof payload !== "string" || !/^\d{12}$/.test(payload))
    throw new RangeError("Enter 12 digits to calculate the check digit.");
  const sum = [...payload].reduce((n,d,i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
  return payload + (10 - sum % 10) % 10;
}

export function validateEan(code) {
  if (typeof code !== "string" || !/^\d{13}$/.test(code))
    throw new RangeError("Use 13 digits including the check digit, or enter 12 and choose Complete.");
  const check = completeEan(code.slice(0,12))[12];
  if (code[12] !== check) throw new RangeError("Invalid check digit. Expected " + check + " for these first 12 digits.");
  return code;
}

const eanParity = ["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"];
const eanLeft = ["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"];
const eanRight = eanLeft.map(bits => bits.replace(/[01]/g,b => b === "0" ? "1" : "0"));
const eanG = eanRight.map(bits => [...bits].reverse().join(""));

export function eanModules(code) {
  validateEan(code);
  const left = [...code.slice(1,7)].map((d,i) => (eanParity[code[0]][i] === "L" ? eanLeft : eanG)[d]);
  return "101" + left.join("") + "01010" + [...code.slice(7)].map(d => eanRight[d]).join("") + "101";
}

export function labelSvg(code) {
  const bits = eanModules(code);
  const bars = [...bits].map((bit,i) => {
    const height = i < 3 || (i >= 45 && i < 50) || i >= 92 ? 75 : 70;
    return bit === "1" ? "M"+(i+12)+" 5h1v"+height+"h-1z" : "";
  }).join("");
  // 12 modules of quiet space on either side. Only validated digits enter the SVG.
  return '<svg xmlns="http://www.w3.org/2000/svg" width="59.5mm" height="51mm" viewBox="0 0 119 102">' +
    '<title>Test label ' + code + '</title><rect width="119" height="102" fill="white"/>' +
    '<path d="' + bars + '" fill="black"/><g text-anchor="middle" font-family="monospace" fill="black">' +
    '<text x="59.5" y="89" font-size="8" letter-spacing="1.4">' + code + '</text>' +
    '<text x="59.5" y="98" font-size="4.6" letter-spacing=".6">TEST ONLY</text></g></svg>';
}

// Only support the fixed numeric subset described in docs/ospos.md.
// Never evaluate a format supplied by a user as a regular expression.
export function labelFormat(text) {
  const parts = typeof text === "string" && /^(\^?)(\d{1,10})\{I:([1-9])\}\{([WP]):([1-5])\}$/.exec(text);
  if (!parts) throw new RangeError("Use a numeric prefix, {I:1} to {I:9} and a W or P field of 1 to 5 digits. A leading ^ is optional.");
  const [,anchor,prefix,item,kind,size] = parts;
  if (prefix.length + Number(item) + Number(size) !== 12)
    throw new RangeError("Prefix, item and value must add up to 12 digits before the check digit.");
  return {anchored: Boolean(anchor), prefix, itemSize: Number(item), kind, size: Number(size)};
}

export function makeLabel(format,item,value) {
  const {prefix,itemSize,size} = labelFormat(format);
  function padded(field,n,name) {
    if (typeof field !== "string" || !/^\d+$/.test(field) || field.length > n)
      throw new RangeError("Enter 1 to " + n + " digits for " + name + ".");
    return field.padStart(n,"0");
  }
  return completeEan(prefix + padded(item,itemSize,"the item") + padded(value,size,"the value"));
}

export function inspectLabel(code,formats) {
  validateEan(code);
  if (!Array.isArray(formats) || !formats.length) throw new RangeError("Enter at least one format.");
  const matches = [];
  formats.forEach((format,index) => {
    const {anchored,prefix,itemSize,kind,size} = labelFormat(format);
    // A 12-digit match in 13 digits can only start at offset 0 or 1.
    const offset = code.startsWith(prefix) ? 0 : !anchored && code.startsWith(prefix,1) ? 1 : -1;
    if (offset < 0) return;
    const start = offset + prefix.length, end = start + itemSize;
    matches.push({index, prefix, offset, item:code.slice(start,end), kind, value:Number(code.slice(end,end+size))});
  });
  const aligned = matches.filter(row => row.offset === 0);
  return {matches, first: matches[0] ?? null, expected: aligned.length === 1 ? aligned[0] : null};
}

// W uses whole grams, P uses whole rupees for a single unit. Round half up once per line.
export function labelPaise(row,rate) {
  if (!row || !Number.isInteger(row.value) || row.value < 0 || row.value > 99999 || !["W","P"].includes(row.kind))
    throw new RangeError("Invalid label value.");
  return row.kind === "P" ? row.value * 100 : Math.floor((row.value * ratePaise(rate) + 500) / 1000);
}

export function compareLabel(row,rate,item,grams,amount) {
  const expected = labelPaise(row,rate);
  if (typeof item !== "string" || !/^\d{1,13}$/.test(item)) throw new RangeError("Enter a numeric item ID.");
  if (row.kind === "W" && (typeof grams !== "string" || !/^\d{1,9}$/.test(grams)))
    throw new RangeError("Enter the weight in whole grams.");
  if (typeof amount !== "string" || !/^\d{1,10}(?:\.\d{1,2})?$/.test(amount))
    throw new RangeError("Enter a line total with up to two decimal places.");
  const [whole,fraction=""] = amount.split(".");
  return {itemMatches: item === row.item, gramsMatch: row.kind === "P" || Number(grams) === row.value,
    deltaPaise: Number(whole)*100 + Number(fraction.padEnd(2,"0")) - expected};
}
