import assert from "node:assert/strict";
import {terminalPanes} from "./terminal-panes.js";
const panes = ["shell", "editor", "agent", "launch", "helper", "restart", "ended", null].map(terminal => ({terminal}));
panes[3].program = {agent:true};
panes[1].app = "vim";
panes[2].app = "codex";
panes.push({terminal:"t7",app:"mole",program:{agent:false}});
const terms = new Map(panes.map(p => [p.terminal,{state:p.terminal==="ended"?"finished":"live"}]));
assert.deepEqual(terminalPanes(panes,terms,new Set(["agent"]),new Set(["helper"]),new Set(["restart"])).map(p=>p.terminal),["shell","editor","t7"]);
