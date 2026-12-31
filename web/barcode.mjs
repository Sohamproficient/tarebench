// Simulated first-match reader and an independent, manually entered receipt.
(() => {
  const formats = [$("bcA"),$("bcB")];
  const code = $("bcCode"), rate = $("bcRate"), picker = $("bcSample");
  const observed = [$("bcObservedItem"),$("bcObservedGrams"),$("bcObservedTotal")];
  const weight = "02{I:5}{W:5}", price = "03{I:5}{P:5}", other = "20{I:5}{W:5}";
  const samples = {
    clash:["2023456002341",weight,other,"23456","234",1],
    weight:["0212345002346",weight,price,"12345","234",0],
    price:["0300123005006",weight,price,"00123","500",1],
    plain:["4006381333931",weight,price,"12345","234",0]
  };
  let expected = null, preview = "";
  const value = field => field.value.trim();
  const money = n => "₹"+rupees(n);
  const set = (id,text) => { $(id).textContent = text; };
  const valid = (field,ok) => field.setAttribute("aria-invalid",String(!ok));
  function notice(title,detail,warning=true) {
    $("bcNotice").classList.toggle("caution",warning);
    set("bcTitle",title);
    set("bcDelta","");
    set("bcJump",title+" ↓");
    set("bcDetail",detail);
  }
  function receipt() {
    const output = $("bcVerdict");
    output.textContent = "";
    output.classList.remove("caution");
    if (!expected) return;
    const [item,grams,total] = observed.map(value);
    if (!item || !total || (expected.kind === "W" && !grams)) return;
    try {
      const {itemMatches,gramsMatch,deltaPaise} = compareLabel(expected,value(rate),item,grams,total);
      const differences = [];
      if (!itemMatches) differences.push("Different item ID");
      if (!gramsMatch) differences.push("Different weight");
      if (deltaPaise) differences.push(money(Math.abs(deltaPaise)) + (deltaPaise > 0 ? " over" : " under"));
      output.classList.toggle("caution",differences.length>0);
      output.textContent = differences.join(" · ") || "Receipt matches the label at the start.";
    } catch (error) {
      output.classList.add("caution");
      output.textContent = error.message;
    }
  }
  function builder() {
    set("bcBuildError","");
    const text = value(formats[Number($("bcFrom").value)]);
    set("bcValueName",text.includes("{P:") ? "Rupees" : "Grams");
  }
  function showColumn(id,row) {
    const write = (key,text) => set("bc"+id+key,text);
    write("Rule",row ? (row.index+1)+" · "+row.prefix : "—");
    write("Item",row?.item ?? "—");
    write("Qty",!row ? "—" : row.kind === "P" ? "1 unit" : row.value+" g");
    try {
      write("Total",row ? money(labelPaise(row,value(rate))) : "—");
    } catch {
      write("Total","—");
    }
  }
  function refresh() {
    expected = null;
    for (const field of observed) field.value = "";
    receipt();
    builder();
    const rules = formats.map(value);
    const activeRules = rules.filter(Boolean);
    const locked = activeRules.filter(rule => rule.startsWith("^")).length;
    $("bcAnchor").indeterminate = locked > 0 && locked !== activeRules.length;
    $("bcAnchor").checked = locked > 0 && locked === activeRules.length;
    $("bcAnchor").disabled = !activeRules.length;
    for (const field of [...formats,code,rate]) valid(field,true);
    $("bcReceipt").hidden = $("bcNumbers").hidden = true;
    set("bcHint","A valid label and one unambiguous rule at the start are needed to compare a receipt.");
    const digits = value(code);
    const canComplete = /^\d{12}$/.test(digits);
    $("bcComplete").disabled = !canComplete;
    if (!preview || digits !== preview) {
      const panel = $("bcPreview");
      panel.replaceChildren();
      preview = "";
      $("bcBlank").hidden = false;
      $("bcPrint").disabled = $("bcDownload").disabled = true;
      try {
        const svg = labelSvg(digits);
        const image = el("img");
        image.alt = "Test barcode "+digits;
        image.src = "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
        panel.append(image);
        preview = digits;
        $("bcBlank").hidden = true;
        $("bcPrint").disabled = $("bcDownload").disabled = false;
      } catch { /* Report the validation error below, with no stale image. */ }
    }
    try { validateEan(digits); }
    catch (error) {
      valid(code,canComplete);
      set("bcCheck",canComplete ? "Choose Complete to append "+completeEan(digits)[12]+"." : error.message);
      notice("Waiting for a complete label","The comparison pauses while you edit the code.");
      return;
    }
    set("bcCheck","Check digit "+digits[12]+" is valid. Enter 12 digits to calculate one.");
    if (!activeRules.length) {
      valid(formats[0],false);
      notice("Enter a rule","For example, 02{I:5}{W:5} reads a five-digit item and five digits of weight.");
      return;
    }
    for (const [i,rule] of rules.entries()) {
      if (!rule) continue;
      try { labelFormat(rule); }
      catch (error) {
        valid(formats[i],false);
        notice("Check rule "+(i+1),error.message);
        return;
      }
    }
    const scan = inspectLabel(digits,activeRules);
    for (const row of scan.matches) if (!rules[0]) row.index++;
    const {first,matches} = scan;
    if (!first) {
      notice("No format matched","A first-match reader keeps the full item "+digits+" and uses one unit. No weight or price was extracted.",false);
      return;
    }
    const shifted = matches.find(m => m.offset);
    if (shifted) {
      const why = "Rule "+(shifted.index+1)+" finds "+shifted.prefix+" at digit 2 and includes the check digit. ";
      notice(!scan.expected ? "Only a shifted match" : first.offset ? "The first rule reads the wrong digits" : "Order matters",
        why + (matches.length>1 ? "Swap the rules to see the difference. " : "")+"Choose “Match only at the start” to exclude it.");
    } else if (!scan.expected) {
      notice("Two rules match the start","Both rules match the prefix. Remove one or make the prefixes distinct before comparing a receipt.");
    } else if (first.value === 0) {
      notice("Zero value on this label","Check the label data and your till’s handling of a zero weight or price.");
    } else {
      notice("One rule matches the start","Rule "+(first.index+1)+" reads the 12 data digits and leaves the check digit out.",false);
    }
    $("bcNumbers").hidden = false;
    showColumn("Expected",scan.expected);
    showColumn("First",first);
    const usesRate = first.kind === "W" || scan.expected?.kind === "W";
    rate.disabled = !usesRate;
    set("bcPricing",usesRate ? "Both readings use the same test rate for weight. Prices (P) are already in whole rupees." :
      "The label sets the price in whole rupees for one unit.");
    if (usesRate) {
      try { ratePaise(value(rate)); }
      catch (error) {
        valid(rate,false);
        set("bcPricing",error.message);
        set("bcHint","Enter a valid test rate to compare the receipt.");
        return;
      }
    }
    if (first.offset && scan.expected) {
      const difference = labelPaise(first,value(rate)) - labelPaise(scan.expected,value(rate));
      if (difference) {
        const text = money(Math.abs(difference)) + (difference > 0 ? " more" : " less") + " in this simulation";
        set("bcDelta",text);
        set("bcJump",text+" ↓");
      }
    }
    expected = scan.expected;
    if (!expected) return;
    $("bcGramField").hidden = expected.kind === "P";
    $("bcReceipt").hidden = false;
    set("bcHint","Enter the "+(expected.kind === "P" ? "single-unit " : "")+"receipt values to compare them with the rule at the start. Keep leading zeros.");
  }
  function sample(key) {
    const [digits,a,b,item,n,from] = samples[key];
    picker.value = key;
    code.value = digits;
    formats[0].value = a;
    formats[1].value = b;
    rate.value = "200";
    $("bcFrom").value = String(from);
    $("bcItem").value = item;
    $("bcValue").value = n;
    $("bcMake").open = false;
    refresh();
  }
  function custom() { picker.value = "custom"; refresh(); }
  $("bcReset").onclick = () => sample("clash");
  picker.onchange = () => sample(picker.value);
  for (const field of [code,...formats,rate]) field.oninput = custom;
  for (const field of observed) field.oninput = receipt;
  $("bcFrom").onchange = builder;
  $("bcBuild").onclick = () => {
    try {
      code.value = makeLabel(value(formats[Number($("bcFrom").value)]),value($("bcItem")),value($("bcValue")));
      custom();
      set("bcBuildError","");
      notify("Generated "+code.value);
    } catch (error) { set("bcBuildError",error.message); }
  };
  $("bcSwap").onclick = () => {
    [formats[0].value,formats[1].value] = [formats[1].value,formats[0].value];
    $("bcFrom").value = $("bcFrom").value === "0" ? "1" : "0";
    custom();
  };
  $("bcAnchor").onchange = () => {
    for (const field of formats) {
      const rule = value(field).replace(/^\^/,"");
      field.value = rule && $("bcAnchor").checked ? "^"+rule : rule;
    }
    custom();
  };
  $("bcComplete").onclick = () => { code.value = completeEan(value(code)); custom(); };
  $("bcPrint").onclick = () => { if (preview) window.print(); };
  $("bcDownload").onclick = () => { if (preview) saveAs("test-"+preview+".svg",labelSvg(preview),"image/svg+xml"); };
  $("bcJump").onclick = () => {
    $("bcMatrix").focus({preventScroll:true});
    $("bcMatrix").scrollIntoView({block:"start"});
  };
  const barcodeTab = buttons.find(tab => tab.dataset.page === "barcode");
  $("bcDemo").onclick = () => {
    barcodeTab.click();
    barcodeTab.focus({preventScroll:true});
    window.scrollTo(0,0);
  };
  sample("clash");
  const openHash = () => {
    if (location.hash === "#barcode") barcodeTab.click();
  };
  openHash();
  window.addEventListener("hashchange",openHash);
})();
