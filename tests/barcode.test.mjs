import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {completeEan,validateEan,eanModules,labelSvg,labelFormat,makeLabel,inspectLabel,labelPaise,compareLabel} from "../src/index.mjs";
import {casesFor,compareScans} from "../examples/ospos.mjs";

const rules = ["02{I:5}{W:5}", "20{I:5}{W:5}"];
const code = "2023456002341";
const {first,expected} = inspectLabel(code,rules);

test("a complete EAN uses a 95-module symbol with guard bars and a check digit",()=>{
  assert.equal(completeEan("400638133393"),"4006381333931");
  assert.equal(eanModules("4006381333931"),
    "10100011010100111010111101111010001001011001101010100001010000101000010111010010000101100110101");
  for (const digit of "0123456789") {
    const label = completeEan(digit+"02345600234");
    assert.match(eanModules(label),/^101[01]{42}01010[01]{42}101$/);
    assert.equal(validateEan(label),label);
    assert.ok(labelSvg(label).includes("TEST ONLY"));
    for (let i=0;i<13;i++) {
      const changed = label.slice(0,i) + ((Number(label[i])+1)%10) + label.slice(i+1);
      assert.throws(()=>labelSvg(changed),/check digit/);
    }
  }
  for (const bad of [null,code+"1",code.slice(0,12),code+"\n","<g onload=x/>",Number(code)])
    assert.throws(()=>labelSvg(bad),RangeError);
});

test("label generator pads fields without truncating and respects each format width",()=>{
  assert.equal(makeLabel("^03{I:5}{P:5}","123","500"),"0300123005006");
  assert.equal(makeLabel(rules[1],"23456","234"),code);
  assert.equal(makeLabel("001{I:7}{W:2}","9","4"),completeEan("001000000904"));
  assert.throws(()=>makeLabel(rules[1],"000001","1"));
  assert.throws(()=>makeLabel(rules[1],"123","-45"));
  assert.throws(()=>makeLabel(rules[1],"123","134000"));
  for (const bad of ["","02{I:5}{W:4}","02{I:5}{W:6}","02{W:5}{I:5}","(?:2){I:5}{P:5}","0.{I:5}{P:5}","^02{I:5}{P:5}$"])
    assert.throws(()=>labelFormat(bad));
});

test("first match may include the EAN check digit, anchoring removes order dependence",()=>{
  assert.deepEqual([first.item,first.value,first.offset],["34560",2341,1]);
  assert.deepEqual([expected.item,expected.value,expected.offset],["23456",234,0]);
  for (const order of [rules,[...rules].reverse()]) {
    const scan = inspectLabel(code,order.map(r=>"^"+r));
    assert.equal(scan.matches.length,1);
    assert.equal(scan.first.item,"23456");
    assert.equal(scan.first.value,234);
    assert.equal(scan.expected,scan.first);
  }
  assert.equal(inspectLabel(code,[rules[0]]).expected,null);
  assert.equal(inspectLabel(code,[rules[1],rules[1]]).expected,null);
  assert.equal(inspectLabel("4006381333931",rules).first,null);
  assert.throws(()=>inspectLabel(code,[]));
});

test("receipt comparison tracks IDs, grams, price labels, rounding and signed totals separately",()=>{
  assert.equal(labelPaise(first,"200"),46820);
  assert.equal(labelPaise(expected,"200"),4680);
  assert.equal(labelPaise({...expected,value:1},"5"),1);
  assert.equal(labelPaise({...expected,value:99999},"999999.99"),9999899900);
  assert.deepEqual(compareLabel(expected,"200","34560","2341","468.20"),{itemMatches:false,gramsMatch:false,deltaPaise:42140});
  assert.equal(compareLabel(expected,"200","23456","234","46.79").deltaPaise,-1);
  assert.equal(compareLabel(expected,"200","23456","234","46.8").deltaPaise,0);
  const row = inspectLabel("0300123005006",["03{I:5}{P:5}"]).first;
  assert.deepEqual(compareLabel(row,"","00123","","500"),{itemMatches:true,gramsMatch:true,deltaPaise:0});
  assert.equal(compareLabel(row,"","123","","500").itemMatches,false);
  for (const bad of ["-1","1.000","1e2","", "NaN"]) assert.throws(()=>compareLabel(expected,"200","23456","234",bad));
  assert.throws(()=>compareLabel(expected,"200","23456","0.234","46.8"));
  assert.throws(()=>labelPaise(expected,"0"));
});

test("the independent PHP fixtures and numeric browser model agree on both rule orders",()=>{
  for (const mode of ["prefixes","unanchored"]) {
    const rows = casesFor(mode);
    assert.equal(rows.length,8);
    const output = rows.map(({input})=>{
      const {first} = inspectLabel(input.code,input.formats);
      return {item:first?.item ?? input.code,quantity:first ? first.value / 1000 : 1,price:null};
    });
    assert.deepEqual(compareScans(rows,output).map(e=>[e.index,e.key,e.actual]),
      mode === "prefixes" ? [] : [[0,"item","34560"],[0,"quantity",2.341]]);
  }
});

test("the Node distribution includes the adapter and the label sheet linked by its guide",()=>{
  const pkg = JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
  for (const file of ["docs/*.md","examples/*.mjs","src/*.mjs","docs/ospos-labels.svg"]) assert.ok(pkg.files.includes(file),file);
});
