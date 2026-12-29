// The slider steps through received signals. Event time remains unchanged.
let paused = false;
function buttonState(mode) {
  const label = {pause:"Pause",resume:"Resume",replay:"Replay"}[mode];
  $("playIcon").setAttribute("href",mode === "pause" ? "#i-pause" : "#i-play");
  $("play").querySelector("span").textContent = label;
  $("play").disabled = !!report && report.total === 1;
  $("speed").disabled = $("play").disabled;
  $("play").title = $("play").disabled ? "This case contains just one signal" : label;
}
function stopReplay(keepPosition = false) {
  clearTimeout(timer);
  timer = null;
  paused = keepPosition && cursor < report.total-1;
  buttonState(paused ? "resume" : "replay");
}
function keepSelectionVisible() {
  const scroller = $("log").closest(".tablewrap"), row = $("log").children[cursor];
  if (!row || !scroller.clientHeight) return;
  const head = scroller.querySelector("thead").offsetHeight;
  const top = row.getBoundingClientRect().top-scroller.getBoundingClientRect().top;
  if (top < head) scroller.scrollTop += top-head;
  else if (top+row.offsetHeight > scroller.clientHeight) scroller.scrollTop += top+row.offsetHeight-scroller.clientHeight;
}
function inspectRow(index, focus = false, resume = false) {
  selectRow(Math.max(0,Math.min(index,report.total-1)));
  stopReplay(resume);
  keepSelectionVisible();
  if (focus) $("log").children[cursor].focus({preventScroll:true});
}
$("prevStep").onclick = () => inspectRow(cursor-1,false,true);
$("nextStep").onclick = () => inspectRow(cursor+1,false,true);
$("timeline").oninput = () => inspectRow(Number($("timeline").value)-1,false,true);
function scheduleReplay() {
  if (cursor >= report.total-1) { stopReplay(); return; }
  const gap = active.steps[cursor+1].ms-active.steps[cursor].ms;
  const duration = Math.max(24,Math.min(1500,Math.max(60,gap))/(Number($("speed").value)||1));
  timer = setTimeout(() => {
    selectRow(cursor+1);
    keepSelectionVisible();
    scheduleReplay();
  },duration);
}
$("play").onclick = () => {
  if (timer != null) { stopReplay(true); return; }
  if (!paused || cursor === report.total-1) selectRow(0);
  paused=false;
  buttonState("pause");
  keepSelectionVisible();
  scheduleReplay();
};
$("speed").onchange = () => {
  if (timer == null) return;
  clearTimeout(timer);
  scheduleReplay();
};
document.addEventListener("visibilitychange",()=>{
  if (document.hidden && timer != null) stopReplay(true);
});

function displayLibrary(open) {
  $("browse").setAttribute("aria-expanded",String(open));
  $("caseBrowser").classList.toggle("expanded",open);
  $("browse").querySelector("span").textContent = open ? "Close list" : "Browse "+cases.length+" cases";
}
function filterLibrary() {
  const query = $("filterCases").value.trim().toLowerCase();
  let total = 0;
  cases.forEach((entry,i) => {
    const num = String(i+1).padStart(2,"0");
    const tokens = [num, entry.title, entry.note, entry.settings.profile, PROFILES[entry.settings.profile],
      ...entry.steps.map(step=>step.state)].join(" ").toLowerCase();
    const match = /^\d+$/.test(query) ? Number(query)===i+1 : query.split(/\s+/).every(s=>tokens.includes(s));
    items[i].hidden = !match;
    if (match) total++;
  });
  $("count").textContent = query ? total+" / "+cases.length : String(total);
  $("noCases").hidden = total>0;
  $("library").scrollTop = 0;
}
function clearFilter() { $("filterCases").value=""; filterLibrary(); }
$("filterCases").oninput = filterLibrary;
$("clearFilter").onclick = () => { clearFilter(); $("filterCases").focus(); };
$("browse").onclick = () => {
  const open = $("browse").getAttribute("aria-expanded") !== "true";
  displayLibrary(open);
  if (open) $("filterCases").focus({preventScroll:true});
};
$("filterCases").onkeydown = e => {
  const first = items.find(button=>!button.hidden);
  if (e.key === "Escape") {
    e.preventDefault();
    if ($("filterCases").value) clearFilter();
    else if ($("browse").offsetWidth) { displayLibrary(false); $("browse").focus(); }
    else $("filterCases").blur();
  }
  if (first && e.key === "Enter") { e.preventDefault(); first.click(); }
  if (first && e.key === "ArrowDown") { e.preventDefault(); first.focus(); }
};
document.addEventListener("keydown", e=>{
  if (e.key!=="/" || e.ctrlKey || e.metaKey || e.altKey || $("lab").hidden ||
      document.querySelector("dialog[open]") || e.target.closest("input,textarea,select,[contenteditable]")) return;
  e.preventDefault();
  if ($("browse").offsetWidth) displayLibrary(true);
  $("filterCases").focus();
  $("filterCases").select();
});
let suiteEvidence;
$("runAll").onclick = () => {
  const checks = cases.map((test,i) => {
    const r = replay(test);
    const mark = items[i].querySelector(".dot");
    mark.className = r.ok ? "dot pass" : "dot fail";
    mark.textContent = r.ok ? "✓" : "×";
    mark.setAttribute("aria-label",r.ok ? "passed" : "failed");
    return r;
  });
  const passed = checks.reduce((n,r) => n+r.passed, 0);
  const total = checks.reduce((n,r) => n+r.total, 0);
  const passedCases = checks.filter(r => r.ok).length;
  suiteEvidence = {format:"tarebench/suite-1",version:VERSION,evidence:"simulated",
    scope:"Built-in decoder cases only",ok:passed===total,passedCases,totalCases:checks.length,passed,total,
    cases:checks.map(({title,passed,total,results},i)=>({number:i+1,title,passed,total,
      failures:results.flatMap(({pass,step,differences},j)=>pass ? [] : [{step:j+1,ms:step.ms,differences}])
    }))};
  $("suite").hidden = false;
  $("suite").classList.toggle("bad",total !== passed);
  $("suiteText").textContent = passedCases+" / "+checks.length+" built-in cases passed · "+
    passed+" / "+total+" checks. Simulations only. Custom cases and app results are excluded.";
};
$("saveSuite").onclick = () => {
  if (suiteEvidence) saveAs("tarebench-suite.json",JSON.stringify(suiteEvidence,null,2)+"\n","application/json");
};
$("closeSuite").onclick = () => { $("suite").hidden = true; $("runAll").focus(); };
