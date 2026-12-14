const kinds = {permission:"Approval", question:"Question", auth:"Sign in"};

export function pending(agents, terminals, hidden, names) {
  const byId = new Map(agents.map(a => [a.address,a]));
  const items = [];
  for (const t of terminals) {
    const a = byId.get(t.address), report = t.report || {};
    if (t.state !== "live" || (!a && !t.parent)) continue;
    const error = report.state === "error" || t.status === "error";
    if (!error && (t.status || a?.status) !== "blocked") continue;
    const manual = a?.tab_name && a.tab_name !== a.program?.name && !/^\d+$/.test(a.tab_name);
    const name = a?.pane_name || (manual && a.tab_name) || names?.[a?.pane] || a?.title || t.name || report.title;
    const label = a?.program?.name || t.program?.name || "Agent";
    const where = a ? a.space_name : "Helper of " + t.parent;
    items.push({
      address:t.address, command:a ? "agent.focus" : "terminal.peek",
      kind:error ? "Error" : kinds[report.kind] || "Needs you",
      title:hidden || !name ? label : name,
      detail:(hidden ? [label,t.address] : [where,t.address,report.msg]).filter(Boolean).join(" · "),
      since:a?.since || t.status_ms || 0
    });
  }
  return items.sort((a,b) => a.since - b.since);
}
