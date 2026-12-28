import test from "node:test";
import assert from "node:assert/strict";
import {runRefresh,cancelRefresh,chatView} from "../lib/chat-view-client.ts";
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return {promise,resolve,reject}};
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test("burst refreshes coalesce and first conversation renders before follow-up",async()=>{
 const slot={current:null}, first=deferred(),second=deferred(),applied=[];let calls=0;
 const load=()=>++calls===1?first.promise:second.promise;
 const refresh=()=>runRefresh(slot,"direct:a",load,v=>applied.push(v),()=>assert.fail("unexpected error"),()=>{});
 const pending=refresh();for(let i=0;i<30;i++)assert.equal(refresh(),pending);
 assert.equal(calls,1);first.resolve("first");await tick();
 assert.deepEqual(applied,["first"]);assert.equal(calls,2);
 second.resolve("second");assert.equal(await pending,true);assert.deepEqual(applied,["first","second"]);assert.equal(slot.current,null);
});
test("conversation switch aborts old load even if transport ignores abort",async()=>{
 const slot={current:null},old=deferred();let signal;const applied=[];
 const slow=runRefresh(slot,"direct:a",c=>{signal=c.signal;return old.promise},v=>applied.push(v),()=>{},()=>{});
 const fast=runRefresh(slot,"group:1",async()=>"group",v=>applied.push(v),()=>{},()=>{});
 assert.equal(signal.aborted,true);assert.equal(await fast,true);old.resolve("private old thread");assert.equal(await slow,false);assert.deepEqual(applied,["group"]);
});
test("retry after failure, cancellation and independent inbox",async()=>{
 const thread={current:null},inbox={current:null},old=deferred();let errors=0,settled=0,applied=[];
 const slow=runRefresh(thread,"direct:a",()=>old.promise,v=>applied.push(v),()=>errors++,()=>settled++);
 const fast=runRefresh(inbox,"account",async()=>["contacts"],v=>applied.push(v),()=>{},()=>{});
 assert.equal(await fast,true);cancelRefresh(thread);old.reject(new Error("aborted"));assert.equal(await slow,false);assert.equal(errors,0);
 const retry=()=>runRefresh(thread,"direct:a",async()=>{if(errors===0)throw Error("network");return "success"},v=>applied.push(v),()=>errors++,()=>settled++);
 assert.equal(await retry(),false);assert.equal(errors,1);assert.equal(await retry(),true);assert.equal(settled,2);assert.deepEqual(applied,[["contacts"],"success"]);
});
test("private fetch uses no-store and the intended account",async(t)=>{
 t.mock.method(globalThis,"fetch",async(url,options)=>{
  assert.equal(url,"/api/chat-view");assert.equal(options.cache,"no-store");assert.equal(options.credentials,"same-origin");assert.deepEqual(JSON.parse(options.body),{accountId:"acct",view:"direct",partnerId:"a",visible:true});
  return new Response(JSON.stringify([{id:1}]),{status:200});
 });
 assert.deepEqual(await chatView("acct",{view:"direct",partnerId:"a",visible:true}),[{id:1}]);
});
