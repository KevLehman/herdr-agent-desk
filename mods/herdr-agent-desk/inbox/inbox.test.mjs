import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import { pending } from "./inbox.js";
const agents = [{address:"t1h",pane_name:"Check build",space_name:"Repo",since:9}];
const live = {state:"live",status:"blocked"};
const terms = [
  {...live,address:"t1h",report:{kind:"permission",msg:"Write file?"}},
  {...live,address:"t2",parent:"t1h",report:{kind:"question"}},
  {...live,address:"t3",parent:"t1h",status:"error"},
  {...live,address:"t4",parent:"t1h",status:"done"},
  {...live,address:"t5",parent:"t1h",state:"exited"}
];
const rows = pending(agents,terms,false);
assert.deepEqual(rows.map(r=>r.kind),["Question","Error","Approval"]);
assert.equal(rows[0].command,"terminal.peek");
assert.equal(rows[2].command,"agent.focus");
assert.equal(rows[2].title,"Check build");
assert.doesNotMatch(JSON.stringify(pending(agents,terms,true)),/Check build|Repo|Write file/);
assert.equal(pending(agents,[{...terms[0],status:"idle"}]).length,0);
assert.equal(pending([{address:"t1h",pane:"p1"}],[terms[0]],false,{p1:"Task #55"})[0].title,"Task #55");

const source=readFileSync(new URL("./main.js",import.meta.url),"utf8")
  .replace(/^import .*;$/gm,"").replace("export default class","class");
for (const list of [[],terms]) {
  const labels=[];
  const el=new Proxy({}, {get:(_,key)=>(a,b)=>{
    if(key==="child" && typeof a==="string") labels.push(a);
    if(key==="when" && a) b(el);
    return el;
  }});
  vm.runInNewContext(source+";new Inbox().render()",{
    View:class {}, div:()=>el, svg:()=>el, h_flex:()=>el, theme:()=>({}), props:()=>({button:true}),
    pending, agents:()=>agents, terminals:()=>list, shared:()=>false
  });
  assert.deepEqual(labels,list.length ? ["Inbox","3"] : ["Inbox"]);
}
