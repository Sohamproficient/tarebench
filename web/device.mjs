const sampleSets = {
  ascii: ["ST,NT,+001.250 kg", "US,GS 0.845kg", "250 g", "ST,GS 250", "ST,NT -12g", "OL"],
  "pd2-5":["02 30 31 32 35 30 0D","02 3F 41 0D","02 3F 42 0D","02 30 30 31 32 35 30 0D"],
  "pd2-6":["02 30 30 31 32 35 30 0D","02 3F 44 0D","02 3F 50 0D","02 30 31 32 35 30 0D"]
};
let sampleIndex = 0;
function explain(m) {
  const g = m.grams === null ? "No weight" : formatNumber(m.grams)+" g";
  return g+" · "+friendly[m.state]+(m.basis ? " · "+m.basis : "")+"\n"+
    ((m.detail && m.state === "invalid") ? m.detail : guidance[m.state]);
}
function showReading(id, message, state = "waiting") {
  const output = $(id);
  const tone = state === "stable" ? "ready" :
    ["invalid","overload"].includes(state) ? "error" :
    ["waiting","offline"].includes(state) ? "idle" : "hold";
  output.dataset.tone = tone;
  // Avoid announcing identical samples to a screen reader on every clock tick.
  if (output.textContent !== message) output.textContent = message;
}
function decodeSample() {
  const profile = $("sampleProfile").value;
  const raw = $("sample").value;
  try {
    if (!raw.trim()) throw new Error("Enter a sample first.");
    if (raw.length > 4096) throw new Error("Sample too long. Enter a single record.");
    if (profile === "ascii" && /[\r\n]/.test(raw.replace(/[\r\n]+$/, "")))
      throw new Error("Enter only one reply at a time. A pasted line break cannot join two weights.");
    const settings = profile === "ascii" ? {profile} : {
      profile,unit:$("sampleUnit").value,places:Number($("samplePlaces").value)
    };
    const stream = new ScaleStream(settings);
    const bytes = profile === "ascii" ? new TextEncoder().encode(raw+"\r\n") : fromHex(raw.trim().replace(/\s+/g," "));
    const records = stream.feed(bytes,0);
    if (records.length > 1 || (records.length && stream.current !== records.at(-1))) {
      throw new Error("Enter only one reply at a time.");
    }
    showReading("sampleOut",explain(stream.current),stream.current.state);
  } catch (e) { showReading("sampleOut",e.message,"invalid"); }
}
function changeSample() {
  const profile = $("sampleProfile").value;
  const set = sampleSets[profile];
  $("casFields").hidden = profile === "ascii";
  $("sampleLabel").textContent = profile === "ascii" ? "Scale text" : "Reply in spaced hex";
  $("sample").value = set[sampleIndex % set.length];
  decodeSample();
}
$("sampleProfile").onchange = () => { sampleIndex = 0; changeSample(); };
$("sampleUnit").onchange = $("samplePlaces").onchange = $("decode").onclick = decodeSample;
$("sample").oninput = () => { showReading("sampleOut","Press Decode to check this sample."); };
$("sample").onkeydown = e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); decodeSample(); } };
$("nextSample").onclick = () => { sampleIndex++; changeSample(); };
decodeSample();

let liveSession;
function stopListening() {
  if (!liveSession) return;
  $("stopPort").disabled = true;
  showReading("liveOut","Disconnected · no reading","offline");
  liveSession.abort();
}
$("stopPort").onclick = stopListening;
window.addEventListener("pagehide",stopListening);
document.addEventListener("visibilitychange", () => { if (document.hidden) stopListening(); });
const serialAvailable = !!navigator.serial?.requestPort && window.isSecureContext;
$("startPort").disabled = !serialAvailable;
$("serialInfo").textContent = serialAvailable
  ? "Switching tabs or leaving Scale input ends the test. No raw data is saved."
  : "Live input is unavailable here. Use desktop Chrome or Edge on localhost or HTTPS. All simulation tools still work.";
$("startPort").onclick = async () => {
  if (liveSession || !serialAvailable) return;
  const session = new AbortController();
  liveSession = session;
  const ui = [$("startPort"),$("baud"),$("mode")];
  for (const control of ui) control.disabled = true;
  const mode = $("mode").value;
  const format = {baudRate:Number($("baud").value), dataBits:Number(mode[0]),
    parity:({E:"even",O:"odd",N:"none"})[mode[1]], stopBits:Number(mode[2])};
  const stream = new ScaleStream({profile:"ascii"});
  const clock = () => Math.floor(performance.now());
  let poll, port, seen = false;
  const renderLive = () => {
    if (!session.signal.aborted) {
      const now = clock();
      const s = stream.tick(now);
      showReading("liveOut",s.state === "waiting" ?
        (seen ? "Waiting for a complete frame." : "Port open · waiting for continuous data.") :
        "Live input · "+explain(s),s.state);
    }
  };
  try {
    showReading("liveOut","Choose a test device in the browser.");
    port = await navigator.serial.requestPort();
    if (session.signal.aborted) return;
    showReading("liveOut","Opening port…");
    $("stopPort").disabled = false;
    port.addEventListener("disconnect", stopListening);

    await listen(port,format, bytes => {
      seen = true; stream.feed(bytes,clock());
      renderLive();
    },session.signal, () => {
      renderLive();
      poll = setInterval(renderLive,120);
    }, () => {
      clearInterval(poll);
      $("stopPort").disabled = true;
      showReading("liveOut","Disconnected · no reading","offline");
    });
    showReading("liveOut","Disconnected · no reading","offline");
  } catch (e) {
    if (session.signal.aborted) showReading("liveOut","Disconnected · no reading","offline");
    else if (e.name === "NotFoundError") showReading("liveOut","No device selected.");
    else showReading("liveOut","Port unavailable · no reading. Check the port and serial settings.","invalid");
  } finally {
    clearInterval(poll);
    if (port) port.removeEventListener("disconnect",stopListening);
    stream.disconnect(clock());
    liveSession = null;
    for (const control of ui) control.disabled = false;
    $("stopPort").disabled = true;
  }
};

for (const label of setupLabels) {
  const wrapper = el("label",label);
  const input = el("input");
  input.name = label;
  input.maxLength = 180;
  if (label === "Test date") input.type = "date";
  if (label === setupLabels.at(-1)) input.placeholder = "e.g. 3 / 3";
  wrapper.append(input);
  $("setupFields").append(wrapper);
}
for (const label of checks) {
  const wrapper = el("label",label,"check");
  const select = el("select");
  select.name = label;
  for (const opt of outcomes) select.append(el("option",opt));
  wrapper.append(select); $("checkFields").append(wrapper);
}
for (const label of attempts) {
  const wrapper = el("label",label);
  const input = el("input");
  input.name = label;
  input.maxLength = 240;
  input.placeholder = "Display, app quantity, expected and actual amount";
  wrapper.append(input);
  $("attemptFields").append(wrapper);
}
$("observations").onsubmit = e => e.preventDefault();
function saveReport(blank) {
  const data = new FormData($("observations"));
  saveAs(blank ? "scale-checklist.md" : "scale-field-draft.md",formatFieldReport(data,blank),"text/markdown");
}
$("downloadReport").onclick = () => saveReport(false);
$("blank").onclick = () => saveReport(true);
