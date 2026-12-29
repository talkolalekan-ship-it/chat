import test from "node:test";
import assert from "node:assert/strict";
import {broadcastPlan} from "../lib/inbox-menu.ts";
test("broadcast uses only selected existing chats and unique intents",()=>{
 assert.deepEqual(broadcastPlan(["a","a","b"]," hello ",new Set(["a","b"]),0),{ids:["a","b"],body:"hello"});
 assert.equal(broadcastPlan(["a","outside"],"text",new Set(["a"]),0),null);
});
test("broadcast rejects blank body, recipient cap, and insufficient queue capacity",()=>{
 const targets=Array.from({length:11},(_,i)=>String(i));
 const allowed=new Set(targets);
 assert.equal(broadcastPlan(targets,"text",allowed,0),null);
 assert.equal(broadcastPlan(["0"],"  ",allowed,0),null);
 assert.equal(broadcastPlan(["0","1"],"text",allowed,199),null);
});
