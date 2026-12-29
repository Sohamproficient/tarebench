let trial, trialPass, edited;
const simActions = Array.from(document.querySelectorAll("[data-action]"));
const presetWeights = Array.from(document.querySelectorAll("[data-grams]"));
const priceText = n => "₹"+formatNumber(rupees(n));

function loadValue() {
  const raw = $("nextG").value;
  return /^[1-9]\d{0,3}$/.test(raw) ? Number(raw) : NaN;
}

function updateTarget(value, userEdit = true) {
  if (value !== undefined) $("nextG").value = value;
  const n = loadValue();
  if (Number.isFinite(n)) $("mass").value = n;
  $("mass").style.setProperty("--progress",(Number($("mass").value)-1)/9998*100+"%");
  $("nextG").setAttribute("aria-invalid", String(!Number.isFinite(n)));
  for (const p of presetWeights) p.setAttribute("aria-pressed",String(Number(p.dataset.grams) === n));
  if (!userEdit) return;
  // Editing the next load is not a sample. An earlier sample is now unsafe
  // to record until an explicit Settle arrives, even if the edit is invalid.
  if (trial.available !== null) {
    edited = true;
    trial.cancelPending();
  }
  $("toast").hidden = true;
  updateDecision();
}
for (const preset of presetWeights) preset.onclick = () => updateTarget(preset.dataset.grams);
$("mass").oninput = () => updateTarget($("mass").value);
$("nextG").oninput = () => updateTarget();
$("rate").oninput = () => updateDecision();

function updateDecision() {
  const {current, available} = trial;
  if (edited) {
    $("displayLabel").textContent = "Previous reading";
    $("trialState").textContent = "On hold";
    $("trialState").classList.add("blocked");
  }
  const rate = $("rate").value.trim();
  let error = "";
  try { ratePaise(rate); } catch (e) { error=e.message; }
  $("rate").setAttribute("aria-invalid",String(!!error));
  const validLoad = Number.isFinite(loadValue());
  const amount = !error && trialPass && available !== null ?
    priceText(linePaise(Number(available),rate)) : "—";
  $("itemAmount").textContent = amount;
  $("itemAmount").closest(".calculation").classList.toggle("wide",amount.length>10);
  $("tare").disabled = !trialPass || !trial.canTare;
  $("removeTray").disabled = !trial.canRemoveTray;
  const canRecord = available !== null && trialPass && !edited && validLoad && !error;
  $("take").disabled = !canRecord;
  $("jumpReading").hidden = trial.length === 1;
  const previous = trial.lines.at(-1);
  const recorded = previous && previous.ms === trial.last.ms;
  $("miniReading").textContent = edited ? "Load changed · on hold" :
    recorded ? "Recorded · "+priceText(previous.amountPaise) :
    canRecord ? formatNumber(available)+" g · "+amount :
    error ? "Check the test price" :
    friendly[current.state]+(current.grams !== null ? " · "+formatNumber(current.grams)+" g" : "")+" · Hold";
  $("gate").textContent = !trialPass ? "A check failed. View the replay to inspect the mismatch." :
    !trial.online ? "Cable unplugged. Reconnect to start again." :
    !validLoad ? "Choose 1 to 9,999 whole grams, then press Settle." :
    error ? error :
    canRecord ? "Ready to record "+formatNumber(available)+" g once." :
    trial.full ? "Trial full. Save the case and basket or reset the trial." :
    edited ? "Load changed. Press Settle to read the new weight." :
    !trial.armed ? (current.state === "stable" && trial.lines.length ? "Duplicate protection is on. " :
      current.state === "negative" ? "The load is lighter than the tray. " : "On hold. ") +
      "Remove the item to see zero before the next load." :
    current.state === "moving" ? "The item is moving. Press Settle for a stable reading." :
    trial.tareGrams ? "Tray set. Enter the total weight including the tray, then press Settle." :
    "Choose a weight and press Moving or Settle.";
}

function drawBasket() {
  const lines = trial.lines;
  $("basketSum").textContent = formatNumber(String(trial.basket.reduce((a,b) => a+b,0)))+" g";
  $("basketAmount").textContent = priceText(trial.totalPaise);
  $("saveBasket").disabled = lines.length === 0;
  $("basket").replaceChildren();
  if (!lines.length) {
    $("basket").append(el("p","Weigh an item to try a checkout. Each load can be recorded once."));
    return;
  }
  lines.forEach((row,i) => {
    const line = el("div",undefined,"basketLine");
    line.append(el("span","#"+(i+1)+" · "+formatNumber(String(row.grams))+" g × "+priceText(row.ratePaise)+"/kg"),
      el("b",priceText(row.amountPaise)));
    $("basket").prepend(line);
  });
  $("basket").scrollTop = 0;
}

