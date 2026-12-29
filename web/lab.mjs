const $ = id => document.getElementById(id);
const el = (tag, label, cls) => {
  const n = document.createElement(tag);
  if (label !== undefined) n.textContent = label;
  if (cls) n.className = cls;
  return n;
};
function saveAs(name, data, type) {
  const a = el("a");
  const href = URL.createObjectURL(new Blob([data],{type}));
  a.download = name;
  a.href = href;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 15000);
}
let toastTimer;
function notify(message) {
  $("toast").textContent = message;
  $("toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 5000);
}
const friendly = {
  zero:"Zero", stable:"Stable", moving:"Moving", unverified:"Unverified",
  invalid:"Invalid", offline:"Offline", waiting:"Waiting", negative:"Negative",
  overload:"Overload", partial:"Incomplete", stale:"Expired"
};
const guidance = {
  zero:"Hold · no positive reading", stable:"Stable positive reading · available for review",
  moving:"Hold · wait for the scale to settle", unverified:"Hold · no stability flag",
  invalid:"Hold · invalid frame", offline:"Hold · cable disconnected",
  waiting:"Hold · waiting for a new reading", negative:"Hold · negative weight",
  overload:"Hold · device reports overload", partial:"Hold · incomplete frame",
  stale:"Hold · the last reading has expired"
};
const formatNumber = value => {
  if (value == null) return "—";
  const [whole, decimal] = value.split(".");
  return Number(whole).toLocaleString("en-US") + (decimal ? "." + decimal : "");
};
const timeLabel = t => (t/1000).toFixed(3).replace(/0+$/,"").replace(/\.$/,"") + " s";
function toText(input) {
  return Array.from(fromHex(input), b => ({2:"⟨STX⟩",13:"␍",10:"␊",9:"⇥"})[b] ||
    (b >= 32 && b <= 126 ? String.fromCharCode(b) : "⟨" + hex([b]) + "⟩")).join("");
}
let active = cases[0], report, cursor, timer, isHex = false;
let loadTicket = 0, compareTicket = 0, lastComparison = null;
const items = [];
const buttons = Array.from(document.querySelectorAll("nav button"));
for (const b of buttons) b.onclick = () => {
  $("demo").hidden = true;
  document.body.classList.remove("walking");
  $("toast").hidden = true;
  if (b.dataset.page !== "lab") {
    // Do not let a slow file read replace a case after leaving the lab.
    ++loadTicket;
    ++compareTicket;
    stopReplay();
  }
  if (b.dataset.page !== "device") stopListening();
  for (const tab of buttons) {
    tab.setAttribute("aria-pressed",String(tab === b));
    $(tab.dataset.page).hidden = tab !== b;
  }
};
$("guide").onclick = () => {
  if (timer != null) stopReplay(true);
  $("help").showModal();
};
$("dismiss").onclick = () => $("help").close();
$("version").textContent = VERSION;
$("versionTag").textContent = "v"+VERSION.split(".").slice(0,2).join(".");
function selectRow(i) {
  cursor = i;
  const {actual,step,pass} = report.results[i];
  $("stepPosition").textContent = (i+1)+" / "+report.total;
  $("stepPosition").classList.toggle("many",report.total>=100);
  $("prevStep").disabled = i === 0;
  $("nextStep").disabled = i === report.total - 1;
  $("status").textContent = friendly[actual.state];
  $("status").classList.toggle("blocked",!actual.usable);
  $("basis").textContent = actual.basis === "net" ? "Net" : actual.basis === "gross" ? "Gross" : "";
  const weight = formatNumber(actual.grams);
  $("number").textContent = weight;
  $("number").nextElementSibling.hidden = actual.grams === null;
  $("number").parentElement.className = "weight" + (weight.length > 9 ? " tiny" : weight.length > 5 ? " small" : "");
  const differences = lastComparison?.results[i].differences;
  const disagrees = !pass || !!differences?.length;
  $("meter").classList.toggle("disagree",disagrees);
  $("decision").classList.toggle("bad",disagrees);
  $("compareScore").hidden = !lastComparison;
  if (lastComparison) {
    $("compareScore").textContent = "App · "+lastComparison.passed+" / "+lastComparison.total+" matched";
    $("compareScore").classList.toggle("bad",!lastComparison.ok);
  }
  let decision = actual.state === "invalid" ? "Hold · "+actual.detail : guidance[actual.state];
  if (!pass) {
    const expected = step.grams === null ? friendly[step.state] : formatNumber(step.grams)+" g";
    decision = step.grams !== actual.grams ? "Expected "+expected+" · check the signal below" :
      "Case mismatch · check the state and weight type below";
  } else if (differences?.length) {
    decision = "App mismatch · "+differences.map(key=>key==="usable" ? "checkout decision" : key).join(", ");
  }
  $("decision").textContent = decision;
  const badCount = report.total - report.passed;
  $("score").textContent = "Reference · "+(badCount ? badCount+" of "+report.total+" failed" : report.passed+" / "+report.total+" passed");
  $("score").classList.toggle("bad",!report.ok);
  $("conflict").hidden = $("mismatch").hidden = report.ok;
  $("nextMismatch").hidden = report.ok || (!pass && badCount === 1);
  if (!report.ok) {
    const index = pass ? nextMismatchIndex() : i;
    const fail = report.results[index];
    const describe = m => [m.state, m.grams == null ? "" : formatNumber(m.grams)+" g",
      "basis" in fail.step ? (m.basis || "no basis") : ""].filter(Boolean).join(" ");
    $("mismatch").textContent = "Mismatch at "+timeLabel(fail.step.ms)+" (step "+(index+1)+"). Expected "+
      describe(fail.step)+", got "+describe(fail.actual)+".";
  }
  showAppStep(i);
  $("inspectLabel").textContent = "Selected input · "+step.ms+" ms";
  $("inputDetail").textContent = step.event || (isHex ? step.hex : toText(step.hex));
  sparkline();
  const rows = $("log").children;
  const prev = $("log").querySelector(".selected");
  if (prev) { prev.tabIndex = -1; prev.classList.remove("selected"); prev.setAttribute("aria-current","false"); }
  rows[i].tabIndex = 0;
  rows[i].classList.add("selected");
  rows[i].setAttribute("aria-current","step");
}
function nextMismatchIndex() {
  const next = report.results.findIndex((row,i) => i > cursor && !row.pass);
  return next < 0 ? report.results.findIndex(row => !row.pass) : next;
}
$("nextMismatch").onclick = () => { if (!report.ok) inspectRow(nextMismatchIndex(),true); };
function table() {
  $("checkColumn").textContent = lastComparison ? "App" : "Check";
  $("log").replaceChildren();
  const body = document.createDocumentFragment();
  report.results.forEach(({step,actual,pass},i) => {
    if (lastComparison) pass = !lastComparison.results[i].differences.length;
    const row = el("tr",undefined,pass ? "" : "failure");
    row.tabIndex = -1;
    const data = step.event || (isHex ? step.hex : toText(step.hex));
    const code = el("td",data);
    code.title = data;
    row.append(el("td",step.ms+" ms"),code,el("td",friendly[actual.state]),
      el("td",formatNumber(actual.grams)),el("td",pass?"✓ Pass":"× Fail",pass?"ok":"bad"));
    row.onclick = () => inspectRow(i,false,true);
    row.onfocus = () => { if (timer != null) stopReplay(true); };
    row.onkeydown = e => {
      if (e.key === "Enter" || e.key === " ") {e.preventDefault();row.click();return;}
      const keys = {ArrowUp:i-1, ArrowDown:i+1, ArrowLeft:i-1, ArrowRight:i+1, Home:0, End:report.total-1};
      if (Object.hasOwn(keys,e.key)) {
        e.preventDefault();
        inspectRow(keys[e.key],true,true);
      }
    };
    body.append(row);
  });
  $("log").append(body);
}
function revealCase() {
  const panel = $("title").closest(".focus");
  if (panel.getBoundingClientRect().top < 0 || panel.getBoundingClientRect().top > window.innerHeight * .6) panel.scrollIntoView({block:"start"});
}
function activate(test, channel = "File replay") {
  const next = replay(test);
  ++loadTicket;
  ++compareTicket;
  report = next;
  stopReplay();
  displayLibrary(false);
  $("importWarning").hidden = true;
  $("toast").hidden = true;
  active = test;
  resetComparison(false);
  $("external").value = "";
  $("compareBlocked").hidden = report.ok;
  $("downloadInputs").disabled = $("readExternal").disabled = $("external").disabled = !report.ok;
  $("exampleShape").textContent = 'Example format for one net reading\n{"ms":0,"state":"stable","grams":"500","basis":"net","usable":true}';
  const pos = cases.indexOf(test);
  if (pos >= 0 && items[pos].hidden) clearFilter();
  items.forEach((button,i) => button.setAttribute("aria-pressed", String(i === pos)));
  $("channel").textContent = pos >= 0 ? "Simulation" : channel;
  $("title").textContent = active.title;
  $("note").textContent = active.note;
  const configLabel = active.settings.profile === "ascii" ? "" :
    " · " + active.settings.unit + " · " + active.settings.places + " decimals";
  $("profile").textContent = (pos < 0 ? "Custom" : "Case " + String(pos+1).padStart(2,"0")) +
    " · " + (active.settings.profile === "ascii" ? "ST/US" : PROFILES[active.settings.profile]) + configLabel;
  table();
  selectRow(report.ok ? report.total-1 : report.results.findIndex(x => !x.pass));
  keepSelectionVisible();
}
cases.forEach((test,i) => {
  const button = el("button",undefined,"item");
  button.append(el("span",String(i+1).padStart(2,"0"),"idx"),el("span",test.title),el("span",undefined,"dot"));
  button.onclick = () => {
    const compact = !!$("browse").offsetWidth;
    activate(test);
    if (compact) $("title").focus({preventScroll:true});
    revealCase();
  };
  items.push(button);
  $("library").append(button);
});
$("count").textContent = cases.length;
$("runAll").textContent = "Run all " + cases.length;
$("runAll").insertAdjacentHTML("afterbegin",'<svg class="ic"><use href="#i-run"/></svg>');
for (const id of ["plain","binary"]) $(id).onclick = () => {
  isHex = id === "binary";
  $("plain").setAttribute("aria-pressed",String(!isHex));
  $("binary").setAttribute("aria-pressed",String(isHex));
  table(); selectRow(cursor); keepSelectionVisible();
};
$("dismissImport").onclick = () => {
  $("importWarning").hidden = true;
  $("toast").hidden = true;
  $("load").focus();
};
$("load").onclick = () => {
  if (timer != null) stopReplay(true);
  $("file").click();
};
$("file").onchange = async e => {
  const f = e.target.files[0]; if (!f) return;
  const ticket = ++loadTicket;
  e.target.value = "";
  try {
    if (f.size > 2000000) throw new Error("Maximum file size is 2 MB");
    const loaded = JSON.parse(await f.text());
    if (ticket !== loadTicket) return;
    activate(loaded);
    $("suite").hidden = true;
    $("toast").hidden = true;
  } catch (err) {
    if (ticket !== loadTicket) return;
    const message = "Cannot load case. "+String(err.message).slice(0,180);
    $("suite").hidden = true;
    $("importMessage").textContent = message+" Still showing “"+active.title+"”.";
    $("importWarning").hidden = false;
    notify(message);
  }
};
$("try").onclick = () => { $("suite").hidden = true; activate(negativeControl, "Test error"); revealCase(); };
$("save").onclick = () => {
  const slug = active.title.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"") || "example";
  // Avoid reserved device names on Windows.
  const safe = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/.test(slug) ? "case-"+slug : slug;
  saveAs(safe+".json", JSON.stringify(active,null,2)+"\n","application/json");
};
