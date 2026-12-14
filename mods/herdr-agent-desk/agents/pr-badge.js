// Keep healthy branches quiet. Only an open PR with finished, unsuccessful checks gets a badge.
const failed = new Set(['FAILURE','ERROR','CANCELLED','TIMED_OUT','ACTION_REQUIRED','STALE','STARTUP_FAILURE']);
export function badge(pr) {
  if (pr?.state !== 'OPEN' || !Number.isSafeInteger(pr.number) || pr.number < 1 ||
      !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(pr.url) || !pr.url.endsWith('/'+pr.number)) return null;
  const bad = (pr.statusCheckRollup || []).filter(c => failed.has(c.conclusion || c.state));
  if (!bad.length) return null;
  const check = bad[0], direct = check.detailsUrl || check.targetUrl || '';
  const link = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+(?:\/job\/\d+)?(?:[?#][^\s]*)?$/.test(direct);
  return {label:'#'+pr.number+' ✕ '+bad.length, url:link ? direct : pr.url+'/checks',
    tip:(check.name || check.context || 'Failed check')+' · '+(link ? 'Open failed check' : 'Open PR checks')};
}
