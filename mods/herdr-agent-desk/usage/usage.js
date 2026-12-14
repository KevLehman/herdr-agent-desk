export function limits(rows,key,now) {
  let latest = null;
  for (const row of rows) {
    const used = row[key], reset = row[key+"Reset"];
    if (!Number.isFinite(used) || (reset && reset<=now)) continue;
    if (!latest || row.at > latest.at) latest = {used,reset,at:row.at};
  }
  return latest;
}

export function resetText(reset,now) {
  if (!Number.isFinite(reset)) return "Reset not reported";
  const m = Math.ceil((reset-now)/60), h = Math.floor(m/60), d = Math.floor(h/24);
  const left = d ? d+"d "+h%24+"h" : h ? h+"h "+m%60+"m" : m+"m";
  const date = new Date(reset*1000), day = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"][date.getDay()];
  const time = date.getHours()+":"+String(date.getMinutes()).padStart(2,"0");
  return "Resets in "+left+" · "+day+" "+time;
}

export function contextText(row) {
  if (Number.isFinite(row.context)) return (row.tokens != null ? "~" : "")+Math.round(row.context)+"%";
  if (!Number.isFinite(row.input)) return "Not reported";
  return (row.input>=1000 ? Math.round(row.input/1000)+"k" : row.input)+" last input";
}
