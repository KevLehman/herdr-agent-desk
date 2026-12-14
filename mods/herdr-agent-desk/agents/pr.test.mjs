import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {badge} from "./pr-badge.js";

const read = file=>readFileSync(new URL(file,import.meta.url),"utf8")
  .replace(/^import .*;$/gm,"").replace("export default class","class");
const links={p1:{pid:10,url:"https://github.com/team/project/pull/17"},
             p2:{pid:20,url:"https://github.com/team/project/pull/45"}};
const shared=k=>k==="agent.pullRequests"?links:null;
const agents=[1,2,3].map(i=>({address:"t"+i,pane:"p"+i,app:"codex"}));
const panes=new Map(agents.map(a=>[a.pane,{cwd:"/project",branch:"shared"}]));
const terms=new Map(agents.map((a,i)=>[a.address,{foreground:{pid:(i+1)*10,cwd:"/project"}}]));
let branch=999;
const exec=async(cmd,args)=>{
  if(cmd==="git")return {code:0,stdout:args[0]==="remote"?"origin git@github.com:team/project.git (fetch)\n":"/project\n/project/.git\nhead\nshared\n"};
  const number=Number(args[2].split("/").at(-1))||branch;
  return {code:0,stdout:JSON.stringify({number,title:"Task",state:"OPEN",url:"https://github.com/team/project/pull/"+number,
    statusCheckRollup:[{conclusion:"FAILURE"}]})};
};
test("agents in the same checkout keep their own CI badges across branch switches",async()=>{
  const view=vm.runInNewContext(read("./main.js")+";new Agents()",{View:class{},shared,exec,badge});
  view.badgeJobs=0;view.badges=new Map();
  const update=async()=>{
    const jobs=[],cx={spawn:f=>jobs.push(f(cx)),notify(){}};
    view.updateBadges(agents,panes,terms,cx);
    await Promise.all(jobs);
    return agents.map(a=>view.badges.get(view.badgeKeys.get(a.address))?.value?.label);
  };
  const expected=["#17 ✕ 1","#45 ✕ 1",undefined];
  assert.deepEqual(await update(),expected);
  branch=777;
  for(const pane of panes.values())pane.branch="another";
  assert.deepEqual(await update(),expected);
  terms.get("t2").foreground.pid=84;
  assert.deepEqual(await update(),[expected[0],undefined,undefined]);
});
test("Agent details ignores the shared branch and leaves unlinked sessions blank",async()=>{
  const repository=vm.runInNewContext(read("../details/main.js")+";repository",{WorkspaceStatus:class{},exec,checks:()=>({})});
  assert.equal((await repository("/project",null,links.p1.url)).number,17);
  assert.equal((await repository("/project",null,links.p2.url)).number,45);
  assert.equal((await repository("/project",null,null)).number,undefined);
});
