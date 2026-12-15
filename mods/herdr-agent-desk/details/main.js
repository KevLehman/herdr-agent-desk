import { inLayout } from "../integrations.js";
import { div } from 'gpui-kit';
import WorkspaceStatus from './status.js';
import { h_flex, v_flex } from 'gpui-base';
import { props, focused, panes, terminals, agents, layout, checking, theme, window, readTextFile, home, appHome, exec, terminalRows, openOverlay, shared } from 'herdr';
import { visitDelta } from './visits.js';
import { checks, footer } from './metrics.js';

const metric = n => typeof n === 'number' && Number.isFinite(n);
const percent = n => Math.round(n)+'%';
const short = n => n >= 1000000 ? +(n/1000000).toFixed(1)+'M' : n >= 1000 ? +(n/1000).toFixed(1)+'k' : String(n);
function screen(addr, provider) {
  if(!addr || !['codex','claude-code'].includes(provider)) return {};
  const total=terminalRows(addr,0,1)?.total;
  if(!total) return {};
  return footer((terminalRows(addr,Math.max(0,total-26),26)?.rows || []).map(r=>r.cells.map(c=>c.text || (c.wide?'':' ')).join('')), provider);
}
async function snapshot(address,pid) {
  if(!/^t[1-9][0-9bcdfghjkmnpqrstvwxyz]*$/.test(address) || !Number.isInteger(pid)) return {};
  const [state, session]=await Promise.all([readTextFile(appHome()+'/data/herdr-agent-desk/'+address+'.json'),readTextFile(home()+'/.claude/sessions/'+pid+'.json')]);
  if(!state || !session) return {};
  const data=JSON.parse(state);
  return data.session && data.session===JSON.parse(session).sessionId ? data : {};
}
async function repository(cwd,on,prUrl) {
  const opts={cwd,on,timeout:12000};
  const git=await exec('git',['rev-parse','--show-toplevel','--path-format=absolute','--git-common-dir','HEAD','--abbrev-ref','HEAD'],opts);
  if(git.code) return {note:/not a git repository/i.test(git.stderr)?'Not a Git repository':'Git unavailable'};
  const [root,common,head,branch]=git.stdout.trim().split('\n');
  const dirs=(common||'').split('/').filter(Boolean);
  const repo={name:dirs.at(-1)==='.git'?dirs.at(-2):root.split('/').pop(),root,head,branch};
  // Only a plain terminal follows the checkout. A session with no PR stays unlinked.
  if(prUrl===undefined) {
    if(!branch || branch==='HEAD') return {...repo,note:'Detached HEAD'};
    const rem=await exec('git',['remote','-v'],opts);
    if(!/(?:@|\/\/)github\.com[:/]/i.test(rem.stdout)) return {...repo,note:'No GitHub remote'};
  } else if(!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(prUrl)) {
    return {...repo,note:'No PR linked to this agent'};
  }
  let pr;
  try { pr=await exec('gh',['pr','view',...(prUrl?[prUrl]:[]),'--json','number,title,url,state,isDraft,statusCheckRollup'],opts); }
  catch {pr={code:1,stderr:''};}
  if(pr.code && prUrl) return {...repo,url:prUrl,note:'#'+prUrl.split('/').pop()+' · Lookup unavailable'};
  if(pr.code) return {...repo,note:/no pull requests? found|no open pull requests?/i.test(pr.stderr)?'No PR for this branch':/auth login|authenticate|not logged/i.test(pr.stderr)?'GitHub sign-in needed':'PR lookup unavailable'};
  const p=JSON.parse(pr.stdout);
  if(prUrl && p.url?.toLowerCase()!==prUrl.toLowerCase()) return {...repo,note:'PR lookup mismatch'};
  return {...repo,number:p.number,pr:'#'+p.number+' · '+p.title, state:p.isDraft&&p.state==='OPEN'?'Draft':p.state,
    url:/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(p.url)?p.url:null,ci:checks(p.statusCheckRollup || [])};
}
async function reviewStatus(addr) {
  if(!/^t[1-9][0-9bcdfghjkmnpqrstvwxyz]*$/.test(addr))return null;
  try {return JSON.parse(await readTextFile(appHome()+'/data/herdr-collab/'+addr+'.json'));} catch {return null;}
}

