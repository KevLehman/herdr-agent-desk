import assert from "node:assert/strict";
import test from "node:test";
import {limits,resetText,contextText} from "./usage.js";

test("limits come from the newest provider reading, never the sum of agents",()=>{
  const rows=[{at:20,week:5,weekReset:6000},{at:10,week:3,five:0,fiveReset:4000},{at:30}];
  assert.deepEqual(limits(rows,"week",100),{used:5,reset:6000,at:20});
  assert.equal(limits(rows,"five",100).used,0);
  assert.equal(limits(rows,"five",4000),null);
  assert.equal(limits([],"week",100),null);
});
test("reset text counts down and handles unavailable times",()=>{
  assert.match(resetText(7300,100),/2h/);
  assert.match(resetText(160,100),/1m/);
  assert.equal(resetText(null,100),"Reset not reported");
});
test("context labels distinguish last input from window usage",()=>{
  assert.equal(contextText({context:0}),"0%");
  assert.equal(contextText({context:58.9,tokens:152176}),"~59%");
  assert.equal(contextText({input:85099}),"85k last input");
  assert.equal(contextText({}),"Not reported");
});
