// One chart per case or comparison. Playback moves a clip and a cursor.
// Exact times and exact decimal weights remain available in the reading log.
let plotted;
function drawPlot() {
  const points = report.results;
  const start = points[0].step.ms, end = points.at(-1).step.ms;
  const byStep = points.length === 1 || points.some(({step},i)=>i && step.ms === points[i-1].step.ms);
  const max = Math.max(0, ...points.map(({actual:a}) => Number(a.grams))) || 1;
  const coords = points.map(({step,actual,pass},i) => {
    const part = points.length === 1 ? 0.5 : byStep ? i/(points.length-1) : (step.ms-start)/(end-start);
    const x = Math.round(10 + part * 480);
    const y = actual.grams == null ? 120 : 120 - Math.round(Number(actual.grams) * 109 / max);
    const bad = !pass || !!lastComparison?.results[i].differences.length;
    return {x,y,color:bad ? "#ff9875" : actual.grams == null ? "#ffcf82" : "#a5f5c4"};
  });
  $("plotLabel").textContent = points.length === 1 ? "Single reading" : byStep ? "Weight by step" : "Weight over time";
  const labels = points.length===1 ? [timeLabel(start)] :
    byStep ? ["Step 1","Step "+points.length] :
    (end-start)%2 ? [timeLabel(start),timeLabel(end)] :
    [timeLabel(start),timeLabel((start+end)/2),timeLabel(end)];
  $("axis").replaceChildren(...labels.map(value=>el("span",value)));
  const chart = $("plot");
  let backdrop = '<defs><linearGradient id="fade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#76edb6" stop-opacity=".26"/><stop offset="1" stop-color="#76edb6" stop-opacity=".015"/></linearGradient>'+
    '<clipPath id="played"><rect id="progressRect" x="0" y="0" height="130" width="500"/></clipPath></defs>';
  for (let n = 0; n < 5; n++) {
    const x = 10+120*n, y = 12+27*n;
    backdrop += '<path d="M10 '+y+'H490 M'+x+' 8V120" stroke="#c7ebdb" stroke-opacity=".13" stroke-dasharray="2 3"/>';
  }
  let path="",fill="",group=[];
  function flush() {
    if (group.length > 1) {
      const segment = "M"+group.map(p=>p.x+","+p.y).join(" L");
      path += segment+" ";
      fill += segment+" L"+group.at(-1).x+" 120H"+group[0].x+"Z ";
    }
    group=[];
  }
  coords.forEach((coord,i) => {
    if (points[i].actual.grams === null) flush();
    else group.push(coord);
  });
  flush();
  const radius = points.length>120 ? 1.5 : 3.4;
  const dots = coords.map(p=>'<circle cx="'+p.x+'" cy="'+p.y+'" r="'+radius+'" fill="'+p.color+'" stroke="#0b322f" stroke-width="1"/>').join("");
  // Only bounded numeric coordinates and palette constants enter the SVG.
  chart.innerHTML = backdrop +
    '<g id="trace"><path d="'+fill+'" fill="url(#fade)"/><path d="'+path+'" fill="none" stroke="#96efbb" stroke-width="2.7" stroke-linejoin="round" stroke-linecap="round"/>'+dots+'</g>'+
    '<g id="plotCursor"><path d="M0 6V121" stroke="#b2fde2" stroke-dasharray="3 4" stroke-opacity=".7"/><circle id="halo" r="9" opacity=".25"/><circle id="marker" r="4.8" stroke="#0d3431" stroke-width="1.5"/></g>';
  const trace = chart.querySelector("#trace");
  const ghost = document.createElementNS("http://www.w3.org/2000/svg","use");
  ghost.setAttribute("href","#trace");
  ghost.setAttribute("opacity","0.20");
  // Keep the reference graphic unclipped, then overlay the played section.
  const defs = chart.querySelector("defs");
  defs.append(trace);
  const played = ghost.cloneNode();
  played.setAttribute("opacity","1");
  played.setAttribute("clip-path","url(#played)");
  const pointer = chart.querySelector("#plotCursor");
  pointer.before(ghost,played);
  plotted = {report,comparison:lastComparison,coords,pointer,marker:chart.querySelector("#marker"),
    halo:chart.querySelector("#halo"),clip:chart.querySelector("#progressRect")};
}
function sparkline() {
  if (plotted?.report !== report || plotted.comparison !== lastComparison) drawPlot();
  const {x,y,color} = plotted.coords[cursor];
  plotted.clip.setAttribute("width",String(x));
  plotted.pointer.setAttribute("transform","translate("+x+" 0)");
  for (const c of [plotted.marker,plotted.halo]) {
    c.setAttribute("cy",String(y));
    c.setAttribute("fill",color);
  }
  const {step,actual} = report.results[cursor];
  const label = "Step "+(cursor+1)+" of "+report.total+", "+step.ms+" milliseconds, "+
    friendly[actual.state]+(actual.grams === null ? "" : ", "+actual.grams+" grams");
  $("plot").setAttribute("aria-label",label);
  $("elapsed").textContent = timeLabel(step.ms);
  $("timeline").max = report.total;
  $("timeline").value = cursor+1;
  $("timeline").disabled = report.total === 1;
  $("timeline").setAttribute("aria-valuetext",label);
  const progress = report.total<2 ? 100 : cursor*100/(report.total-1);
  $("timeline").style.setProperty("--progress", progress+"%");
}
$("plot").onclick = e => {
  const rect = $("plot").getBoundingClientRect();
  if (!rect.width) return;
  const target = (e.clientX-rect.left)*500/rect.width;
  const points = plotted.coords;
  let index=0;
  for (let i=1;i<points.length;i++) {
    if (Math.abs(target-points[i].x)<Math.abs(target-points[index].x)) index=i;
  }
  inspectRow(index,false,true);
};