function showTrial() {
  const {current, last, tareGrams} = trial;
  const report = replay(trial.export());
  trialPass = report.ok;
  $("trialG").textContent = formatNumber(current.grams);
  $("trialUnit").hidden = current.grams === null;
  $("trialState").textContent = friendly[current.state];
  $("trialState").classList.toggle("blocked",!current.usable);
  $("simTime").textContent = timeLabel(last.ms);
  $("lastWire").textContent = last.event || (trial.profile === "ascii" ? toText(last.hex) : last.hex);
  $("wireLabel").textContent = last.event ? "Clock / connection" : "Last input";
  $("loadLabel").textContent = tareGrams ? "Total with tray (g)" : "Next load in grams";
  $("displayLabel").textContent = tareGrams ? "Net weight · simulated" : "Simulated display";
  $("tarePanel").hidden = trial.profile !== "ascii";
  $("trayExample").hidden = trial.length !== 1;
  $("tare").hidden = !!tareGrams;
  $("removeTray").hidden = !tareGrams;
  $("tareInfo").textContent = tareGrams ? "Tray · "+formatNumber(String(tareGrams))+" g" :
    "Settle an empty tray to subtract it.";
  $("trayMath").hidden = !tareGrams || current.grams === null;
  if (!$("trayMath").hidden) {
    $("trayMath").textContent = formatNumber(String(Number(current.grams)+tareGrams))+
      " g total − "+formatNumber(String(tareGrams))+" g tray";
  }
  $("simFormat").disabled = trial.length > 1;
  $("formatHint").textContent = trial.length === 1 ? "Start with a moving item and let it settle. Choose a format before the first load." :
    tareGrams ? "Enter the total on the scale. Remove item leaves the empty tray in place." :
    "The device sends kg with three decimals. Reset the trial to change formats.";
  $("cable").dataset.action = trial.online ? "disconnect" : "connect";
  $("cable").textContent = trial.online ? "Unplug" : "Reconnect";
  for (const b of simActions) b.disabled = trial.full || (!trial.online && b !== $("cable")) ||
    (b.dataset.action === "silence" && !trial.canPause);
  $("nextG").disabled = $("mass").disabled = trial.full;
  for (const p of presetWeights) p.disabled = trial.full;
  updateDecision();
  drawBasket();
  $("trialSummary").textContent = report.passed+" / "+report.total+" passed · "+(SIM_LIMIT-trial.length)+" signals left";
  const fragment = document.createDocumentFragment();
  for (const {step,actual,pass} of report.results.reverse()) {
    const row = el("tr");
    row.append(el("td",step.ms+" ms"),el("td",step.event || toText(step.hex)),
      el("td",friendly[actual.state]),el("td",formatNumber(actual.grams)),el("td",pass?"✓ Pass":"× Fail",pass?"ok":"bad"));
    fragment.append(row);
  }
  $("trialLog").replaceChildren(fragment);
  $("trialLog").closest(".tablewrap").scrollTop = 0;
}

function newTrial() {
  trial = new VirtualScale($("simFormat").value);
  edited = false;
  $("rate").value = "200";
  $("toast").hidden = true;
  updateTarget(500,false);
  showTrial();
}
$("simFormat").onchange = newTrial;
$("resetTrial").onclick = () => {
  if (trial.length === 1) newTrial();
  else $("resetDialog").showModal();
};
$("keepTrial").onclick = () => $("resetDialog").close();
$("confirmReset").onclick = () => { $("resetDialog").close(); newTrial(); };
$("trayExample").onclick = () => {
  if (trial.profile !== "ascii" || trial.length !== 1) return;
  trial.send("settle",125);
  trial.send("tare");
  trial.send("move",615);
  trial.send("settle",625);
  updateTarget(625,false);
  $("rate").value="200";
  edited=false;
  $("toast").hidden = true;
  showTrial();
};
// A restored form value can change without dispatching an input event.
// Both Set tare and Record weight consume the last stable reading.
function sameLoad() {
  if (!trialPass || trial.available === null) return false;
  if (loadValue() === Number(trial.available)+trial.tareGrams) return true;
  updateTarget();
  return false;
}
for (const button of simActions) button.onclick = () => {
  if (button.dataset.action === "tare" && !sameLoad()) return;
  try {
    trial.send(button.dataset.action,loadValue());
    edited = false;
    $("toast").hidden = true;
    showTrial();
  } catch (e) { updateDecision(); notify(e.message); }
};
$("take").onclick = () => {
  if (!sameLoad()) return;
  try {
    trial.take($("rate").value.trim());
    drawBasket(); updateDecision();
  } catch (e) { updateDecision(); notify(e.message); }
};
$("saveTrial").onclick = () => saveAs("virtual-scale.json",JSON.stringify(trial.export(),null,2)+"\n","application/json");
$("saveBasket").onclick = () => saveAs("simulated-basket.csv",basketCSV(trial),"text/csv;charset=utf-8");
$("toLab").onclick = () => {
  buttons.find(b => b.dataset.page === "lab").click();
  $("suite").hidden = true;
  activate(trial.export(), "Virtual scale");
  $("play").focus({preventScroll:true});
  window.scrollTo(0,0);
};
newTrial();

$("jumpReading").onclick = () => {
  $("readingPanel").focus({preventScroll:true});
  $("readingPanel").scrollIntoView({block:"start"});
};
