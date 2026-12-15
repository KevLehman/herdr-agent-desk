// Agents in grouped or priority views; parents take their most urgent sub-agent's place.
// An idle agent can be marked unread (unread.js): it is drawn as done until it's opened again.
// While shared `names.hidden` is on, every name drawn is a made-up one (alias.js); the order and
// every comparison still use the real ones.
// Drawn as Herdr 0.1.19's sheet-side agents list: its heading ("Agents 12", "2 need you" when
// grouped), rows, marks, the persisted Idle section and helper folds (localStorage
// `helpers.folded`, defaulting to the layout's Helpers option), and its instant pin (pins.js).

import { div, image, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { agents, appHome, terminals, panes, focused, spaces, machines, run, exec, hc, theme, shared, setShared, setAgentOrder, openOverlay, closeOverlay, props, window, layout, layoutOptions, nextCommand, checking } from "herdr";
import { progress,spinner } from './restart-state.js';
import { badge } from "./pr-badge.js";
import Menu, { rows as menuRows } from "./menu.js";
import { KEY as UNREAD, marks, toggle } from "./unread.js";
import * as pins from "./pins.js";
import * as alias from "./alias.js";
import { terminalPanes } from "./terminal-panes.js";

const MOD = "herdr-agent-desk";
// How long a marked agent must be missing, its machine's layout readable, before its mark goes.
const GONE_MS = 10000;

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// The rail's » : back to the width the sidebar had, where Herdr 0.1.19's sidebar keeps it (per
// layout, `["sidebar.width", <layout>]`, else the layout it was cloned from, else the old key).
const expanded = (width) => typeof width === "number" && width >= 160;
const widthKey = (name = shared("layout")) => JSON.stringify(["sidebar.width", name]);
function expandSidebar() {
  const root = layout();
  const sidebar = find(root, "sidebar");
  if (!sidebar) return;
  const source = root?.cloned_from?.name;
  const width = [sidebar.size?.px, shared(widthKey()), source ? shared(widthKey(source)) : null, shared("sidebar.width")].find(expanded) ?? 268;
  run("layout.resize", { id: "sidebar", px: width });
}

// Agent address -> helpers folded (true) or shown (false), as the person last chose (as sheet-side).
// Read fresh each time: several copies of this mod share the store, and none may write over
// another's click.
function helperChoices() {
  try {
    const value = JSON.parse(localStorage.getItem("helpers.folded") ?? "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const saveHelperChoices = (choices) => localStorage.setItem("helpers.folded", JSON.stringify(choices));

// Drops what an agent puts before its title: a status glyph or spinner and the separator
// after it ("✦  Working", "⠋ - Thinking"), and Codex's blinking "[ ! ] " / "[ . ] " mark.
// Stops at an opening bracket or quote, so a title that starts with one ("[web] login") keeps it,
// and at an emoji ("🔴 login", "❤️ deploy"), except for known status marks.
const clean = (s) => (s ?? "").replace(/^(?:\[ [!.] \] |[✋⏳]\uFE0F?(?=\s)|(?!(?:\p{Emoji}\uFE0F|[#*]\u20E3))[^\p{L}\p{N}\p{Ps}\p{Pi}\p{Emoji_Presentation}])+/u, "").trim();

function leaf(path) { return (path || "").split(/[\\/]/).filter(Boolean).pop() || ""; }
function agentFolder(p,t) {return t?.foreground?.cwd || p?.cwd || t?.cwd;}
function repoName(out) {
  const [root,common]=(out||"").trimEnd().split(/\r?\n/);
  const parts=(common||"").split(/[\\/]/).filter(Boolean);
  return (parts.at(-1)===".git" && parts.at(-2)) || leaf(root);
}

function leadPanes(all) {
  const leads = new Map();
  for (const p of all) {
    if (!p.terminal) continue;
    const current = leads.get(p.tab);
    // First agent, else first focused terminal, else first terminal in the tab.
    if (!current || (!current.program?.agent && (p.program?.agent || (!current.focused && p.focused)))) leads.set(p.tab, p);
  }
  return leads;
}

function title(tab, l) {
  const prog = l?.program?.name;
  const live = clean(l?.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((l?.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== (l?.terminal ?? l?.address) && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== l?.program?.key;
  return (tab.name === prog || !tab.named) && telling ? live : tab.name;
}
const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
// A sub-agent without a pane isn't in agents(): its raw word, error counting as
// blocked. It's never done: it reports to its parent, and the parent's done is the news.
// A kept sub-agent (one with a pane) is in agents() too: it keeps its own status, done included.
const kidStatus = (k, listed) => {
  if (listed.has(k.address)) return listed.get(k.address);
  const s = k.status;
  return s === "error" ? "blocked" : s === "done" ? "idle" : s;
};
const SORTS = [
  { id: "priority", label: "Priority", icon: "clock" },
  { id: "grouped", label: "Grouped by space", icon: "layers" },
];
const sortOf = () => SORTS.find((s) => s.id === shared("agents.sort")) ?? SORTS[0];
const OLD_MS = 12 * 60 * 60 * 1000;
const SECTION = { 4: "Needs you", 3: "Done", 2: "Working", 1: "Idle", 0: "Old" };
const SECTION_STATUS = { 4: "blocked", 3: "done", 2: "working" };

function duration(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

// The agent's icon from the app's program table: a one-color glyph or a picture.
function icon(p, size, color) {
  if (!p?.icon) return null;
  return p.tint ? svg(p.icon).size(size).flex_none().text_color(color) : image(p.icon).w(size).h(size).flex_none();
}

export default class Agents {
  init(_props, cx) {
    if (props()?.sortMenu) return;
    // Opened by itself as a popup: a row's menu.
    if (props()?.menu) {
      this.other = new Menu();
      this.other.init(cx);
      return;
    }
    this.badges = new Map(); this.badgeKeys = new Map(); this.badgeJobs = 0;
    this.folded = new Set(["sec-0"]); // Old starts closed independently of Idle.
    // The Idle section starts folded and remembers whether it is open (as sheet-side).
    this.idleOpen = localStorage.getItem("idle.open") === "true";
    this.terminalsOpen = localStorage.getItem("terminals.open") !== "false";
    this.missing = {}; // marked agent -> since when it hasn't been listed
    // Each agent's last state and when it changed (ms), kept across restarts.
    try { this.changed = JSON.parse(localStorage.getItem("changed") ?? "{}"); } catch { this.changed = {}; }
    if (!this.changed || typeof this.changed !== "object" || Array.isArray(this.changed)) this.changed = {};
    try { this.pendingPins = JSON.parse(localStorage.getItem("pins") ?? "[]"); } catch { this.pendingPins = []; }
    if (!Array.isArray(this.pendingPins)) this.pendingPins = [];
    if (!this.pendingPins.length) localStorage.removeItem("pins");
    this.migratingPins = new Set();
    this.writingPins = new Set(); // addresses whose pin this copy is writing now: one write per row
    // Background work: not in a check, which would leave the loop and the timer stranded.
    if (checking()) return;
    cx.spawn(async (cx) => {
      for (;;) {
        this.command(await nextCommand());
        cx.notify();
      }
    });
    // The ages move on: redrawn only while the window shows and there are agents (as sheet-side).
    cx.timer.every(30000, (cx) => { if (window()?.visible && (agents().length || this.restarting?.size)) cx.notify(); });
  }

  // Herdr leaves "since" unchanged on a visit. Remember visits for idle agents
  // without resetting the age of an outstanding request for input.
  track(list, now) {
    let dirty = false;
    for (const a of list) {
      const s = a.status === "done" ? "idle" : a.status;
      const prev = this.changed[a.address];
      const visited = s === "idle" && a.focused && this.lastFocus !== a.address;
      const since = typeof a.since === "number" ? Math.min(a.since, now) : null;
      if (prev?.s === s && !visited && !(s === "idle" && since > prev.at) &&
          !(s === "blocked" && since && since !== prev.at)) continue;
      this.changed[a.address] = { s, at: visited ? now : since ?? now };
      dirty = true;
    }
    this.lastFocus = list.find(a => a.focused)?.address;
    if (!dirty) return;
    // Gone and old: the list alone is empty right after a start.
    const listed = new Set(list.map((a) => a.address));
    for (const [k, c] of Object.entries(this.changed)) if (!listed.has(k) && now - c.at > 30 * 86400000) delete this.changed[k];
    localStorage.setItem("changed", JSON.stringify(this.changed));
    // A helper fold outlives its agent only as long as the agent's age record does (as sheet-side).
    const choices = helperChoices();
    const stale = Object.keys(choices).filter((k) => !listed.has(k) && !(k in this.changed));
    if (stale.length) { for (const k of stale) delete choices[k]; saveHelperChoices(choices); }
  }

  // Keep offline pins until their terminal returns, and keep each pending until
  // core echoes the label so a failed write doesn't erase the old pin.
  migratePins(all) {
    const listed = new Map(all.filter((t) => t.state === "live").map((t) => [t.address, t]));
    const pending = this.pendingPins.filter((address) => {
      const terminal = listed.get(address);
      if (!terminal) return true;
      if (terminal.labels?.["herdr.pinned"]) return false;
      if (!this.migratingPins.has(address)) {
        this.migratingPins.add(address);
        run("terminal.pin", { terminal: address, pinned: true });
      }
      return true;
    });
    if (pending.length === this.pendingPins.length) return;
    this.pendingPins = pending;
    if (pending.length) localStorage.setItem("pins", JSON.stringify(pending));
    else localStorage.removeItem("pins");
  }

  // The pin requests (pins.js), from render(): writes those not written yet, one write per row at a
  // time, drops those that have served, and redraws when an instant look runs out. Each task first
  // waits `cx.sleep()`, out of the draw (see AGENTS.md).
  pinWork(all, raw, now, cx) {
    const asked = Object.entries(all);
    if (!asked.length) return;
    for (const [address, entry] of asked) {
      if (!entry || entry.accepted || this.writingPins.has(address)) continue;
      this.writingPins.add(address);
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        try {
          // A newer click while a write runs: that one is written next, so a slow pin can't
          // overwrite a later unpin.
          for (let next = pins.pending()[address]; next && !next.accepted; next = pins.pending()[address]) {
            let ok = false;
            try {
              const r = await hc(["label", address, `herdr.pinned=${next.pinned ? "1" : ""}`]);
              ok = r.code === 0;
            } catch {}
            const latest = pins.pending();
            if (latest[address]?.id !== next.id) continue;
            const rest = { ...latest };
            if (ok) rest[address] = { ...next, accepted: true };
            else delete rest[address];
            setShared(pins.KEY, rest);
            break;
          }
        } finally {
          this.writingPins.delete(address);
        }
        cx.notify();
      });
    }
    const done = pins.served(all, new Map(raw.map((a) => [a.address, a.pinned])), now);
    if (done.length && !this.cleaningPins) {
      this.cleaningPins = true;
      cx.spawn(async (cx) => {
        await cx.sleep(0);
        this.cleaningPins = false;
        const latest = pins.pending();
        const gone = new Set(pins.served(latest, new Map(agents().map((a) => [a.address, a.pinned]))));
        if (gone.size) setShared(pins.KEY, Object.fromEntries(Object.entries(latest).filter(([k]) => !gone.has(k))));
      });
    }
    const wake = pins.nextExpiry(all, now);
    if (wake !== null && wake !== this.pinWake) {
      this.pinWake = wake;
      cx.spawn(async (cx) => {
        await cx.sleep(Math.max(0, wake - Date.now()) + 20);
        cx.notify();
      });
    }
  }

  since(a) {
    return this.changed[a.address]?.at ?? 0;
  }

  // Key commands: "toggle" marks the agent being looked at unread, or read again.
  command(c) {
    if (c === "usage") return openOverlay({mod:MOD,kind:"dialog",width:760,height:560,props:{part:"usage"}});
    if (c !== "toggle") return;
    const a = agents().find((a) => a.focused);
    if (a) toggle(a.address);
  }

  menu(a) {
    openOverlay({ mod: MOD, kind: "popup", width: 210, height: 10 + 31 * menuRows(a.address).length, props: { menu: { address: a.address } } });
  }

  // The unread marks, less the ones that have served: the agent was opened again after the
  // focus had been elsewhere, it is no longer idle (it says for itself now), or it is gone.
  // A missing agent may only be unlisted while a layout loads: its mark waits.
  settle(list, now) {
    const all = marks();
    const by = new Map(list.map((a) => [a.address, a]));
    const at = focused()?.pane;
    let next = null;
    for (const [address, m] of Object.entries(all)) {
      const a = by.get(address);
      let keep = m;
      if (!a) {
        const machine = address.includes("/") ? address.split("/")[0] : null;
        const ready = machines().some((x) => x.name === machine && x.layout === "ready");
        // Only time with the layout readable counts.
        if (!ready) delete this.missing[address];
        else if (now - (this.missing[address] ??= now) >= GONE_MS) keep = null;
      } else {
        delete this.missing[address];
        if (a.status !== "idle" || (a.focused && m.left)) keep = null;
        else if (!m.left && !a.focused && at && at !== a.pane) keep = { left: true };
      }
      if (keep === m) continue;
      next ??= { ...all };
      if (keep) next[address] = keep;
      else { delete next[address]; delete this.missing[address]; }
    }
    if (next) setShared(UNREAD, next);
    return next ?? all;
  }

  rank(a) {
    return RANK[a.status] ?? 0;
  }

  sortMenu(t) {
    const on = sortOf().id;
    return v_flex()
      .w_full()
      .p(5)
      .bg(t.popover)
      .text_size(12.8)
      .child(div().px(8).pt(4).pb(6).text_size(11).text_color(t.dim).child("Sort agents"))
      .children(SORTS.map((s) => h_flex()
        .id(`sort-${s.id}`)
        .h(31)
        .px(8)
        .gap(9)
        .rounded(7)
        .items_center()
        .text_color(t.foreground)
        .hover((el) => el.bg(t.hover))
        .on_click(() => {
          setShared("agents.sort", s.id);
          closeOverlay(props().overlay);
        })
        .child(svg(`mods/workspace-chrome/${s.icon}.svg`).size(14).flex_none().text_color(t.muted))
        .child(div().flex_1().child(s.label))
        .when(s.id === on, (el) => el.child(svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.foreground)))));
  }

  peek(addr) {
    run("terminal.peek", { terminal: addr });
  }

  // Live sub-agents of `addr`, depth first, each with the tree lines in front of it.
  tree(children, addr, lead = []) {
    const kids = children.get(addr) || [];
    return kids.flatMap((k, i) => {
      const last = i === kids.length - 1;
      return [
        { t: k, lines: [...lead, last ? "└" : "├"] },
        ...this.tree(children, k.address, [...lead, last ? "" : "│"]),
      ];
    });
  }

  updateTasks(core, now, cx) {
    if (this.taskBusy) return;
    const local = core.filter(a => !a.address.includes("/") && ["codex","claude-code"].includes(a.app));
    const identity = list => JSON.stringify(list.map(a => [a.pane,a.address,a.app,a.status,a.since,clean(a.title)]));
    const key = identity(core);
    if (key === this.taskKey && now < this.taskRefresh) return;
    this.taskBusy = true;
    this.taskKey = key;
    this.taskRefresh = now + 60000;
    cx.spawn(async cx => {
      try {
        const r = await exec("/usr/bin/ruby",[appHome()+"/mods/herdr-agent-desk/agents/tasks.rb"],{timeout:8000});
        if (r.code || shared("names.hidden") || identity(agents()) !== key) return;
        const cards = JSON.parse(r.stdout), names = {}, requests = {};
        this.tasks = new Map();
        for (const a of local) {
          const card = cards[a.address];
          if (card?.name) names[a.pane] = card.name;
          if (card?.pr) requests[a.pane] = card.pr;
          if (card?.summary) this.tasks.set(a.pane,{since:a.since,summary:card.summary});
        }
        // Share session labels and PR links. Replies stay in this view's memory.
        const previous = shared("agent.pullRequests") || {};
        if (Object.keys(previous).length !== Object.keys(requests).length ||
          Object.entries(requests).some(([k,v])=>previous[k]?.pid!==v.pid || previous[k]?.url!==v.url)) {
          setShared("agent.pullRequests",requests);
        }
        const prior = shared("agent.taskNames") || {};
        if (Object.keys(prior).length !== Object.keys(names).length || Object.keys(names).some(k=>prior[k] !== names[k])) {
          setShared("agent.taskNames",names);
        }
      } catch { /* Keep Herdr's live titles if the local reader is unavailable. */ }
      finally { this.taskBusy = false; cx.notify(); }
    });
  }

  updateBadges(core, panel, terms, cx) {
    const active = new Set(), now = Date.now();
    const requests = shared("agent.pullRequests") || {};
    this.badgeKeys = new Map();
    for (const a of core) {
      const p = panel.get(a.pane), cwd = agentFolder(p,terms.get(a.address));
      if (!cwd) continue;
      const on = a.address.includes('/') ? a.address.split('/')[0] : null;
      const link = requests[a.pane];
      const url = !on && link && link.pid === terms.get(a.address)?.foreground?.pid ? link.url : null;
      const key = JSON.stringify([on,cwd,url]);
      this.badgeKeys.set(a.address,key);
      if (active.has(key)) continue;
      active.add(key);
      const prior = this.badges.get(key);
      if (prior?.next > now || this.badgeJobs >= 2) continue;
      const entry = {next:Infinity, value:prior?.value, project:prior?.project};
      this.badges.set(key,entry);
      this.badgeJobs++;
      cx.spawn(async cx => {
        const opts = {cwd,on,timeout:10000};
        try {
          const repo = await exec('git',['rev-parse','--show-toplevel','--path-format=absolute','--git-common-dir'],opts);
          entry.project = repo.code === 0 ? repoName(repo.stdout) : null;
          if (!entry.project || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/[1-9]\d*$/.test(url)) {entry.value=null;return;}
          cx.notify();
          const r = await exec('gh',['pr','view',url,'--json','number,state,url,statusCheckRollup'],opts);
          const pr = r.code === 0 ? JSON.parse(r.stdout) : null;
          entry.value = pr?.url?.toLowerCase() === url.toLowerCase() ? badge(pr) : null;
        } catch { entry.value = null; }
        finally { entry.next = Date.now()+90000; this.badgeJobs--; cx.notify(); }
      });
    }
    for (const key of this.badges.keys()) if (!active.has(key)) this.badges.delete(key);
  }

  prBadge(t, addr) {
    const b = !this.hidden && this.badges.get(this.badgeKeys.get(addr))?.value;
    if (!b) return div().w(0).h(0);
    return div().id('pr-ci-'+addr).flex_none().rounded(5).px(5).py(2).bg(t.surface).text_size(11).font_semibold().text_color(t.ansi1)
      .cursor_pointer().tooltip(b.tip).on_click((_e,cx) => {cx.stop_propagation(); exec('open',[b.url]).catch(()=>{});}).child(b.label);
  }

  subRow(t, s, shown, compact) {
    const k = s.t;
    const st = kidStatus(k, this.listed);
    const pic = icon(k.program, 14, t.foreground);
    const on = k.address === shown;
    return h_flex()
      .id(`sub-${k.address}`)
      .pl(28)
      .pr(8)
      .rounded(7)
      .h(26)
      .flex_none()
      .items_center()
      .when(on, (el) => el.bg(t.selected))
      .hover((s) => s.bg(t.hover))
      .cursor_pointer()
      .on_mouse_down("right", () => this.menu(k))
      .on_click(() => (this.listed.has(k.address) ? run("pane.focus", { terminal: k.address }) : this.peek(k.address)))
      .children(s.lines.map(l => div().self_start().mt(-4).w(9).h(17).mr(4).flex_none()
        .when(Boolean(l), el => el.border_l(1.5).border_color(t.input))
        .when(l === "└" || l === "├", el => el.border_b(1.5).rounded_bl(6))))
      .when(Boolean(pic), el => el.child(div().mr(8).child(pic)))
      .child(div().flex_1().truncate().text_color(on ? t.foreground : t.muted).child(this.hidden && (k.name || k.template) ? alias.label(k.name || k.template, k.program?.name) : k.name || k.template || k.program?.name || k.address))
      .when(!this.hidden && Boolean(this.badges.get(this.badgeKeys.get(k.address))?.value), el => el.child(this.prBadge(t,k.address)))
      .child(this.status(t, { status: st,address:k.address }, compact, st==="blocked" ? this.since(k) : null));
  }

  // Sheet-side's mark. compact: a ! for blocked where a header already says "Needs you".
  // Every other state sits in a 14 px slot: a spinner, an idle ring, a done dot.
  status(t, a, compact = false, since = null) {
    const restart=this.restarting?.get(a.address);
    if(restart){this.restartDrawn.add(a.address);return spinner(t,restart.label);}
    if (a.status === "blocked") return h_flex().h(20).px(6).gap(5).flex_none().items_center().rounded(6)
      .bg(t.surface).text_color(t.blocked).text_size(11).font_medium().tooltip("Waiting for your input")
      .child(div().size(6).rounded(3).bg(t.blocked))
      .child(since ? duration(Math.max(0,Date.now()-since)) : compact ? "!" : "Waiting");
    const slot = h_flex().w(14).flex_none().items_center().justify_center();
    if (a.status === "working") return slot.child(div().size(7).rounded_full().bg(t.working).tooltip("Working"));
    const dot = div().size(7).rounded_full();
    if (a.status === "idle") return slot.child(dot.border(1.5).border_color(t.idle ?? t.dim));
    return a.status === "done" ? slot.child(dot.bg(t.done)) : slot;
  }

  render(cx) {
    const t = theme();
    if (this.other) return this.other.render();
    if (props()?.sortMenu) return this.sortMenu(t);
    const collapsed = narrow();
    const sort = sortOf();
    // Hide names: read here, used by subRow() too.
    const hidden = this.hidden = shared("names.hidden") === true;
    const now = Date.now();
    // A pin or unpin just asked for shows at once (pins.js): the order, the Pinned group and the
    // buttons all go by it.
    const asked = pins.pending();
    const core = agents();
    if (!checking() && !hidden && window()?.visible !== false) this.updateTasks(core, now, cx);
    const taskNames = hidden ? {} : shared("agent.taskNames") || {};
    if (!checking()) this.pinWork(asked, core, now, cx);
    const raw = pins.drawn(core, asked, now);
    const unread = this.settle(raw, now);
    // A marked idle agent reads as done from here on: its dot, its section, its place.
    let list = raw.map((a) => (a.status === "idle" && unread[a.address] ? { ...a, status: "done", unread: true } : a));
    this.listed = new Map(list.map((a) => [a.address, a.status]));
    const all = terminals();
    this.restarting=new Map();
    this.restartDrawn=new Set();
    for(const term of all){
      const p=progress(term,now);if(p?.active)this.restarting.set(term.address,p);
    }
    const paneList=panes(), ownPane=new Map(paneList.map(p=>[p.pane,p])), terms=new Map(all.map(k=>[k.address,k]));
    if (!checking() && !hidden && !collapsed && window()?.visible !== false) this.updateBadges(core, ownPane, terms, cx);
    this.migratePins(all);
    const approvals=new Map();
    for(const q of shared("herdr-collab.approvals") || []){
      if(q.expires*1000>now && q.pid && q.pid===terms.get(q.source)?.foreground?.pid)
        approvals.set(q.source,(approvals.get(q.source)||0)+1);
    }
    const shown = focused()?.agent;
    this.track([...list,...all.filter(k=>k.parent && k.state==="live" && !this.listed.has(k.address)).map(k=>({address:k.address,status:kidStatus(k,this.listed)}))], now);
    // A kept sub-agent (one with a pane) is in agents() too: where a tree shows
    // it, it gets no row of its own, unless it's pinned.
    const children = new Map();
    for (const terminal of all) {
      if (!terminal.parent || terminal.state !== "live") continue;
      if (!children.has(terminal.parent)) children.set(terminal.parent, []);
      children.get(terminal.parent).push(terminal);
    }
    const trees = new Map(list.map(a => [a.address,this.tree(children,a.address)]));
    const nested = new Set(collapsed ? [] : list.flatMap(a => trees.get(a.address).map(s => s.t.address)));
    list = list.filter((a) => a.pinned || !nested.has(a.address));
    const tabCounts = new Map();
    for (const a of list) tabCounts.set(a.tab, (tabCounts.get(a.tab) ?? 0) + 1);
    const byPriority = sort.id === "priority";
    // A helper's done is its own row's news: it doesn't pull a working parent out of Working.
    const kidRank = (k) => { const s = kidStatus(k, this.listed); return RANK[s === "done" ? "idle" : s] ?? 0; };
    const urgency = new Map(list.map((a) => [a.address, Math.max(approvals.has(a.address) ? RANK.blocked : this.rank(a), ...trees.get(a.address).map((s) => approvals.has(s.t.address) ? RANK.blocked : kidRank(s.t)))]));
    const rankOf = (a) => {
      const rank = urgency.get(a.address) || RANK.idle;
      return byPriority && rank === RANK.idle && a.status === "idle" && !a.pinned && !a.focused &&
        now - this.since(a) >= OLD_MS ? 0 : rank;
    };
    if (byPriority) list = [...list].sort((x, y) => rankOf(y) - rankOf(x) || this.since(y) - this.since(x) || y.seq - x.seq);
    const pinned = list.filter((a) => a.pinned);
    const rest = list.filter((a) => !a.pinned);
    list = [...pinned, ...rest];
    setAgentOrder(list.map((a) => a.address));

    // Helper folds, as the person chose them (localStorage `helpers.folded`). Until they choose, the
    // layout's Helpers option decides; a helper that needs you always shows (as sheet-side).
    const choices = helperChoices();
    const foldedDefault = layoutOptions().helpers === "folded";
    const helpersOf = (a, subs) => {
      const forced = subs.some((s) => approvals.has(s.t.address) || kidStatus(s.t, this.listed) === "blocked");
      return { forced, folded: subs.length > 0 && (choices[a.address] ?? foldedDefault) && !forced };
    };
    const toggleHelpers = (a, folded) => (_e, cx) => {
      cx.stop_propagation();
      saveHelperChoices({ ...helperChoices(), [a.address]: !folded });
      cx.notify();
    };

    const withApproval = (row,addr) => {
      const n=approvals.get(addr);
      if(!n || collapsed)return [row];
      return [row,h_flex().id("approval-"+addr).h(28).ml(30).mr(6).mb(4).px(8).gap(6)
        .flex_none().items_center().rounded(6).bg(t.surface).text_size(12).text_color(t.blocked)
        .hover(s=>s.bg(t.hover)).cursor_pointer().tooltip("Review before sending")
        .on_click(()=>openOverlay({mod:"herdr-collab",kind:"dialog",width:540,height:420,
          props:{part:"approvals",source:addr}}))
        .child(div().size(6).rounded(3).bg(t.blocked))
        .child(div().flex_1().min_w(0).truncate().font_medium().child(n===1?"Review question":"Review "+n+" questions"))
        .child(svg("mods/workspace-chrome/chevron-right.svg").size(13))];
    };
    const withKids = (a, i) => {
      const subs = collapsed ? [] : trees.get(a.address);
      const helpers = helpersOf(a, subs);
      const r = row(a, i, subs, helpers);
      const parent=withApproval(r,a.address);
      if (helpers.folded) return parent;
      return [...parent, ...subs.flatMap(s=>withApproval(this.subRow(t,s,shown,byPriority),s.t.address))];
    };

    // The fold chevron; folded, the count too, colored by the most urgent one. Forced open by a
    // blocked helper, it is only a sign.
    const fold = (a, subs, { folded, forced }) => {
      const sts = subs.map((s) => kidStatus(s.t, this.listed));
      const top = sts.reduce((m, s) => ((RANK[s] ?? 0) > (RANK[m] ?? 0) ? s : m), null);
      return h_flex()
        .id(`fold-${a.address}`)
        .gap(2)
        .flex_none()
        .items_center()
        .text_size(11.5)
        .text_color(folded ? (t[top] ?? t.dim) : t.dim)
        .when(!forced, (el) => el
          .h(18)
          .px(3)
          .rounded(4)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .tooltip(folded ? "Show helpers" : "Hide helpers")
          .on_click(toggleHelpers(a, folded)))
        .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none())
        .when(folded, (el) => el.child(String(subs.length)));
    };

    // Read the pane snapshot once: every host read copies the whole list into JS.
    const project = a => this.badges.get(this.badgeKeys.get(a.address))?.project || leaf(agentFolder(ownPane.get(a.pane),terms.get(a.address))) || a.space_name || "";
    const leads = leadPanes(paneList);
    const tabs = new Map(spaces().flatMap(s => s.tabs).map(tab => [tab.id, tab]));
    const labels = new Map(list.map(a => {
      const tab = tabs.get(a.tab);
      const many = tabCounts.get(a.tab) > 1;
      const manual = !many && tab?.named && tab.name !== a.program?.name;
      const name = a.pane_name || (manual && tab.name) || taskNames[a.pane];
      if (name) return [a.address,name];
      return [a.address, tab ? title(many ? { ...tab, named: false } : tab, many ? a : leads.get(a.tab)) : (a.title || a.program?.name || "")];
    }));
    const label = (a) => labels.get(a.address);
    const detail = new Map(list.map(a => [a.address, /^\d+$/.test(label(a)) ? null : label(a)]));
    const seen = {};
    for (const a of list) { const k = `${project(a)}\u0000${detail.get(a.address) ?? ""}`; seen[k] = (seen[k] ?? 0) + 1; }
    for (const a of list) {
      if (detail.get(a.address) == null && seen[`${project(a)}\u0000`] > 1) detail.set(a.address, label(a));
    }

    const row = (a, i, subs = [], helpers = { folded: false, forced: false }) => {
      const more = detail.get(a.address), repo = project(a);
      // An agent on another machine (`vps/t7`) says which.
      const machine = a.address.includes("/") ? a.address.split("/")[0] : null;
      if (collapsed) {
        // A fixed cell centered in the rail (as sheet-side): the rail is wider where window buttons sit above it.
        const where = hidden ? `${alias.project(repo)} · ${alias.label(a.tab_name || "", a.program?.name)}` : `${repo} · ${more || a.tab_name}`;
        return h_flex().flex_none().justify_center().child(h_flex()
          .id(`ag-${a.address}`)
          .w(36)
          .h(26)
          .px(1)
          .gap(3)
          .rounded(6)
          .flex_none()
          .items_center()
          .when(a.focused, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .tooltip(where)
          .on_click(() => run("pane.focus", { pane: a.pane }))
          .on_mouse_down("right", () => this.menu(a))
          .child(h_flex().flex_1().min_w(0).justify_end()
            .child(icon(a.program, 15, t.foreground) ?? div().text_color(a.focused ? t.foreground : t.muted).child(String(i + 1))))
          .child(this.status(t, a, true)));
      }
      const pic = icon(a.program, 15, a.status==="idle" && !a.focused ? t.dim : t.muted);
      const pane=ownPane.get(a.pane);
      const branch = hidden && pane?.branch ? alias.branch(pane.branch) : pane?.branch;
      const isPinned = a.pinned;
      const pin = div()
        .id(`pin-${a.address}`)
        .flex_none()
        .p(2)
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(isPinned ? "Unpin" : "Pin to the top")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          pins.toggle(a);
          // The row moves away from under the pointer, and no hover-out comes.
          this.hovered = null;
          cx.notify();
        })
        .child(svg(`mods/workspace-chrome/${isPinned ? "pin-off" : "pin"}.svg`).size(13));
      // Closing the pane ends the terminal. Offer it only for unpinned agents shown as idle.
      const closable = !isPinned && a.status === "idle" && Boolean(a.pane);
      const close = div()
        .id(`close-${a.address}`)
        .flex_none()
        .p(2)
        .rounded(4)
        .text_color(t.dim)
        .cursor_pointer()
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("Close")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          run("pane.close", { pane: a.pane });
          this.hovered = null;
          cx.notify();
        })
        .child(svg("mods/pane/close.svg").size(13));
      // The ring of an idle agent marks it unread; the dot of a marked one, read again.
      // A wider target than the dot, in the same room: the mark's 14 px slot.
      const dot = this.status(t, a, false, a.status==="blocked" ? this.since(a) : null);
      const mark = !this.restarting.has(a.address) && (a.unread || a.status === "idle")
        ? h_flex()
          .id(`mark-${a.address}`)
          .size(20)
          .mx(-3)
          .flex_none()
          .items_center()
          .justify_center()
          .rounded(10)
          .cursor_pointer()
          .hover((s) => s.bg(t.done + "40"))
          .tooltip(a.unread ? "Mark as read" : "Mark as unread")
          .on_click((_e, cx) => {
            cx.stop_propagation();
            toggle(a.address);
          })
          .child(dot)
        : dot;
      const task = more || a.program?.name || "Agent";
      const shownName = hidden ? alias.label(task, a.program?.name) : task;
      const shownRepo = hidden ? alias.project(repo) : repo;
      const shownMachine = hidden && machine ? alias.machine(machine) : machine;
      const card = !hidden && this.tasks?.get(a.pane);
      const summary = card && card.since === a.since && ["idle","done"].includes(a.status) ? card.summary : "";
      const showSummary = Boolean(summary && a.status === "done");
      const tip = [shownName, shownRepo, branch, shownMachine].filter(Boolean).join(" · ") + (summary ? "\n" + summary : "");
      return h_flex()
        .id(`ag-${a.address}`)
        .h(showSummary ? 66 : 49)
        .border_l(2).border_color(a.focused ? t.accent : "#00000000")
        .px(7)
        .gap(9)
        .rounded(8)
        .flex_none()
        .items_center()
        .when(a.focused, (el) => el.bg(t.selected))
        .when(!a.focused && a.status==="blocked",el=>el.bg(t.surface).border_color(t.blocked))
        .hover((s) => s.bg(t.hover))
        .cursor_pointer()
        .tooltip(tip)
        .on_hover((on, cx) => {
          if (on) this.hovered = a.address;
          else if (this.hovered === a.address) this.hovered = null;
          cx.notify();
        })
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .on_mouse_down("right", () => this.menu(a))
        // The icon folds the helpers too, unless one needs you.
        .when(Boolean(pic), el => el.child(div().id(`agent-fold-${a.address}`).flex_none()
          .when(subs.length > 0 && !helpers.forced, el => el.on_click(toggleHelpers(a, helpers.folded))).child(pic)))
        .child(v_flex().flex_1().min_w(0).gap(3)
          .child(div().min_w(0).truncate().text_size(13).font_medium().text_color(t.foreground)
            .when(a.focused || a.status==="blocked",el=>el.font_semibold()).child(shownName))
          .when(showSummary, el=>el.child(div().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(summary)))
          .child(h_flex().min_w(0).items_center().gap(5).text_size(11).text_color(t.muted)
            .child(div().min_w(0).truncate().font_medium().text_color(a.focused?t.accent:t.muted).child(shownRepo))
            .when(Boolean(branch), el => el
              .child(svg("mods/workspace-chrome/git-branch.svg").size(11).flex_none().text_color(t.dim))
              .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(branch)))
            .when(Boolean(shownMachine), el => el.child(div().truncate().child(shownMachine)))
            .when(!hidden && Boolean(this.badges.get(this.badgeKeys.get(a.address))?.value), el => el.child(this.prBadge(t,a.address)))))
        .when(subs.length > 0, el => el.child(fold(a, subs, helpers)))
        .when(this.hovered === a.address, el => el.child(pin))
        .when(this.hovered === a.address && closable, el => el.child(close))
        .child(mark);
    };

    // Groups in list order: spaces (grouped) or priority sections. Agents of a
    // space are next to each other in agents(), so neighbours make a group.
    const groups = pinned.length ? [{ id: "pinned", label: "Pinned", status: null, members: pinned }] : [];
    for (const a of rest) {
      const r = rankOf(a);
      const id = byPriority ? `sec-${r}` : `sp-${a.space}`;
      if (groups.at(-1)?.id === id) groups.at(-1).members.push(a);
      else groups.push({ id, label: byPriority ? SECTION[r] : hidden ? alias.project(a.space_name || "") : a.space_name || "", status: byPriority ? SECTION_STATUS[r] : null, idle: byPriority && r === RANK.idle, members: [a] });
    }

    // A group's header, as sheet-side draws it; it folds the group. Folded, it says how many and the
    // most urgent state. The Idle section starts folded and remembers whether it is open.
    const isOpen = (g) => g.terminals ? this.terminalsOpen : g.idle ? this.idleOpen : !this.folded.has(g.id);
    const header = (g) => {
      const open = isOpen(g);
      const top = g.members.reduce((m, a) => ((RANK[a.status] ?? 0) > (RANK[m] ?? 0) ? a.status : m), null);
      return h_flex()
        .id(g.id)
        .mt(6)
        .h(27)
        .px(8)
        .gap(7)
        .flex_none()
        .items_center()
        .text_size(11.5)
        .text_color(g.idle ? t.muted : g.status === "blocked" ? t.blocked : t.muted)
        .when(Boolean(g.status), el => el.child(div().size(6).rounded(3).bg(t[g.status])))
        .child(div().font_semibold().truncate().child(g.label))
        .when(byPriority || !open || g.terminals, (el) => el.child(div().rounded(5).px(5).bg(t.surface).text_color(t.muted).child(String(g.members.length))))
        .rounded(7)
        .hover((s) => s.bg(t.hover))
        .cursor_pointer()
        .on_click((_e, cx) => {
          if (g.terminals) {
            this.terminalsOpen = !open;
            localStorage.setItem("terminals.open", String(!open));
          } else if (g.idle) {
            this.idleOpen = !open;
            localStorage.setItem("idle.open", String(this.idleOpen));
          } else if (open) this.folded.add(g.id);
          else this.folded.delete(g.id);
          cx.notify();
        })
        .child(div().flex_1())
        .when(!open && !byPriority && top && top !== "idle", (el) => el.child(this.status(t, { status: top }, true)))
        .child(svg(`mods/workspace-chrome/chevron-${open ? "down" : "right"}.svg`).size(13).flex_none().text_color(t.dim));
    };
    const rows = collapsed
      ? list.flatMap(withKids)
      : groups.flatMap((g) => [header(g), ...(isOpen(g) ? g.members.flatMap(withKids) : [])]);

    // Folded rows and the temporary shell don't have an agent row to host the spinner.
    for(const [addr,p] of this.restarting){
      if(this.restartDrawn.has(addr) || !paneList.some(k=>k.terminal===addr))continue;
      rows.unshift(h_flex().id('restart-gap-'+addr).h(28).px(6).gap(6).items_center()
        .when(collapsed,el=>el.justify_center()).child(spinner(t,p.label+' · '+addr))
        .when(!collapsed,el=>el.child(div().min_w(0).truncate().text_size(11).text_color(t.muted).child(p.label+' · '+addr))));
    }
    if (!collapsed) {
      const members = terminalPanes(paneList, terms, this.listed, nested, this.restarting);
      if (members.length) rows.push(header({id:"terminals", label:"Terminals", terminals:true, members}));
      if (this.terminalsOpen) for (const p of members) {
        const name = p.name || leaf(p.cwd) || p.program?.name || "Terminal";
        const label = hidden ? alias.project(name) : name;
        rows.push(h_flex().id("term-"+p.terminal).h(28).px(8).gap(7).items_center().flex_none().rounded(6)
          .when(p.focused, el=>el.bg(t.selected)).hover(s=>s.bg(t.hover)).cursor_pointer()
          .tooltip(hidden ? label : p.cwd || name).on_click(()=>run("pane.focus",{pane:p.pane}))
          .on_mouse_down("right",(_e,cx)=>{cx.stop_propagation();openOverlay({mod:"menu",kind:"popup",at:"pointer",width:220,height:260,props:{tab:"pane",target:{pane:p.pane,terminal:p.terminal}}});})
          .child(svg("mods/workspace-chrome/terminal.svg").size(14).flex_none().text_color(t.dim))
          .child(div().flex_1().min_w(0).truncate().child(label))
          .child(div().text_size(11).text_color(t.dim).child(p.terminal.split("/").pop())));
      }
    }
    // Sheet-side's heading: "Agents 12", and grouped by space (no "Needs you" group then), how many need you.
    const needs = byPriority ? 0 : raw.filter((a) => a.status === "blocked").length;
    const heading = h_flex()
      .h(30)
      .flex_none()
      .mx(8)
      .mt(3)
      .px(8)
      .items_center()
      .justify_between()
      .text_size(11.5)
      .font_medium()
      .text_color(t.foreground)
      .child(h_flex().gap(6).items_center().child("Agents")
        .when(raw.length > 0, (el) => el.child(div().rounded(5).px(6).py(1).bg(t.surface).text_color(t.muted).child(String(raw.length))))
        .when(needs > 0, (el) => el.child(div().text_color(t.blocked).child(`${needs} ${needs === 1 ? "needs" : "need"} you`))))
      .child(h_flex()
        .id("ag-sort")
        .size(26)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(7)
        .text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .cursor_pointer()
        .tooltip(`Sort agents: ${sort.label}`)
        .on_click(() => openOverlay({ mod: MOD, kind: "popup", width: 200, height: 140, props: { sortMenu: true } }))
        .child(svg(`mods/workspace-chrome/${sort.icon}.svg`).size(15).flex_none()));

    return v_flex()
      .size_full()
      .min_h(0)
      .text_size(13)
      .when(!collapsed, (el) => el.child(heading))
      .when(rows.length === 0 && !collapsed, (el) =>
        el.child(div().px(16).text_size(12).line_height("18px").text_color(t.dim)
          .tooltip("Older versions and agents inside tmux may not report it.")
          .child("Agents show up here once they report their status.")),
      )
      .child(v_flex().id("ag-list").flex_1().min_h(0).px(collapsed ? 0 : 8).overflow_y_scrollbar().mode("hover").children(rows))
      .when(collapsed, (el) =>
        el.child(h_flex().h(28).flex_none().items_center().justify_center()
          .child(div().id("collapse").text_color(t.dim).hover((s) => s.text_color(t.foreground)).tooltip("Expand sidebar")
            .on_click(expandSidebar).child("»"))),
      );
  }
}
