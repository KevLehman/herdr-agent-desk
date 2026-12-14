import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";

// Render the real mod with two agents sharing a space; collect the text it draws.
const source=readFileSync(new URL("./main.js",import.meta.url),"utf8").replace(/^import .*;$/gm,"").replace("export default class Toast","class Toast");
const agents=[
  {address:"t4",tab:"tab4",title:"Other task",program:{name:"Codex",key:"codex"}},
  {address:"t9",tab:"tab9",title:"⠹ Investigate failed build",program:{name:"Codex",key:"codex"}},
];
const tabs=agents.map(a=>({id:a.tab,name:"Codex",named:true}));
const banner={title:"dev needs you",body:"dev / Codex",level:"error",action:{name:"agent.focus",args:{terminal:"t9"}}};
function render(p,hidden=false,names={}) {
  const labels=[];
  function element() {
    const el=new Proxy({}, {get:(_,k)=>k==="child" ? v=>{if(typeof v==="string")labels.push(v);return el;}
      : k==="when" ? (ok,f)=>ok?f(el):el : ()=>el});
    return el;
  }
  vm.runInNewContext(source+";new Toast().render({});", {View:class {}, div:element,v_flex:element,h_flex:element,image:element,
    props:()=>p,theme:()=>({}),agents:()=>agents,spaces:()=>[{tabs}],terminals:()=>[],shared:k=>k==="names.hidden"?hidden:names});
  return labels;
}
assert.ok(render(banner).includes("Investigate failed build needs you"),"Use the reporting agent's title, not the space or the other agent");
assert.ok(render(banner).includes("dev / Codex"));
agents[1].pane="p9";
assert.ok(render(banner,false,{p9:"Build #23"}).includes("Build #23 needs you"));
tabs[1].name="Release review";
assert.ok(render(banner).includes("Release review needs you"));
assert.ok(!render(banner,true).includes("Release review needs you"));
assert.ok(render({...banner,title:"Codex finished",level:"info"}).includes("Codex finished"));
assert.ok(render({...banner,action:undefined}).includes("dev needs you"));
