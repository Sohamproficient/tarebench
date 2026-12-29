// Run only against a trusted local source tree. Node's vm is not a sandbox.
// Exercise the checkout path without booting Electron or opening a real port.
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {EventEmitter} from "node:events";
import {runInNewContext} from "node:vm";
import {setImmediate as drain} from "node:timers/promises";
import {fileURLToPath} from "node:url";
import {cartInputs, compareCart} from "../src/index.mjs";

class Cable extends EventEmitter {
  constructor({path}) { super(); this.path = path; }
  open(done) { this.isOpen = true; done(); }
  close(done) { this.isOpen = false; this.emit("close"); done?.(); }
  send(frame) { this.emit("data",Buffer.from(frame,"ascii")); }
}

export async function posnicCart(directory) {
  const root = resolve(directory);
  const load = file => readFileSync(resolve(root,file),"utf8").replace(/\r\n/g,"\n");
  const require = createRequire(resolve(root,"src/hardware-manager.js"));
  const events = new EventEmitter();
  const win = {
    isDestroyed:()=>false,
    webContents:{send:(channel,packet)=>events.emit(channel,packet)}
  };
  const silent = {log(){},warn(){},error(){}};
  // Advance the retry deterministically, keeping the manager's own logic.
  const module = {exports:{}};
  let now = 0;
  runInNewContext(load("src/hardware-manager.js"),{
    module, exports:module.exports, Buffer, console:silent,
    Date:class extends Date { static now() { return 100000+now; } },
    setTimeout:(run,delay)=>({run,delay}),clearTimeout(){},setInterval,clearInterval,
    require(id) {
      if (id==="serialport") return {SerialPort:Cable};
      if (id==="electron") return {BrowserWindow:{getAllWindows:()=>[win]}};
      if (["./scale-parser","./scale-options","./scale-tcp-port"].includes(id)) return require(id);
      return id.startsWith(".") ? {} : require(id);
    }
  },{filename:"hardware-manager.js"});
  const manager = new module.exports.HardwareManager();
  manager.setMainWindow(win);
  const hardware = {
    onUsbData(fn) {
      events.on("usb-data",fn);
      return ()=>events.off("usb-data",fn);
    },
    broadcastWeight:()=>manager.broadcastLastWeight()
  };
  const input = {value:"1",isConnected:true};
  let writes = 0;
  const sales = {quantity:{textOnChange(){}}};
  const page = {
    window:{electronAPI:{hardware}}, document:{activeElement:input}, console:silent,
    setTimeout,clearTimeout,
    PosnicPro:{
      sales, local:{get:()=>'{"hardware_weight_machine_enable":true}'},
      alert(kind) { if (kind==="error") throw new Error("Posnic rejected a weigh request"); }
    },
    $(el) {
      if (el!==input) return {text:()=>"false"};
      return {
        is:()=>true, closest:()=>({length:1,attr:()=>"touch_row_1"}),
        val(value) { input.value=value; writes++; }
      };
    }
  };
  const modules = "frontend/static/script/js/modules/js/";
  runInNewContext(load(modules+"weight-bridge.js"),page,{filename:"weight-bridge.js"});
  const source = load(modules+"sales.js");
  const start = source.indexOf("PosnicPro.sales.readWeightFromMachine = async function");
  const end = source.indexOf("\n};",start);
  if (start<0 || end<0) throw new Error("Unsupported sales handler. Check the Posnic revision.");
  runInNewContext(source.slice(start,end+3),page,{filename:"sales.js"});
  const rows = [];
  let retired, retryAt, failure;
  try {
    if (!(await manager.connectPort("COM7")).success) throw new Error("Mock port did not open");
    for (const {ms,action,frame,grams} of cartInputs().steps) {
      now = ms;
      switch (action) {
        case "disconnect":
          retired = manager.currentPort;
          retired.close();
          retryAt = ms + manager.reconnectTimer?.delay;
          break;
        case "retired": retired.send(frame); break;
        case "reconnect":
          if (ms!==retryAt || !manager.reconnectTimer) throw new Error("Unexpected retry time at "+ms+" ms");
          await manager.reconnectTimer.run();
          if (!manager.isConnected()) throw new Error("Retry failed");
          break;
        case "frame": manager.currentPort.send(frame); break;
        case "type": input.value = (grams/1000).toFixed(3); break;
        case "weigh":
          if (frame) manager.currentPort.send(frame);
          // A read can stay pending across several subsequent events.
          sales.readWeightFromMachine().catch(error=>{ failure=error; });
          break;
        default: throw new Error("Unknown checkout action");
      }
      await drain();
      if (failure) throw failure;
      if (!/^\d+(?:\.\d{1,3})?$/.test(input.value)) throw new Error("Expected kg to three decimals");
      rows.push({ms,grams:Math.round(Number(input.value)*1000),writes});
    }
    if (events.listenerCount("usb-data")) throw new Error("A scale read is still pending");
    return rows;
  } finally {
    await manager.disconnectPort();
    events.removeAllListeners();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])) {
  try {
    const [path,flag,...extra] = process.argv.slice(2);
    if (!path || path.startsWith("--") || (flag!==undefined && flag!=="--observations") || extra.length) {
      throw new Error("Pass a trusted Posnic/POS source directory and optionally --observations");
    }
    const rows = await posnicCart(path);
    if (flag) console.log(JSON.stringify(rows,null,2));
    else {
      const check = compareCart(rows);
      console.log(check.passed+"/"+check.total+" cart snapshots matched (simulated, quantities and writes only).");
      for (const {pass,step,actual,differences} of check.results) {
        if (!pass) console.log(step.ms+" ms · "+step.action+" · "+differences.map(
          key=>key+" expected "+step[key]+", got "+actual[key]).join(" · "));
      }
      if (!check.ok) process.exitCode = 1;
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
