// Bundle the local named-export modules. Do not add external scripts or CDNs.
import {readFileSync, writeFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";
const read = path => readFileSync(new URL("../"+path,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const modules = [
  "src/scale.mjs", "src/replay.mjs", "src/cases.mjs", "src/serial.mjs",
  "src/pricing.mjs", "src/barcode.mjs", "src/cart.mjs", "src/bench.mjs", "src/report.mjs", "web/lab.mjs", "web/plot.mjs", "web/controls.mjs",
  "web/comparison.mjs", "web/device.mjs", "web/bench.mjs", "web/demo.mjs", "web/barcode.mjs"
];

// Keep typography local and include the font notice in each standalone file.
function embeddedFonts() {
  const notice = read("LICENSE")+"\n"+read("web/fonts/OFL.txt");
  if (notice.includes("*/") || /<\/style/i.test(notice)) throw new Error("Invalid license notice");
  return "/* "+notice+" */\n"+[400,700].map(weight => {
    const src = readFileSync(new URL("../web/fonts/Inter-"+weight+".woff",import.meta.url)).toString("base64");
    return "@font-face{font-family:Inter;src:url(data:font/woff;base64,"+src+
      ") format('woff');font-style:normal;font-weight:"+weight+";font-display:swap}";
  }).join("\n")+"\n";
}

export function build() {
  const code = modules.map(read).join("\n")
    .replace(/^import \{[^}]+\} from "\.\/[a-z]+\.mjs";$/gm,"")
    .replace(/^export /gm,"");
  const fixture = name => JSON.stringify(JSON.parse(read("examples/"+name+".json"))).replace(/</g,"\\u003c");
  const fixtures = "const negativeControl = "+fixture("wrong-unit.fail")+";\n"+
    "const unsafeExample = "+fixture("disconnect.unsafe")+";\n"+
    "const safeExample = "+fixture("disconnect.observed")+";\n";
  const script = '(() => {\n"use strict";\n'+fixtures+code+'\n})();';
  if (/<\/script/i.test(script) || /^import /m.test(script)) throw new Error("Unsupported embedded script");
  return read("web/shell.html").replace("<!-- DEMO -->", () => read("web/demo.html"))
    .replace("/* STYLES */",() => embeddedFonts()+["style","workspace","demo","barcode"].map(name=>read("web/"+name+".css")).join("\n"))
    .replace("/* SCRIPT */",() => script);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL("../TareBench.html",import.meta.url),build());
}
