import { svg,div } from 'gpui-kit';
const phases={checking:'Checking session',closing:'Closing agent',resuming:'Resuming session',reopened:'Reopened',attention:'Check result'};
export function progress(term,now=Date.now()){
  const match=/^(\d{13}):(\d+):(checking|closing|resuming|reopened|attention)$/.exec(term?.labels?.['agent-desk.restart'] || '');
  if(!match || term.address.includes('/'))return null;
  const age=now-Number(match[1]);if(age<0 || age>180000)return null;
  return {pid:Number(match[2]),label:phases[match[3]],active:['checking','closing','resuming'].includes(match[3])};
}
export function spinner(t,label){
  return div().size(14).flex_none().tooltip(label)
    .child(svg('mods/workspace-chrome/spinner.svg').size(12).text_color(t.accent).spin(900));
}
