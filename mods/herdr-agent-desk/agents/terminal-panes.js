// Agent helpers may already appear under their parent even without their own agent status.
export function terminalPanes(panes, terms, agents, nested, restarting) {
  return panes.filter(p => p.terminal && terms.get(p.terminal)?.state === "live" &&
    !p.program?.agent && !agents.has(p.terminal) && !nested.has(p.terminal) && !restarting.has(p.terminal));
}
