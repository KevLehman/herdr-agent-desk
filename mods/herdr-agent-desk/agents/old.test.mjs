import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";

const source=readFileSync(new URL("./main.js",import.meta.url),"utf8")
  .replace(/^import .*;$/gm,"").replace("export default class Agents","class Agents");
const hours12=12*60*60*1000;

function sidebar() {
  const store=new Map([["idle.open","true"]]);
  const state={now:hours12*3,agents:[],terms:[],sort:"priority"};
  function element(){
    let id;
    const el=new Proxy({}, {get:(_,key)=>(a,b)=>{
      if(key==="id") { id=a; state.ids.push(id); }
      if(key==="child" && typeof a==="string") state.labels.push(a);
      if(key==="when" && a) b(el);
      if(key==="on_click") state.clicks[id]=a;
      return el;
    }});
    return el;
  }
  const Agents=vm.runInNewContext(source+";Agents",{
    View:class {},div:element,h_flex:element,v_flex:element,svg:element,
    localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
    Date:{now:()=>state.now},props:()=>null,checking:()=>true,theme:()=>({}),layout:()=>null,layoutOptions:()=>({}),
    agents:()=>state.agents,terminals:()=>state.terms,panes:()=>[],spaces:()=>[],focused:()=>({}),
    pins:{drawn:list=>list,pending:()=>({})},marks:()=>({}),alias:{label:()=>"Hidden",project:()=>"Hidden"},
    shared:k=>k==="agents.sort"?state.sort:state.shared?.[k],setShared:(k,v)=>state.shared[k]=v,
    appHome:()=>"/demo",exec:async()=>({code:0,stdout:JSON.stringify(state.cards)}),
    progress:()=>null,terminalPanes:()=>[],setAgentOrder:ids=>state.order=Array.from(ids),
  });
  state.restart=()=>{state.view=new Agents();state.view.init();};
  state.restart();
  state.render=()=>{state.labels=[];state.ids=[];state.clicks={};state.view.render({});};
  state.toggle=()=>{state.clicks["sec-0"]({}, {notify(){}});state.render();};
  return state;
}

test("Names respect manual labels and privacy. Only a matching Done row shows a reply",async()=>{
  const s=sidebar(), a={address:"t1",pane:"p1",app:"codex",status:"done",since:8};
  s.agents=[a]; s.shared={}; s.cards={t1:{name:"Fix tabs",summary:"All tests passed"}};
  let task;
  s.view.updateTasks(s.agents,s.now,{spawn:fn=>task=fn({notify(){}})});
  await task;
  s.render();
  assert.ok(s.labels.includes("Fix tabs") && s.labels.includes("All tests passed"));
  assert.doesNotMatch(JSON.stringify(s.shared),/tests passed/);
  s.shared["names.hidden"]=true; s.render();
  assert.doesNotMatch(s.labels.join(" "),/Fix tabs|tests passed/);
  s.shared["names.hidden"]=false;
  a.pane_name="Manual"; a.since++; s.render();
  assert.ok(s.labels.includes("Manual") && !s.labels.includes("All tests passed"));
});

test("Old folds independently of Idle at 12 hours, opens on click and resets on reload",()=>{
  const s=sidebar();
  s.agents=[{address:"t1",status:"idle",since:s.now-hours12+1},{address:"t2",status:"idle",since:s.now-hours12}];
  s.render();
  assert.ok(s.labels.includes("Old"));
  assert.ok(s.ids.includes("ag-t1"));
  assert.ok(!s.ids.includes("ag-t2"));
  s.toggle();
  assert.ok(s.ids.includes("ag-t2"));
  s.restart();s.render();
  assert.ok(!s.ids.includes("ag-t2"));
  s.now++;s.render();
  assert.ok(!s.ids.includes("ag-t1"));
  s.agents[1].focused=true;s.render();
  assert.ok(s.ids.includes("ag-t2"));
  s.agents[1].focused=false;s.restart();s.render();
  assert.ok(s.ids.includes("ag-t2"));
  assert.deepEqual(s.order,["t2","t1"]);
  s.now+=hours12;s.render();
  assert.ok(!s.ids.includes("ag-t2"));
  s.agents[1].since=s.now;s.render();
  assert.ok(s.ids.includes("ag-t2"));
  s.sort="grouped";s.render();
  assert.ok(!s.labels.includes("Old"));
  assert.ok(s.ids.includes("ag-t1"));
});

test("Old leaves pins, active helpers, unread results and new agents visible",()=>{
  const s=sidebar();
  s.agents=["idle","done","working","blocked","idle","idle"].map((status,i)=>({address:"t"+i,status,since:1}));
  s.agents[0].pinned=true;
  s.agents[5].since=null;
  s.terms=[{address:"t8",parent:"t4",status:"working",state:"live"}];
  s.render();
  assert.ok(!s.labels.includes("Old"));
  for(const a of s.agents) assert.ok(s.ids.includes("ag-"+a.address));
});

test("A slow task read cannot label a replacement agent",async()=>{
  const s=sidebar(), a={address:"t1",pane:"p1",app:"codex",status:"idle",since:1};
  s.agents=[a];s.cards={t1:{name:"Old task",summary:"Stale description"}};s.shared={};
  let task;
  s.view.updateTasks(s.agents,s.now,{spawn:fn=>task=fn({notify(){}})});
  s.agents=[{...a,address:"t2",since:2}];
  await task;
  assert.equal(s.shared["agent.taskNames"]?.p1,undefined);
  assert.equal(s.view.tasks?.get("p1"),undefined);
});

test("Approval belongs under the requesting process and never exposes its question",()=>{
  const s=sidebar();
  s.agents=[{address:"t1",pane:"p1",status:"working",since:s.now}];
  s.terms=[{address:"t1",foreground:{pid:21}}];
  s.shared={"herdr-collab.approvals":[{id:"a",source:"t1",pid:21,expires:s.now/1000+10}]};
  s.render();
  assert.ok(s.ids.indexOf("approval-t1")>s.ids.indexOf("ag-t1"));
  s.terms[0].foreground.pid=22;s.render();
  assert.ok(!s.ids.includes("approval-t1"));
});

test("A new title in the same idle pane invalidates the task cache after /clear",async()=>{
  const s=sidebar(), a={address:"t1",pane:"p1",app:"codex",status:"idle",since:1,title:"Old task | store"};
  s.agents=[a];s.shared={};
  let task;
  const refresh=async card=>{
    s.cards={t1:card};
    s.view.updateTasks(s.agents,s.now,{spawn:fn=>task=fn({notify(){}})});
    await task;
  };
  await refresh({name:"Old task",summary:"Old answer",pr:{pid:21,url:"https://github.com/org/store/pull/8"}});
  a.title="Codex";
  await refresh({});
  assert.equal(s.shared["agent.taskNames"].p1,undefined);
  assert.equal(s.shared["agent.pullRequests"].p1,undefined);
  assert.equal(s.view.tasks.get("p1"),undefined);
  a.title="New task | store";
  await refresh({name:"New task"});
  assert.equal(s.shared["agent.taskNames"].p1,"New task");
});
