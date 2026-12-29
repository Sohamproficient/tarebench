import {hex} from "./replay.mjs";

// Each expectation below is explicit. Nothing is labelled by running the decoder.
const wire = (ms, input, state, grams = null, basis = null) =>
  ({ms, hex:hex(new TextEncoder().encode(input)), state, grams, basis});
const event = (ms, event, state, grams = null, basis = null) => ({ms, event, state, grams, basis});
const text = {profile:"ascii",timeoutMs:2000};
const five = {profile:"pd2-5",unit:"kg",places:3,timeoutMs:2000};
const six = {profile:"pd2-6",unit:"kg",places:3,timeoutMs:2000};
const make = (title, note, settings, steps) => ({format:"tarebench/1",title,note,settings:{...settings},steps});

export const cases = [
  make("From motion to stable", "A bag settles at 1,250 g. Replay the signals to see when the checkout can use the weight.", text, [
    wire(0,"ST,GS 0.000kg\r\n","zero","0","gross"),
    wire(250,"US,GS 0.124kg\r\n","moving","124","gross"),
    wire(500,"US,GS 0.582kg\r\n","moving","582","gross"),
    wire(750,"US,GS 1.318kg\r\n","moving","1318","gross"),
    wire(1000,"US,GS 1.164kg\r\n","moving","1164","gross"),
    wire(1250,"US,GS 1.273kg\r\n","moving","1273","gross"),
    wire(1500,"US,GS 1.247kg\r\n","moving","1247","gross"),
    wire(1750,"ST,GS 1.250kg\r\n","stable","1250","gross"),
    wire(2000,"ST,GS 1.250kg\r\n","stable","1250","gross")
  ]),
  make("Cable unplugged", "Disconnecting must clear the last weight immediately. Reconnecting starts empty until a new complete frame arrives.", text, [
    wire(0,"ST,NT 500g\r","stable","500","net"),
    event(200,"disconnect","offline"), event(600,"connect","waiting"),
    wire(800,"US,NT 340g\r","moving","340","net"),
    wire(1000,"ST,NT 330g\r","stable","330","net")
  ]),
  make("Silent scale", "A port can stay open even after data stops. Blank lines must not keep a weight alive. This case expires at exactly two seconds.", text, [
    wire(0,"ST,GS 750g\r","stable","750","gross"),
    wire(1000,"\r\n","stable","750","gross"),
    event(1999,"tick","stable","750","gross"),event(2000,"tick","stale"),
    wire(2250,"ST,GS 0g\r","zero","0","gross")
  ]),
  make("Split transmission", "One reading may arrive in several pieces. Even when the digits look complete, wait for the delimiter.", text, [
    wire(0,"ST,GS, 25g\r","stable","25","gross"),
    wire(120,"ST,N","partial"),wire(250,"T,+001.","partial"),wire(400,"075 kg","partial"),
    wire(500,"\r","stable","1075","net"),wire(600,"\n","stable","1075","net")
  ]),
  make("Unit mix-up", "The same numeric value in kg and g means different weights. A unitless number is blocked. Text without a stability flag is display only.",text,[
    wire(0,"ST,GS 1.25kg\n","stable","1250","gross"),
    wire(300,"ST,GS 1.25g\n","stable","1.25","gross"),
    wire(600,"ST,GS 1.25\n","invalid"),wire(900,"1.25kg\n","unverified","1250")
  ]),
  make("Corrupt inputs", "Extra numbers, binary noise and overload messages must clear a good reading. The next clean line restores normal operation.",text,[
    wire(0,"ST,NT 123g\r","stable","123","net"),wire(200,"price 5 300g\r","invalid"),
    wire(400,"ST,GS 3\u000000g\r","invalid"),wire(650,"OL\r","overload"),
    wire(850,"ST,NT -20g\r","negative"),wire(1000,"ST,NT 250g\r","stable","250","net")
  ]),
  make("Late fragment", "A partial line that outlives the timeout cannot be joined to a later fragment, even if it forms a plausible number.",text,[
    wire(0,"ST,NT 1","partial"),event(2000,"tick","stale"),
    wire(2100,"250g\r","invalid"),wire(2300,"ST,NT 250g\r","stable","250","net")
  ]),
  make("Several lines at once", "The last complete record wins. Motion in the same packet cancels the earlier stable reading.",text,[
    wire(0,"ST,GS 250g\nUS,GS 248g\n","moving","248","gross"),
    wire(250,"US,GS 253g\r\nST,NT 250.125g\r\n","stable","250.125","net"),
    wire(500,"ST,GS 0.000kg\r","zero","0","gross")
  ]),
  make("CAS · five digits", "Simulated Type 2 responses with a five-digit payload. The test defines kilograms and three decimal places explicitly.",five,[
    wire(0,"\x02?A\r","moving"),wire(250,"\x0201","partial"),
    wire(500,"250\r","stable","1250"),wire(750,"\x02001250\r","invalid"),
    wire(900,"\x0200000\r","zero","0")
  ]),
  make("CAS · six digits", "This profile expects six decimal digits. A five-digit response is deliberately rejected. Confirm the width for each device.",six,[
    wire(0,"\x0201250\r","invalid"),wire(400,"\x02001250\r","stable","1250"),
    wire(700,"\x02000.50\r","invalid"),wire(1000,"\x02000500\r","stable","500")
  ]),
  make("CAS · warning flags", "Status replies can indicate movement, overload, negative weight or zero. They never supply a numeric measurement.",five,[
    wire(0,"\x02?A\r","moving"),wire(200,"\x02?B\r","overload"),wire(400,"\x02?D\r","negative"),
    wire(600,"\x02?P\r","zero"),wire(800,"\x02?@\r","invalid"),wire(1000,"X","invalid")
  ]),
  make("CAS · pound conversion", "The PD-II manual gives a 12.34 lb response. Here the configured unit is lb with two places. The conversion is exact.",{...five,unit:"lb",places:2},[
    wire(0,"\x0201234\r","stable","5597.3298458"),
    wire(300,"\x0200100\r","stable","453.59237"),event(2300,"tick","stale")
  ]),
  make("CAS · mixed warnings", "A response can signal several conditions. Overload takes precedence over motion. A zero flag alone supplies no weight.",six,[
    wire(0,"\x02000450\r","stable","450"),wire(250,"\x02?C\r","overload"),
    wire(500,"\x02?Q\r","moving"),wire(750,"\x02?P\r","zero"),
    wire(1000,"\x02000000\r","zero","0")
  ]),
  make("CAS · delayed response", "A late suffix must never restore a weight after a timeout. A complete new message can recover.",five,[
    wire(0,"\x0201","partial"),event(2000,"tick","stale"),
    wire(2250,"250\r","invalid"),wire(2500,"\x0201250\r","stable","1250")
  ]),
  make("Container tare", "A container weighs 125 g. After tare, a zero net weight is ineligible. Removing the container gives a negative reading until the tare is cleared.",text,[
    wire(0,"ST,GS 0.125kg\r\n","stable","125","gross"),wire(250,"ST,NT 0.000kg\r\n","zero","0","net"),
    wire(500,"US,NT 0.519kg\r\n","moving","519","net"),wire(750,"ST,NT 0.500kg\r\n","stable","500","net"),
    wire(1000,"ST,NT -0.125kg\r\n","negative"),wire(1250,"ST,GS 0kg\r\n","zero","0","gross")
  ]),
  make("Long line recovery", "A 129-byte record exceeds the input limit even when it ends with a valid-looking weight. Discard through the terminator and resume.",text,[
    wire(0,"ST,GS 250g\r","stable","250","gross"),wire(200," ".repeat(119)+"ST,GS 500g","invalid"),
    wire(300,"\r\n","invalid"),wire(400,"ST,GS 275g\r","stable","275","gross"),
    wire(500,"ST,GS 300g\rUS","partial")
  ]),
  make("Slow text fragments", "A few digits arrive just before the deadline. Trickle input must never extend the life of a single reading. Reject the late suffix.",text,[
    wire(0,"ST,GS 1","partial"),wire(1999,"2","partial"),event(2000,"tick","stale"),
    wire(3998,"50g\r","invalid"),wire(4250,"ST,GS 250g\r","stable","250","gross")
  ]),
  make("Tray heavier than load", "A 125 g tray is tared. A lower reading locks the basket until zero returns. A 625 g gross load then yields 500 g of contents.",text,[
    wire(0,"ST,GS 0.125kg\r\n","stable","125","gross"),wire(250,"ST,NT 0.000kg\r\n","zero","0","net"),
    wire(500,"ST,NT -0.025kg\r\n","negative"),wire(750,"ST,NT 0.000kg\r\n","zero","0","net"),
    wire(1000,"ST,NT 0.500kg\r\n","stable","500","net")
  ]),
  make("CAS · slow reply", "A five-digit reply spans two short gaps. No individual gap reaches the timeout, yet the whole reply is too old.",five,[
    wire(0,"\x0201","partial"),wire(1250,"2","partial"),wire(2500,"50\r","invalid"),
    wire(2750,"\x02?A\r","moving"),wire(3000,"\x0200250\r","stable","250")
  ]),
  make("CAS · interrupted frame", "A disconnect in the middle of a six-digit message clears the prefix. The suffix alone cannot restore a reading.",six,[
    wire(0,"\x02001","partial"),event(100,"disconnect","offline"),event(300,"connect","waiting"),
    wire(500,"250\r","invalid"),wire(750,"\x02000250\r","stable","250")
  ])
];
