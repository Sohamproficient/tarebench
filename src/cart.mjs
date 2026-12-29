import {ScaleStream} from "./scale.mjs";
import {linePaise} from "./pricing.mjs";

// One selected row, kg input, a button that requests a settled weight.
// Keep this key separate from both the adapters and the exported signals.
const cartSteps = [
  {ms:0,    action:"weigh", frame:"ST,NT 500g\r"},
  {ms:100,  action:"disconnect"},
  {ms:150,  action:"weigh"},
  {ms:200,  action:"type", grams:750},
  {ms:1100, action:"reconnect"},
  {ms:1140, action:"frame", frame:"US,NT 340g\r"},
  {ms:1210, action:"frame", frame:"ST,NT 330g\r"},
  {ms:1250, action:"weigh"},
  {ms:1400, action:"disconnect"},
  {ms:1450, action:"weigh"},
  {ms:1500, action:"retired", frame:"ST,NT 999g\r"},
  {ms:2400, action:"reconnect"},
  {ms:2500, action:"frame", frame:"ST,NT 620g\r"}
];
// Whole grams, cumulative scale writes, line amount in paise at ₹200/kg.
// At 1210 ms the old request must yield to the edit. At 1250 ms a new request wins.
const cartAnswers = [
  [500,1,10000], [500,1,10000], [500,1,10000], [750,1,15000],
  [750,1,15000], [750,1,15000], [750,1,15000], [330,2,6600],
  [330,2,6600], [330,2,6600], [330,2,6600], [330,2,6600], [620,3,12400]
];

export function cartInputs() {
  return {format:"tarebench/cart/1", rateInrPerKg:"200.00", steps:cartSteps.map(step=>({...step}))};
}

// Infer amount coverage only from a complete column. Never fill in amounts
// from a reported weight or include arbitrary adapter data in the report.
export function compareCart(observations,{requireAmounts=false}={}) {
  if (!Array.isArray(observations) || observations.length !== cartSteps.length)
    throw new TypeError("Expected "+cartSteps.length+" cart observations.");
  const amounts = requireAmounts || observations.some(row=>row && Object.hasOwn(row,"amountPaise"));
  const fields = amounts ? ["grams","writes","amountPaise"] : ["grams","writes"];
  const results = cartSteps.map(({ms,action},i)=>{
    const row = observations[i];
    if (!row || Array.isArray(row) || !Object.hasOwn(row,"ms") || row.ms !== ms)
      throw new TypeError("Expected cart step "+(i+1)+" at "+ms+" ms.");
    const differences = [];
    const step = {ms,action};
    const actual = {ms};
    fields.forEach((field,j)=>{
      if (!Object.hasOwn(row,field) || !Number.isSafeInteger(row[field]) || row[field]<0)
        throw new TypeError("Expected a non-negative whole number for "+field+" at step "+(i+1)+".");
      step[field] = cartAnswers[i][j];
      actual[field] = row[field];
      if (actual[field] !== step[field]) differences.push(field);
    });
    return {step,actual,differences,pass:differences.length===0};
  });
  const passed = results.filter(row=>row.pass).length;
  return {title:"Cart after reconnect", amounts, ok:passed===results.length, passed, total:results.length, results};
}

// A small demonstration till. Its output goes through the same comparison
// as an independent app. The broken example forgets to cancel a pending read.
export function sampleCart({keepEdit=true}={}) {
  const {steps,rateInrPerKg} = cartInputs();
  const reader = new ScaleStream({profile:"ascii"});
  let pending = false, grams = 0, writes = 0;
  return steps.map(({ms,action,frame,grams:typed})=>{
    if (action==="disconnect") reader.disconnect(ms);
    if (action==="reconnect") reader.connect(ms);
    if (action==="type") {
      grams = typed;
      if (keepEdit) pending = false;
    }
    if (action==="weigh") pending = true;
    if (frame && action!=="retired") reader.feed(new TextEncoder().encode(frame),ms);
    if (pending && reader.current.usable) {
      grams = Number(reader.current.grams);
      writes++;
      pending = false;
    }
    return {ms,grams,writes,amountPaise:linePaise(grams,rateInrPerKg)};
  });
}
