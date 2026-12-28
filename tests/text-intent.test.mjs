import test from "node:test";
import assert from "node:assert/strict";
import {textIntent,commitTextIntent} from "../lib/text-intent.ts";
import {randomUUID} from "node:crypto";
const direct={recipientId:"peer",groupId:null};
const group={recipientId:null,groupId:17};
function fixture(){
 const records=new Map(),notifications=[];let next=0;
 function run(sender,intent,deny=null){
  const key=intent?sender+":"+intent.id:undefined;
  return commitTextIntent(intent,{
   lookup:async()=>records.get(key),
   authorize:async()=>deny,
   insert:async()=>{if(key&&records.has(key))return undefined;const row={id:++next,createdAt:new Date(2026,0,1),clientIntentHash:intent?.hash??null};if(key)records.set(key,row);return row},
   notify:async(row)=>{notifications.push(row.id)}
  });
 }
 return {run,records,notifications};
}
test("concurrent retry yields one durable row and one notification",async()=>{
 const f=fixture(),intent=textIntent(randomUUID(),direct,"hello",null);
 const [one,two]=await Promise.all([f.run("sender",intent),f.run("sender",intent)]);
 assert.deepEqual(one.saved,two.saved);assert.equal([one,two].filter(r=>r.duplicate).length,1);assert.deepEqual(f.notifications,[1]);assert.equal(f.records.size,1);
});
test("response lost after commit: retry returns original row without fresh send",async()=>{
 const f=fixture(),intent=textIntent(randomUUID(),group,"hello",4);
 const first=await f.run("sender",intent);
 const replay=await f.run("sender",intent,"No membership");
 assert.deepEqual(first.saved,replay.saved);assert.equal(replay.duplicate,true);assert.equal(f.notifications.length,1);
});
test("same contents with distinct intent ids and distinct accounts are independent",async()=>{
 const f=fixture(),one=textIntent(randomUUID(),direct,"same",null),two=textIntent(randomUUID(),direct,"same",null);
 const records=await Promise.all([f.run("a",one),f.run("a",two),f.run("b",one),f.run("a",undefined),f.run("a",undefined)]);
 assert.equal(new Set(records.map(r=>r.saved.id)).size,5);assert.equal(f.notifications.length,5);
});
test("reuse for changed destination, body or reply is rejected, even after commit",async()=>{
 const f=fixture(),id=randomUUID();await f.run("a",textIntent(id,direct,"one",1));
 for(const intent of [textIntent(id,group,"one",1),textIntent(id,direct,"two",1),textIntent(id,direct,"one",2)]){
  assert.equal((await f.run("a",intent)).ok,false);
 }
 assert.equal(f.notifications.length,1);
});
test("blocked first attempt does not insert; UUID validation strict",async()=>{
 const f=fixture();assert.equal((await f.run("a",textIntent(randomUUID(),direct,"one",null),"Blocked")).ok,false);assert.equal(f.records.size,0);
 assert.throws(()=>textIntent("not-a-uuid",direct,"one",null));assert.equal(textIntent(undefined,direct,"old",null),undefined);
});
