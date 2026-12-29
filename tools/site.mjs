// Generate a static demo from a fixed list. No publishing or network calls.
import {readFileSync,writeFileSync,mkdirSync,readdirSync,lstatSync} from "node:fs";
import {resolve,join} from "node:path";
import {fileURLToPath} from "node:url";
import {build} from "./build.mjs";

const root = fileURLToPath(new URL("../",import.meta.url));
export function siteFiles() {
  const app = build();
  const links = '<div class="demoLinks"><a href="./TareBench-intro.mp4" target="_blank" rel="noopener">Watch the 32-second intro ↗</a>'+
    '<a href="./intro.txt" target="_blank" rel="noopener">Read transcript</a>'+
    '<a href="./TareBench.html" download>Download offline app ↓</a></div>';
  const index = app.replace("<body>",'<body data-entry="demo">')
    .replace('<p class="demoInfo">',links+'<p class="demoInfo">');
  if (!index.includes(links) || !index.includes('data-entry="demo"')) throw new Error("Check the demo template");
  return new Map([
    ["index.html",index],
    ["TareBench.html",app],
    ["TareBench-intro.mp4",readFileSync(join(root,"docs/TareBench-intro.mp4"))],
    ["intro.txt",readFileSync(join(root,"docs/intro.txt"))],
    ["LICENSE.txt",readFileSync(join(root,"LICENSE"),"utf8").replace(/\r\n/g,"\n")+
      "\nBundled Inter font subsets\n\n"+readFileSync(join(root,"web/fonts/OFL.txt"),"utf8").replace(/\r\n/g,"\n")]
  ]);
}

export function writeSite(directory = join(root,"dist")) {
  const files = siteFiles();
  mkdirSync(directory,{recursive:true});
  if (!lstatSync(directory).isDirectory()) throw new Error("Choose a regular directory");
  for (const name of readdirSync(directory)) {
    const info = lstatSync(join(directory,name));
    if (!files.has(name) || !info.isFile() || info.nlink !== 1)
      throw new Error("Unexpected content in the demo directory. Review it and build into an empty directory.");
  }
  for (const [name,content] of files) writeFileSync(join(directory,name),content);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeSite();
  console.log("Built the static demo in dist/. Open index.html to try it locally.");
}
