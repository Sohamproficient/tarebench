// Synthetic INR examples only. No floating-point parsing of currency.
// Limits imply the product is smaller than Number.MAX_SAFE_INTEGER.
export function ratePaise(rate) {
  if (typeof rate !== "string" || !/^(?:0|[1-9]\d{0,5})(?:\.\d{1,2})?$/.test(rate))
    throw new RangeError("Use a price from 0.01 to 999999.99 with up to two decimals.");
  const [whole, fraction=""] = rate.split(".");
  const value = Number(whole)*100 + Number(fraction.padEnd(2,"0"));
  if (!value) throw new RangeError("The test price must be positive.");
  return value;
}

export function linePaise(grams, rate) {
  if (!Number.isInteger(grams) || grams < 1 || grams > 9999)
    throw new RangeError("Enter 1 to 9,999 whole grams for a trial line.");
  return Math.floor((grams*ratePaise(rate)+500)/1000);
}

export function rupees(paise) {
  if (!Number.isSafeInteger(paise) || paise < 0) throw new RangeError("Expected whole paise");
  return Math.floor(paise/100)+"."+String(paise%100).padStart(2,"0");
}

// Fields consist only of fixed labels and validated numbers. Trial data is
// separate from the case export, which describes the wire signals alone.
export function basketCSV(trial) {
  const lines = ["evidence,item,ms,gross_g,tare_g,net_g,inr_per_kg,line_inr"];
  trial.lines.forEach((row,i) => {
    lines.push(["simulated",i+1,row.ms,row.grossGrams,row.tareGrams,row.grams,
      rupees(row.ratePaise),rupees(row.amountPaise)].join(","));
  });
  return lines.join("\r\n")+"\r\n";
}
