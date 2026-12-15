import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=file=>readFileSync(new URL(file,import.meta.url),"utf8")
  .replace(/^import .*;$/gm,"").replace("export default class","class");
let starts=0;
class View {constructor(p){this.init?.(p,{})}}
const Usage=vm.runInNewContext(source("./main.js")+";Usage",{View});
Usage.prototype.init=()=>starts++;
vm.runInNewContext(source("../main.js")+";new Desk()",{
  View, Usage, Agents:null, Details:null, Toast:null, Inbox:null, props:()=>({part:"usage"})
});
assert.equal(starts,1,"Herdr initializes a View when it is constructed");
