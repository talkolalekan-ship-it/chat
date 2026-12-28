import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";
import {TextOutbox} from "../lib/text-outbox.ts";
import {browserOutboxStore as store} from "../lib/text-outbox-storage.ts";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn){for(let i=0;i<100;i++){if(await fn())return;await sleep(10)}throw Error("Timed out")}
function tab(accountId,send){
 let state;
 const outbox=new TextOutbox({accountId,store,send,online:false,publish:s=>state=s,onConfirmed:()=>{}});
 return {outbox,view:()=>state};
}
async function seed(account,send){
 const a=tab(account,send);await a.outbox.initialize();await a.outbox.setDurable(true);
 assert(a.outbox.enqueue({threadKey:"direct:synthetic",body:"synthetic pending message"}));
 await until(async()=>(await store.load(account)).items.length===1);
 return a;
}
test("transactional IndexedDB adapter: discard, reconnect and explicit stale retry",async()=>{
 let calls=0;const send=async()=>{calls++;throw Error("should not send")};
 const a=await seed("discard",send),b=tab("discard",send);await b.outbox.initialize();
 const id=b.view().items[0].intentId;
 assert(await a.outbox.cancel(id));
 await b.outbox.retry(id);b.outbox.setOnline(true);
 await until(()=>b.view().items.length===0);assert.equal(calls,0);
});
test("transactional IndexedDB adapter: competing claims admit only one sender; removal refuses active send",async()=>{
 let calls=0,release;const send=async item=>{calls++;await new Promise(r=>release=r);return {ok:true,saved:{id:12,createdAt:item.createdAt}}};
 const a=await seed("claim",send),b=tab("claim",send);await b.outbox.initialize();
 const id=b.view().items[0].intentId;
 a.outbox.setOnline(true);await until(()=>calls===1);
 assert.equal(await b.outbox.cancel(id),false);
 b.outbox.setOnline(true);await sleep(50);assert.equal(calls,1);
 release();await until(async()=>(await store.load("claim")).items.length===0);
 await b.outbox.refresh();await until(()=>b.view().items.length===0);
});
test("transactional IndexedDB adapter: clearing account storage removes saved items in stale tab",async()=>{
 let calls=0;const send=async()=>{calls++;throw Error("should not send")};
 const a=await seed("clear",send),b=tab("clear",send);await b.outbox.initialize();
 await a.outbox.setDurable(false);b.outbox.setOnline(true);
 await until(()=>b.view().items.length===0);assert.equal(calls,0);
});
test("transactional IndexedDB adapter: old interrupted attempts recover with same intent id",async()=>{
 const send=async item=>({ok:true,saved:{id:99,createdAt:item.createdAt}});
 const account="old";await seed(account,send);
 const id=(await store.load(account)).items[0].intentId;
 await store.edit(account,id,i=>({...i,status:"sending",attempted:true,attemptToken:"old",claimedAt:Date.now()-121000}));
 const seen=[];const b=tab(account,async item=>{seen.push(item.intentId);return send(item)});
 await b.outbox.initialize();assert.equal(b.view().items[0].status,"uncertain");
 b.outbox.setOnline(true);await until(()=>b.view().items.length===0);assert.deepEqual(seen,[id]);
});