export default class AgentDetails extends WorkspaceStatus {
  init(_p,cx) {
    this.repos=new Map(); this.seen=new Map(); this.snapshot={}; this.nextSample=0;
    if(!checking()) cx.timer.every(3000, cx=>{
      if(this.id && window()?.visible!==false)cx.notify();
    });
  }
  render(cx) {
    const bar=props()?.part==="bar";
    const t=theme(), root=v_flex().size_full().px(10).py(6).gap(3).min_w(0).overflow_hidden().bg(t.chrome).border_t(1).border_color(t.border);
    if(checking())return bar?super.render():root;
    if(!bar && (layout()?.children?.find(c=>c.id==='sidebar')?.size?.px??300)<150) return root;
    const f=focused(), pane=panes().find(p=>p.pane===f?.pane), addr=f?.terminal || pane?.terminal;
    const term=addr && terminals().find(x=>x.address===addr), agent=addr && agents().find(a=>a.address===addr);
    const provider=agent?.app || pane?.app, cwd=term?.foreground?.cwd || pane?.cwd || f?.cwd;
    const on=addr?.includes('/')?addr.split('/')[0]:null, pid=term?.foreground?.pid;
    const id=JSON.stringify([addr,provider,pid]), now=Date.now();
    if(this.screenId!==id || now>=(this.screenAt || 0)){
      this.screenId=id;this.screenAt=now+3000;
      try{this.display=screen(addr,provider);}catch{this.display={};}
    }
    const live=this.display;
    const limits=[metric(live.fiveLeft)?'5h '+percent(live.fiveLeft)+' left':'',metric(live.weekLeft)?'Weekly '+percent(live.weekLeft)+' left':''].filter(Boolean).join(' · ');
    if(bar){
      const summary=provider==='codex'?[ [live.model,live.effort].filter(Boolean).join(' '),
        metric(live.context)?'Context '+percent(live.context)+' used':'',
        live.windowLabel?live.windowLabel+' window':'',limits ].filter(Boolean).join(' · '):'';
      return super.render(summary,pane?.branch);
    }
    if(this.id!==id){this.id=id;this.snapshot={};this.nextSample=0;}
    if(provider==='claude-code' && !on && now>=this.nextSample){
      this.nextSample=now+5000;
      cx.spawn(async cx=>{let s={}; try{s=await snapshot(addr,pid);}catch{} if(this.id===id && JSON.stringify(this.snapshot)!==JSON.stringify(s)){this.snapshot=s;cx.notify();}});
    }
    const link=agent?.pane && !on && !shared('names.hidden') && shared('agent.pullRequests')?.[agent.pane];
    const prUrl=agent || provider ? (link && link.pid===pid ? link.url : null) : undefined;
    const key=JSON.stringify([on,cwd,pane?.branch,prUrl===undefined?'terminal':prUrl]), visible=window()?.visible!==false;
    const visitKey=JSON.stringify([id,key]);
    let repo=this.repos.get(key);
    if(this.visit?.key!==visitKey){
      this.visit={key:visitKey,previous:this.seen.get(visitKey),delta:null,compared:false};
      if(repo && !repo.loading && this.visit.previous) repo.next=Math.min(repo.next,repo.at+15000);
    }
    const visit=this.visit;
    if(cwd && visible && (!repo || (!repo.loading && now>=repo.next))){
      if(this.repos.size>=24 && !repo)this.repos.delete(this.repos.keys().next().value);
      const item={...repo,loading:true}; this.repos.set(key,item);repo=item;
      cx.spawn(async cx=>{
        let data;try{data=await repository(cwd,on,prUrl);}catch{data={note:'Repository info unavailable'};}
        if(this.repos.get(key)!==item)return;
        const at=Date.now(); this.repos.set(key,{...data,at,next:at+90000});
        if(this.visit===visit && data.head){
          if(!visit.compared){
            visit.compared=true;
            visit.delta=await visitDelta(visit.previous,data,(args)=>exec('git',args,{cwd,on,timeout:4000})).catch(()=>null);
          }
          if(this.visit===visit){
            if(this.seen.size>=64 && !this.seen.has(visitKey)) this.seen.delete(this.seen.keys().next().value);
            this.seen.set(visitKey,data);
          }
        }else if(this.visit!==visit && this.visit?.key===visitKey){
          this.repos.get(key).next=at+15000;
        }
        cx.notify();
      });
    }
    // A shared checkout may already have a sample when this agent is first selected.
    if(!visit.previous && !this.seen.has(visitKey) && repo?.head)this.seen.set(visitKey,repo);
    const d={...this.display,...this.snapshot};
    // Claude's total_input_tokens is cumulative. Its percentage describes the current window.
    if(metric(this.snapshot.context)) d.tokens=d.capacity?short(d.capacity)+' window':'reported usage';
    const text=(value,color=t.foreground)=>div().min_w(0).truncate().text_size(12).text_color(color).child(String(value));
    const row=(label,value,color=t.foreground)=>h_flex().min_w(0).items_center().gap(7).child(div().w(45).flex_none().text_size(11).text_color(t.dim).child(label)).child(text(value,color));
    const status=agent?.status || pane?.status || '', label=status==='blocked'?'Needs you':status.charAt(0).toUpperCase()+status.slice(1);
    const peer = agent && !on && ['codex','claude-code'].includes(provider) && inLayout('herdr-collab');
    if (peer && (this.peerId!==id || now>=this.peerAt)) {
      if (this.peerId!==id) this.phase=null;
      this.peerId=id; this.peerAt=now+3000;
      cx.spawn(async cx=>{
        const job=await reviewStatus(addr);
        const phase=job?.pid===pid && job ? job.phase : null;
        if(this.peerId===id && this.phase!==phase){this.phase=phase;cx.notify();}
      });
    }
    const action = ({running:'Reviewing…',ready:'Findings',clear:'Reviewed',sent:'Recheck',error:'Review error',uncertain:'Check send'})[this.phase] || 'Peer review';
    root.child(h_flex().items_center().gap(5)
      .child(text('Agent details').font_semibold().flex_1())
      .when(Boolean(status),el=>el.child(div().size(6).rounded(3).bg(t[status] || t.dim)))
      .child(text(label,status==='blocked'?t.blocked:t.muted))
      .when(Boolean(peer),el=>el.child(div().id('peer-review').flex_none().rounded(5).px(6).py(2).bg(t.surface)
        .cursor_pointer().hover(s=>s.bg(t.hover)).tooltip('Peer review · You approve fixes')
        .on_click(()=>openOverlay({mod:'herdr-collab',kind:'dialog',width:610,height:490,props:{part:'review',address:addr}}))
        .child(text(action,this.phase==='ready'?t.blocked:t.accent)))));
    if(!addr)return root.child(text('Select an agent terminal',t.muted));
    if(visit.delta)root.child(text(visit.delta.text,visit.delta.failed?t.ansi1:t.muted).tooltip('Since last visit · '+visit.delta.text));
    const model=[d.model || agent?.program?.name || 'Terminal',d.effort].filter(Boolean).join(' · ');
    const ctx=metric(d.context)?percent(d.context)+' ctx':null;
    const size=d.tokens || d.windowLabel || (d.capacity?short(d.capacity):'');
    const ctxTip=[metric(d.context)?percent(d.context)+' context used':'Context not reported',metric(d.contextLeft)?percent(d.contextLeft)+' left':'',size].filter(Boolean).join(' · ');
    root.child(h_flex().min_w(0).items_center().gap(6)
      .child(text(model).font_medium().flex_1().tooltip(model))
      .when(Boolean(ctx || size),el=>el.child(text(ctx || size+' window',t.muted).flex_none().tooltip(ctxTip))));
    if(ctx)root.child(div().h(4).w_full().rounded(2).bg(t.border).flex_none().overflow_hidden()
      .child(div().h_full().rounded(2).bg(d.context>=85?t.blocked:t.accent).w(Math.min(100,Math.max(0,d.context))+'%')));
    const usage=[metric(d.five)?'5h '+percent(d.five):'',metric(d.week)?'7d '+percent(d.week):'',metric(d.cost)?'$'+d.cost.toFixed(2):''].filter(Boolean).join('  ·  ');
    if(usage)root.child(row('Usage',usage,t.muted));
    if(limits)root.child(row('Limits',limits,t.muted));
    root.child(div().h(1).flex_none().my(2).bg(t.border));
    if(repo?.name)root.child(row('Repo',repo.name)).child(row('Branch',repo.branch,t.muted));
    const pr=row('PR',repo?.pr || repo?.note || (cwd?'Checking…':'No folder'),repo?.url?t.accent:t.dim);
    if(repo?.pr)pr.tooltip(repo.state+' · '+repo.pr);
    if(repo?.url)pr.id('details-open-pr').cursor_pointer().on_click(()=>exec('open',[repo.url]).catch(()=>{}));
    root.child(pr);
    if(repo?.ci)root.child(row('Checks',repo.ci.text,repo.ci.state==='failed'?t.ansi1:t.muted).tooltip(repo.ci.text));
    return root;
  }
}
