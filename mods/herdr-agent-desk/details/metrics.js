export function checks(items = []) {
  const counts = {failed:0, pending:0, passed:0, skipped:0, unknown:0};
  for (const item of items) {
    const s = String(item.conclusion || item.state || item.status || '').toUpperCase();
    const key = ['FAILURE','ERROR','CANCELLED','TIMED_OUT','ACTION_REQUIRED','STALE','STARTUP_FAILURE'].includes(s) ? 'failed'
      : ['QUEUED','IN_PROGRESS','PENDING','WAITING','REQUESTED','EXPECTED'].includes(s) ? 'pending'
      : s === 'SUCCESS' ? 'passed' : ['NEUTRAL','SKIPPED'].includes(s) ? 'skipped' : 'unknown';
    counts[key]++;
  }
  const state=counts.failed?'failed':counts.pending?'pending':counts.unknown?null:counts.passed?'passed':null;
  return {state,text:Object.entries(counts).filter(([,n])=>n).map(([s,n])=>n+' '+s).join(' · ') || 'No checks reported',
    tone:counts.failed?'blocked':counts.pending?'accent':counts.unknown?'muted':counts.passed?'working':'muted'};
}

// Only recognize the bounded provider footer; never retain terminal lines.
export function footer(lines, provider) {
  const out = {};
  if (provider === 'claude-code') {
    const rows = lines.slice(-26).map(l=>l.match(/│\s*([^│]+?)\s*│\s*$/u)?.[1] || '');
    const i = rows.findLastIndex(l=>/^(?:Opus|Sonnet|Haiku)\b/i.test(l) && /(?:⚙|\bhide\b|\bshow\b)/u.test(l));
    if (i < 0) return out;
    const head = rows[i].match(/^(?:Opus|Sonnet|Haiku)(?:\s+[\d.]+)?/i);
    out.model=head?.[0];
    for (const l of rows.slice(i+1,i+11)) {
      const effort=l.match(/^effort\s+[▮▯\s]*(\w+)/u);
      if(effort) out.effort=effort[1];
      const ctx=l.match(/^ctx\s+[▰▱\s]*(\d+)%\s*([\d.kKmM]+\/[\d.kKmM]+)?/u);
      if(ctx){ out.context=Number(ctx[1]); out.tokens=ctx[2]; }
      for(const [label,key] of [['5h','five'],['7d','week']]){
        const m=l.match(new RegExp('(?:^|\\s)'+label+'\\s+[▰▱\\s]*(\\d+)%','u'));
        if(m) out[key]=Number(m[1]);
      }
      const price=l.match(/(?:^|·\s*)\$(\d+\.\d{2})$/);
      if(price)out.cost=Number(price[1]);
    }
  } else if(provider==='codex') {
    for(const raw of lines.slice(-7)){
      const l=raw.trim(), m=l.match(/^(GPT-[\w.-]+(?:\s+(?:Astra|Sol|Terra|Codex|Mini|Pro|Max))*|o[134](?:-mini)?)\s*(?:(minimal|low|medium|high|xhigh|max|ultra)\b)?(?=\s*(?:·|$))/i);
      if(!m) continue;
      out.model=m[1]; out.effort=m[2];
      for (const part of l.split('·').map(s=>s.trim())) {
        const ctx=part.match(/^Context\s+(\d+)%\s+(used|left|remaining)$/i) || part.match(/^(\d+)%\s+context\s+(used|left|remaining)$/i);
        if(ctx && Number(ctx[1])<=100) {
          if(ctx[2].toLowerCase()==='used') out.context=Number(ctx[1]);
          else { out.contextLeft=Number(ctx[1]); out.context ??= 100-out.contextLeft; }
        }
        const limit=part.match(/^(5h|5[- ]hour|weekly|7d)\s+(\d+)%\s+(left|remaining|used)$/i);
        if(limit && Number(limit[2])<=100) out[/^5/.test(limit[1])?'fiveLeft':'weekLeft']=limit[3].toLowerCase()==='used'?100-Number(limit[2]):Number(limit[2]);
        const size=part.match(/^(\d+(?:\.\d+)?[KMB]?)\s+window$/i);
        if(size) out.windowLabel=size[1];
      }
    }
  }
  return out;
}
