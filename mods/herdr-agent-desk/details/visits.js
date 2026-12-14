// Compare observations of the same branch. Do not count rewritten history or guess CI.
export async function visitDelta(old, current, git) {
  if (!old || old.root !== current.root || old.branch !== current.branch) return null;
  const from=old.ci?.state, to=current.ci?.state;
  if (old.number && old.number===current.number && from && to && from!==to) {
    return {text:'CI '+from+' → '+to,failed:to==='failed'};
  }
  const hash=/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
  if (old.branch==='HEAD' || old.head===current.head || !hash.test(old.head) || !hash.test(current.head)) return null;
  if ((await git(['merge-base','--is-ancestor',old.head,current.head])).code!==0) return null;
  const r=await git(['rev-list','--count',old.head+'..'+current.head]);
  const n=Number(r.stdout);
  return r.code===0 && Number.isSafeInteger(n) && n>0 ? {text:n+' new commit'+(n===1?'':'s')+' since last visit',failed:false} : null;
}
