import test from "node:test";
import assert from "node:assert/strict";
import {deletedPlaceholder,reconcileMessage,currentSearch,validMessageIds} from "../lib/message-reliability.ts";
test("deleted media metadata, replies and reactions are never returned",()=>{
 const value={id:1,body:"private",deleted:true,edited:true,attachmentUrl:"https://example.invalid/file",attachmentType:"image/png",attachmentName:"private.png",replyToId:2,reactions:[{emoji:"❤️"}]};
 const result=deletedPlaceholder(value);
 assert.equal(result.body,"This message was deleted");assert.equal(result.attachmentUrl,null);assert.equal(result.attachmentName,null);assert.equal(result.attachmentType,null);assert.equal(result.replyToId,null);assert.deepEqual(result.reactions,[]);assert.equal(value.body,"private");
});
test("a stale response cannot resurrect deleted content",()=>{const dead={id:20,body:"deleted",deleted:true,revision:"2026-12-28T20:00:01.000Z",read:true};assert.equal(reconcileMessage(dead,{id:20,body:"old",deleted:false,revision:null,read:false}),dead)});
test("later edits and acknowledged read state survive out-of-order reads",()=>{
 const prev={id:21,body:"new",deleted:false,revision:"2026-12-28T20:00:01.000Z",read:true};
 assert.equal(reconcileMessage(prev,{...prev,body:"old",revision:"2026-12-28T20:00:00.000Z",read:false}),prev);
 assert.equal(reconcileMessage(prev,{...prev,body:"newest",revision:"2026-12-28T20:00:02.000Z",read:false}).read,true);
});
test("search is invalidated across close, new query and A-B-A thread switches",()=>{const start={thread:1,request:2};assert(currentSearch(start,1,2,true));assert(!currentSearch(start,1,2,false));assert(!currentSearch(start,1,3,true));assert(!currentSearch(start,3,2,true));});
test("ack and reconciliation ID lists are bounded and numeric",()=>{assert(validMessageIds([1,120,2147483647]));for(const ids of [[],[0],[1.5],["1"],Array(121).fill(1),null])assert(!validMessageIds(ids))});
