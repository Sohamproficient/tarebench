function resetComparison(redraw = true) {
  const hadResults = !!lastComparison;
  lastComparison = null;
  $("appGrade").hidden = true;
  if (redraw && hadResults) { table(); selectRow(cursor); keepSelectionVisible(); }
  $("jumpExternal").hidden = $("externalResult").hidden = true;
  $("saveComparison").hidden = $("saveComparisonHint").hidden = true;
}

function showAppStep(i) {
  if (!lastComparison) return;
  const row = lastComparison.results[i];
  const display = value => JSON.stringify(value)?.slice(0,60) ?? "(missing)";
  const fields = row.differences.map(key => key+" expected "+display(row.expected[key])+
    ", received "+display(row.observed[key]));
  $("appStep").textContent = "Step "+row.step+" · "+row.ms+" ms · "+(fields.join(". ") || "Matches the reference.");
  $("nextAppDiff").hidden = lastComparison.ok ||
    (fields.length > 0 && lastComparison.total-lastComparison.passed === 1);
}
$("nextAppDiff").onclick = () => {
  if (!lastComparison || lastComparison.ok) return;
  const diffs = lastComparison.results;
  const next = diffs.findIndex((r,i)=>i>cursor && r.differences.length);
  inspectRow(next < 0 ? diffs.findIndex(r=>r.differences.length) : next,true);
};

// Share only the fields that were checked. Adapter diagnostics, raw signals,
// titles and notes are intentionally excluded, even for a passing run.
function comparisonExport(check,source) {
  const pos = cases.indexOf(active);
  return {
    format:"tarebench/comparison-1", version:VERSION, source,
    builtInCase:pos < 0 ? null : pos+1, settings:config(active.settings),
    ok:check.ok, passed:check.passed, total:check.total,
    results:check.results.map(({step,actual,expectUsable,differences},index) => {
      const {ms,state,grams,basis} = step;
      const observed = {};
      for (const key of ["state","grams","basis","usable"]) {
        if (key === "basis" && !("basis" in step)) continue;
        const value = actual[key];
        if (value !== undefined) observed[key] = value === null || ["boolean","string","number"].includes(typeof value)
          ? value : "[invalid type]";
      }
      return {step:index+1,ms,expected:{state,grams,basis,usable:expectUsable},observed,differences};
    })
  };
}

function gradeApp(observations,source) {
  const check = compare(active,observations);
  const failures = check.results.filter(r => !r.pass);
  const name = source === "sample-faulty" ? "Simulated faulty app" :
    source === "sample-corrected" ? "Simulated corrected app" : "Imported results";
  const lines = [name+" · "+check.passed+" / "+check.total+" matched."];
  if (source === "sample-faulty") lines.push("At 200 ms the app still accepts a reading after the disconnect. Try the corrected app to compare.");
  if (source === "sample-corrected") lines.push("The app blocks the disconnected reading. All five supplied snapshots match.");
  for (const row of failures.slice(0,8)) {
    const expected = {...row.step,usable:row.expectUsable};
    const show = value => JSON.stringify(value)?.slice(0,60) ?? "(missing)";
    for (const key of row.differences)
      lines.push("Step "+(check.results.indexOf(row)+1)+" · "+row.step.ms+" ms · "+key+
        " expected "+show(expected[key])+", received "+show(row.actual[key]));
  }
  if (failures.length > 8) lines.push("First eight mismatched steps shown. Save the comparison for the complete report.");
  lastComparison = comparisonExport(check,source);
  $("appGrade").hidden = false;
  $("appGrade").classList.toggle("bad",!check.ok);
  $("appGradeTitle").textContent = lines[0];
  table();
  inspectRow(check.ok ? cursor : check.results.findIndex(row=>!row.pass));
  const result = $("externalResult");
  result.textContent = lines.join("\n");
  result.classList.toggle("bad",!check.ok);
  $("jumpExternal").hidden = check.ok;
  $("saveComparison").hidden = $("saveComparisonHint").hidden = result.hidden = false;
}

function trySampleApp(corrected) {
  $("suite").hidden = true;
  activate(cases[1]);
  $("comparePanel").open = true;
  gradeApp(corrected ? safeExample : unsafeExample,corrected ? "sample-corrected" : "sample-faulty");
  inspectRow(1);
  $("externalResult").focus({preventScroll:true});
  $("externalResult").scrollIntoView({block:"center"});
}
$("buggyApp").onclick = () => trySampleApp(false);
$("fixedApp").onclick = () => trySampleApp(true);
$("jumpExternal").onclick = () => {
  const first = lastComparison?.results.findIndex(r=>r.differences.length);
  if (first >= 0) {
    inspectRow(first,true);
    $("log").children[first].scrollIntoView({block:"center"});
  }
};
$("saveComparison").onclick = () => {
  if (lastComparison) saveAs("tarebench-comparison.json",JSON.stringify(lastComparison,null,2)+"\n","application/json");
};
$("downloadInputs").onclick = () => saveAs("scale-inputs.json",JSON.stringify(inputs(active),null,2)+"\n","application/json");
$("readExternal").onclick = () => $("external").click();
$("external").onchange = async e => {
  const file = e.target.files[0], target = active;
  if (!file) return;
  const ticket = ++compareTicket;
  if (timer != null) stopReplay(true);
  e.target.value = "";
  try {
    if (file.size > 2000000) throw new Error("Maximum file size is 2 MB");
    const observations = JSON.parse(await file.text());
    if (target !== active || ticket !== compareTicket) return;
    gradeApp(observations,"import");
    $("externalResult").scrollIntoView({block:"nearest"});
  } catch (err) {
    if (target === active && ticket === compareTicket) {
      resetComparison();
      const result = $("externalResult");
      result.textContent = "Cannot compare this file. "+err.message;
      result.classList.add("bad");
      result.hidden = false;
      result.scrollIntoView({block:"nearest"});
    }
  }
};
activate(cases[0]);
