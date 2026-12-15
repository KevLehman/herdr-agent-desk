import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, appHome, exec, checking, closeOverlay, props, openOverlay, run, shared, theme } from "herdr";
import { limits, resetText, contextText } from "./usage.js";

const providers = {codex:"Codex", "claude-code":"Claude"};
const label = (value,color,size=12) => div().truncate().text_color(color).text_size(size).child(value);

function meter(value,t,color) {
  return div().w_full().h(5).rounded(3).bg(t.border).overflow_hidden()
    .when(Number.isFinite(value),el=>el.child(div().h_full().rounded(3)
      .w(Math.min(100,Math.max(0,value))+"%").bg(value>=85 ? t.blocked : color)));
}

function card(app,rows,t,now) {
  const color = app==="codex" ? t.done : t.working;
  return v_flex().flex_1().min_w(0).rounded(9).bg(t.surface).p(12).gap(8)
    .child(h_flex().items_center().justify_between()
      .child(label(providers[app],color,14).font_semibold())
      .child(label(rows.length+" live",t.muted)))
    .children([["five","5 hours"],["week","Weekly"]].map(([key,name])=>{
      const reading=limits(rows,key,now);
      return v_flex().gap(4)
        .child(h_flex().justify_between()
          .child(label(name,t.foreground))
          .child(label(reading ? Math.round(reading.used)+"% used" : "Not reported",reading ? t.foreground : t.dim)))
        .child(meter(reading?.used,t,color))
        .child(label(reading ? resetText(reading.reset,now) : " ",t.muted,11));
    }));
}

export default class Usage {
  init(p,cx) {
    if (p?.button || checking()) return;
    this.refresh(cx);
    cx.timer.every(15000,cx=>this.refresh(cx));
  }

  refresh(cx) {
    if (this.busy) return;
    this.busy=true; cx.notify();
    cx.spawn(async cx=>{
      try {
        const r=await exec("/usr/bin/ruby",[appHome()+"/mods/herdr-agent-desk/usage/read.rb"],{timeout:10000});
        if (r.code) throw Error();
        this.data=JSON.parse(r.stdout);
        this.failed=false;
      } catch { this.failed=true; }
      finally { this.busy=false; cx.notify(); }
    });
  }

  render() {
    const t=theme(), p=props();
    if (p?.button) return h_flex().id("usage").size_full().gap(5).items_center().justify_center()
      .rounded(6).cursor_pointer().hover(s=>s.bg(t.hover)).tooltip("Context, rate limits and reset times")
      .child(svg("mods/workspace-chrome/clock.svg").size(13).flex_none().text_color(t.muted))
      .on_click(()=>openOverlay({mod:"herdr-agent-desk",kind:"dialog",width:760,height:560,props:{part:"usage"}}))
      .child(label("Usage",t.muted));
    const now=Math.floor(Date.now()/1000), hidden=shared("names.hidden");
    const names=hidden ? {} : shared("agent.taskNames") || {};
    const pids=new Map(terminals().map(t=>[t.address,t.foreground?.pid]));
    const list=agents().filter(a=>providers[a.app] && !a.address.includes("/")).map(a=>{
      const row=this.data?.[a.address], pid=pids.get(a.address);
      return {a,row:row && (!pid || pid===row.pid) ? row : {}};
    }).sort((x,y)=>(y.row.context ?? -1)-(x.row.context ?? -1));
    const status=this.failed ? "Refresh failed · readings may be stale" : !this.data ? "Reading usage…" : "Local agents · refreshes every 15s";
    const button=(id,title,action)=>div().id(id).rounded(5).px(9).py(5).bg(t.surface).cursor_pointer()
      .hover(s=>s.bg(t.hover)).on_click(action).child(label(title,t.foreground));
    return v_flex().id("dashboard").w_full().h(560).min_h(0).p(16).gap(12).bg(t.popover)
      .child(h_flex().items_center().gap(10).flex_none()
        .child(label("Usage dashboard",t.foreground,16).font_semibold())
        .child(label(status,this.failed ? t.blocked : t.muted,11).flex_1())
        .child(button("refresh",this.busy?"Checking…":"Refresh",(_,cx)=>this.refresh(cx)))
        .child(button("close","Close",()=>closeOverlay(p.overlay))))
      .child(h_flex().gap(12).flex_none().children(Object.keys(providers).map(app=>
        card(app,list.filter(x=>x.a.app===app).map(x=>x.row),t,now))))
      .child(h_flex().items_center().justify_between().flex_none()
        .child(label("Context used",t.foreground,13).font_semibold())
        .child(label("~ estimated from the last request",t.muted,11)))
      .child(v_flex().id("agents").flex_1().min_h(0).overflow_y_scrollbar().gap(3)
        .when(!list.length,el=>el.child(label("No local Codex or Claude agents are running.",t.muted)))
        .children(list.map(({a,row})=>{
          const color=a.app==="codex" ? t.done : t.working;
          const title=(!hidden && (a.pane_name || names[a.pane] || a.title || a.space_name)) || providers[a.app];
          const age=row.at ? Math.max(0,Math.floor((now-row.at)/60)) : null;
          const sampled=age===null ? "" : age<1 ? "now" : age<60 ? age+"m ago" : age<1440 ? Math.floor(age/60)+"h ago" : Math.floor(age/1440)+"d ago";
          const tip=row.capacity ? (row.tokens!=null ? row.tokens+" / " : "")+row.capacity+" token window" : "Open agent";
          return h_flex().id(a.address).h(38).flex_none().items_center().gap(9).px(8).rounded(6)
            .bg(a.focused ? t.selected : t.surface).cursor_pointer().hover(s=>s.bg(t.hover))
            .on_click(()=>{closeOverlay(p.overlay);run("agent.focus",{terminal:a.address});})
            .child(label(providers[a.app],color).w(48).flex_none())
            .child(label(a.address,t.muted,11).w(30).flex_none())
            .child(label(title,t.foreground,13).font_medium().flex_1().min_w(0).tooltip(title))
            .child(div().w(118).flex_none().tooltip(tip).child(meter(row.context,t,color)))
            .child(label(contextText(row),row.context>=85 ? t.blocked : t.foreground).w(104).flex_none().tooltip(tip))
            .child(label(sampled,t.muted,11).w(58).flex_none());
        })));
  }
}
