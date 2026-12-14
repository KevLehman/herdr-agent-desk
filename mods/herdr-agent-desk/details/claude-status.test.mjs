import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

test('Claude forwards status unchanged and saves usage and resets for local Herdr IDs', t=>{
  const home=mkdtempSync(join(tmpdir(),'herdr-status-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  mkdirSync(join(home,'.claude'));
  writeFileSync(join(home,'.claude/statusline.sh'),'#!/bin/sh\n/bin/cat\n',{mode:0o700});
  const input=JSON.stringify({session_id:'test',context_window:{used_percentage:31},rate_limits:{
    five_hour:{used_percentage:0,resets_at:1770000000},seven_day:{used_percentage:82,resets_at:1770100000}
  }})+'\n';
  for(const id of ['t9','t1n','t1a','t0','remote/t2']){
    const result=execFileSync(fileURLToPath(new URL('./claude-status.sh',import.meta.url)),{
      env:{...process.env,HERDR_APP_HOME:"",HOME:home,HC_TERMINAL_ID:id},input,encoding:'utf8'});
    assert.equal(result,input);
  }
  const dir=join(home,'.config/herdr-app/data/herdr-agent-desk');
  assert.deepEqual(readdirSync(dir).sort(),['t1n.json','t9.json']);
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'t1n.json'))),
    {session:'test',context:31,five:0,week:82,fiveReset:1770000000,weekReset:1770100000});
});

test('agent details reads lettered IDs only for the matching session',async()=>{
  const source=readFileSync(new URL('./main.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace('export default class','class');
  const snapshot=vm.runInNewContext(source+';snapshot',{WorkspaceStatus:class{},appHome:()=>'',home:()=>'',
    readTextFile:async path=>JSON.stringify(path.endsWith('t1n.json')?{session:'s',context:31}:{sessionId:path.endsWith('42.json')?'s':'other'})});
  assert.equal((await snapshot('t1n',42)).context,31);
  assert.equal((await snapshot('t1n',43)).context,undefined);
});

test('agent details shows reported context, not cumulative input',()=>{
  const source=readFileSync(new URL('./main.js',import.meta.url),'utf8').replace(/^import .*;$/gm,'').replace('export default class','class');
  const labels=[];
  function element(){
    const el=new Proxy({}, {get:(_,key)=>(a,b)=>{
      if(key==='child' && typeof a==='string') labels.push(a);
      if(key==='when' && a) b(el);
      return el;
    }});
    return el;
  }
  const View=vm.runInNewContext(source+';AgentDetails',{WorkspaceStatus:class{},inLayout:()=>false,div:element,h_flex:element,v_flex:element,
    props:()=>({}),checking:()=>false,theme:()=>({}),layout:()=>null,window:()=>null,focused:()=>({terminal:'t1n'}),
    panes:()=>[],agents:()=>[{address:'t1n',app:'claude-code'}],terminals:()=>[{address:'t1n',foreground:{pid:42}}]});
  const v=new View();
  v.init(null,{timer:{every(){}}});
  const cx={spawn(){}};
  v.render(cx);
  v.snapshot={used:300000,capacity:1000000,context:77};
  v.render(cx);
  assert.ok(labels.includes('77% ctx'),labels.join(' '));
});
