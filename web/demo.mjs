// Isolate this short walkthrough from the user's virtual scale and recorded basket.
// Every screen uses the same decoder, latch and pricing functions as the lab.
(() => {
  const scenes = [
    ["Subtract the tray", "An empty tray weighs 125 g. Set tare so a customer pays only for the sweets.", "Set tare", "Tray on scale", s => s.send("tare")],
    ["The display is at zero", "The tray is still on the scale. Add half a kilo of sweets and watch the reading change.", "Add 500 g of sweets", "Waiting for a load", s => s.send("move",615)],
    ["The reading is moving", "The display shows 490 g as the tray moves. The checkout must wait for a stable reading.", "Let it settle", "On hold during motion", s => s.send("settle",625)],
    ["Weigh only the sweets", "625 g minus the 125 g tray leaves 500 g. At ₹200 per kilogram the test amount is ₹100.00.", "Record 500 g", "Ready to record", s => s.take("200")],
    ["One item recorded", "What if the scale sends the same reading twice? Try to record it again without removing the sweets.", "Try a duplicate", "Waiting for a new zero", s => { s.send("settle",625); s.take("200"); }],
    ["Duplicate blocked", "The basket still holds one item. A fresh zero is needed for the next load. Now try disconnecting the scale.", "Unplug the scale", "Second entry blocked", s => s.send("disconnect")],
    ["The old weight is gone", "The cable is out. The checkout keeps the recorded item and clears the live weight. Replay the signals to see exactly when each change occurred.", "Inspect the replay", "Offline · no live weight"]
  ];
  // These independently specified values prevent the copy from announcing
  // success if the checkout behavior ever changes underneath the tour.
  const milestones = [
    ["stable","125",0,0], ["zero","0",125,0], ["moving","490",125,0],
    ["stable","500",125,0], ["stable","500",125,1], ["stable","500",125,1],
    ["offline",null,125,1]
  ];
  let sim, index;
  function showScene() {
    const [title,copy,action,decision] = scenes[index];
    const {grams,basis,state} = sim.current;
    const {ms,hex,event} = sim.last;
    const numeric = grams !== null;
    $("demoSteps").replaceChildren(...scenes.slice(1).map((_,i)=>el("span",undefined,i < index ? "done" : i === index ? "now" : "")));
    $("demoCount").textContent = index === scenes.length-1 ? "Six moves complete" : "Move "+(index+1)+" of "+(scenes.length-1);
    $("demoTitle").textContent = title;
    $("demoCopy").textContent = copy;
    $("demoAction").textContent = action;
    $("demoWeight").textContent = numeric ? grams : "—";
    $("demoUnit").textContent = numeric ? "g" : "";
    $("demoStatus").textContent = [friendly[state],basis].filter(Boolean).join(" · ");
    $("demoMode").textContent = basis ? basis.toUpperCase() : "—";
    $("demoLamp").setAttribute("fill",numeric && state !== "moving" ? "#217864" : "#994b25");
    $("demoLampText").textContent = friendly[state].toUpperCase();
    $("demoPieces").style.display = index >= 2 ? "" : "none";
    $("demoDrawing").setAttribute("aria-label",(index>=2 ? "Sweets on a tray. " : "An empty tray. ")+
      (numeric ? grams+" g, "+basis+". " : "")+friendly[state]+".");
    $("demoGross").textContent = numeric ? (Number(grams)+sim.tareGrams)+" g" : "—";
    $("demoTare").textContent = numeric ? sim.tareGrams+" g" : "—";
    $("demoNet").textContent = numeric ? grams+" g" : "—";
    const count = sim.basket.length;
    $("demoItems").textContent = count === 0 ? "No items" : count === 1 ?
      "1 item · "+sim.basket[0]+" g" : count+" items";
    $("demoPrice").textContent = "₹"+rupees(sim.totalPaise);
    $("demoTimestamp").textContent = "Latest signal · "+ms+" ms";
    $("demoFrame").textContent = event || toText(hex);
    $("demoDecision").textContent = decision;
    $("demoBug").hidden = $("demoSave").hidden = index !== scenes.length-1;
    const [wanted,weight,tare,lines] = milestones[index];
    const agrees = state === wanted && grams === weight && sim.tareGrams === tare &&
      count === lines && sim.totalPaise === lines*10000 && replay(sim.export()).ok;
    $("demoNext").disabled = !agrees;
    if (!agrees) {
      $("demoTitle").textContent = "Unexpected result";
      $("demoCopy").textContent = "The simulated checkout did not match this step. Save the signals for review or restart the demo.";
      $("demoDecision").textContent = "Check failed";
      $("demoAction").textContent = "Demo paused";
      $("demoSave").hidden = false;
      $("demoBug").hidden = true;
    }
  }
  function reset() {
    index = 0;
    sim = new VirtualScale();
    sim.send("settle",125);
    showScene();
  }
  function demoCase() {
    return {...sim.export(),title:"One tray, one charge",
      note:"Simulated signals for a tray, motion, a stable load, a repeated reading and disconnection. The two identical frames are valid readings. Only the demo basket checks for duplicate entries."};
  }
  const labTab = buttons.find(b=>b.dataset.page==="lab");
  function openDemo(focus = true) {
    ++loadTicket;
    ++compareTicket;
    stopReplay();
    displayLibrary(false);
    stopListening();
    $("toast").hidden = true;
    for (const tab of buttons) {
      tab.setAttribute("aria-pressed","false");
      $(tab.dataset.page).hidden = true;
    }
    $("demo").hidden = false;
    document.body.classList.add("walking");
    reset();
    if (focus) $("demoHeading").focus({preventScroll:true});
    window.scrollTo(0,0);
  }
  $("beginDemo").onclick = () => openDemo();
  $("demoRestart").onclick = () => { reset(); $("demoNext").focus({preventScroll:true}); };
  $("demoExit").onclick = () => { labTab.click(); $("beginDemo").focus(); };
  $("demoNext").onclick = () => {
    const perform = scenes[index][4];
    if (!perform) {
      labTab.click();
      $("suite").hidden = true;
      activate(demoCase(),"Guided demo");
      $("play").focus({preventScroll:true});
      $("title").closest(".focus").scrollIntoView({block:"start"});
      return;
    }
    perform(sim);
    index++;
    showScene();
  };
  $("demoBug").onclick = () => { labTab.click(); trySampleApp(false); };
  $("demoSave").onclick = () => saveAs("one-tray.json",JSON.stringify(demoCase(),null,2)+"\n","application/json");
  if (document.body.dataset.entry === "demo" || location.hash === "#demo") openDemo(false);
})();

