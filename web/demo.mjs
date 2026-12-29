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
