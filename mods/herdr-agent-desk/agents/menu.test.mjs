import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL(file,import.meta.url),'utf8')
  .replace(/^import .*;$/gm,'').replace('export default class','class').replace('export function','function');

let overlay;
let enabled = true;
const rows=vm.runInNewContext(read('./menu.js')+';rows',{
  inLayout:()=>enabled,pins:{drawn:a=>a},agents:()=>[{address:'t1h',app:'codex',status:'done'},{address:'remote/t1',app:'codex'}],
  marked:()=>false,openOverlay:p=>overlay=p
});
rows('t1h').find(r=>r.label==='Peer review…').act();
assert.equal(overlay.mod,'herdr-collab');
assert.equal(overlay.props.address,'t1h');
assert.ok(!rows('remote/t1').some(r=>r.label==='Peer review…'));
assert.equal(overlay.props.part,'review');
rows('t1h').find(r=>r.label==='Restart…').act();
assert.equal(overlay.mod,'herdr-sessions');
enabled=false;
assert.ok(!rows('t1h').some(r=>/Peer review|Restart/.test(r.label)));