// The checkout replay has its own input, score and download. It never
// alters the virtual basket, the parser trace or a user's imported case.
(() => {
  let revision = 0, report, reading = false;
  const money = n=>"₹"+rupees(n);
  const quantity = row=>row.grams+" g"+(row.amountPaise===undefined ? "" : " · "+money(row.amountPaise));
  const names = {weigh:"Weigh",type:"Type 750 g",disconnect:"Unplug",reconnect:"Reconnect",
    frame:"Reading",retired:"Old cable"};
  function show(source,rows) {
    const check = compareCart(rows);
    ++revision;
    reading = false;
    report = {format:"tarebench/cart-report/1",version:VERSION,source,...check};
    $("cartDetail").hidden = $("cartReport").disabled = false;
    $("cartStatus").dataset.ok = String(check.ok);
    $("cartBug").setAttribute("aria-pressed",String(source==="Lost edit"));
    $("cartFix").setAttribute("aria-pressed",String(source==="Corrected example"));
    const mismatch = check.results.find(row=>!row.pass);
    const {step,actual} = mismatch || check.results.find(row=>row.step.ms===1210);
    const labels = {grams:"weight", writes:"scale writes", amountPaise:"line total"};
    const fields = mismatch?.differences.map(key=>labels[key]);
    const changed = fields?.length>1 ? fields.slice(0,-1).join(", ")+" and "+fields.at(-1) : fields?.[0];
    $("cartStatus").textContent = source+" · "+check.passed+" / "+check.total+" matched. "+
      (mismatch ? "First difference at "+step.ms+" ms in "+changed+"." :
       "The edit held until re-weighing. The old cable could not update the cart.");
    const delta = check.amounts ? step.amountPaise-actual.amountPaise : 0;
    const metric = (label,value)=>{
      const cell=el("div",label);
      cell.append(el("strong",value));
      return cell;
    };
    $("cartNumbers").replaceChildren(
      metric("Expected",quantity(step)),
      metric("Observed",quantity(actual)),
      check.amounts && delta!==0 ? metric(delta>0 ? "Undercharge" : "Overcharge",money(Math.abs(delta))) :
        metric("Scale writes",actual.writes+" (expected "+step.writes+")")
    );
    $("cartScope").textContent = (source==="Your file" ? "Imported observations. " : "Simulated example. ")+
      (check.amounts ? "Amounts checked at ₹200 per kg." : "Quantity and scale writes only. No amounts were supplied.");
    const {steps} = cartInputs();
    $("cartRows").replaceChildren(...check.results.map(({step,actual,pass},i)=>{
      const li = el("li",undefined,pass?"":"bad");
      const frame = steps[i].frame;
      const display = row=>quantity(row)+" · "+row.writes+(row.writes===1?" write":" writes");
      li.append(el("span",step.ms+" ms"),el("span",names[step.action]+(frame?" · "+frame.trim():"")),
        el("strong",pass ? "✓ "+display(actual) : "Got "+display(actual)+". Expected "+display(step)+"."));
      return li;
    }));
  }
  $("cartBug").onclick = ()=>show("Lost edit",sampleCart({keepEdit:false}));
  $("cartFix").onclick = ()=>show("Corrected example",sampleCart());
  $("cartInputs").onclick = ()=>saveAs("cart-inputs.json",JSON.stringify(cartInputs(),null,2)+"\n","application/json");
  $("cartReport").onclick = ()=>{
    if (report) saveAs("cart-comparison.json",JSON.stringify(report,null,2)+"\n","application/json");
  };
  $("cartOpen").onclick = ()=>$("cartFile").click();
  $("cartFile").onchange = async ({target})=>{
    const file = target.files[0];
    target.value = "";
    if (!file) return;
    const ticket = ++revision;
    reading = true;
    report = null;
    $("cartDetail").hidden = $("cartReport").disabled = true;
    $("cartStatus").textContent = "Reading your file…";
    for (const id of ["cartFix","cartBug"]) $(id).setAttribute("aria-pressed","false");
    let reason = "Select a JSON file up to 2 MB.";
    try {
      if (file.size>2000000) throw new Error();
      const data = JSON.parse((await file.text()).replace(/^\uFEFF/,""));
      if (ticket!==revision || $("demo").hidden) return;
      reason = "Check all 13 timestamps, whole grams and write counts. Supply amounts on every row or none.";
      show("Your file",data);
    } catch {
      if (ticket!==revision || $("demo").hidden) return;
      reading = false;
      $("cartStatus").dataset.ok = "false";
      $("cartStatus").textContent = reason;
    }
  };
  for (const tab of buttons) tab.addEventListener("click",()=>{
    ++revision;
    if (reading) {
      reading = false;
      $("cartStatus").textContent = "File read cancelled. Choose a replay or another file.";
    }
  });
  show("Lost edit",sampleCart({keepEdit:false}));
  if (location.hash==="#cart") {
    if ($("demo").hidden) $("beginDemo").click();
    $("cart").open = true;
    $("cart").scrollIntoView();
  }
})();
