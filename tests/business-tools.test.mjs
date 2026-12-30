import test from "node:test";import assert from "node:assert/strict";
import {defaultBusiness,validateBusinessProfile,validateReplies,validBusinessLabel,sharedBusinessQuery,saveLabelQuery,listLabelsQuery} from "../lib/business-tools.ts";
test("profile off by default and optional sharing requires business name",()=>{
 assert.deepEqual(validateBusinessProfile(defaultBusiness),{enabled:false,name:"",category:"",description:"",hours:""});
 assert.equal(validateBusinessProfile({...defaultBusiness,enabled:true}),null);
 assert.equal(validateBusinessProfile({...defaultBusiness,description:"a".repeat(501)}),null);
 assert.equal(validateBusinessProfile({...defaultBusiness,enabled:true,name:" Store "}).name,"Store");
});
test("quick reply validation bounds content and unique titles",()=>{
 assert.deepEqual(validateReplies([{title:" Hours ",text:" Hello "}]),[{title:"Hours",text:"Hello"}]);
 assert.equal(validateReplies([{title:"Hours",text:"a"},{title:"hours",text:"b"}]),null);
 assert.equal(validateReplies([{title:"Hours",text:""}]),null);
 assert.equal(validateReplies(Array.from({length:21},(_,i)=>({title:String(i),text:"a"}))),null);
 assert.equal(validateReplies([{title:"Hours",text:"x".repeat(1501)}]),null);
});
test("workflow labels are strictly whitelisted",()=>{
 assert.ok(validBusinessLabel("follow-up"));assert.equal(validBusinessLabel("paid"),false);assert.equal(validBusinessLabel("__proto__"),false);
});
test("scoped SQL has owner boundaries and block checks",()=>{
 assert.match(sharedBusinessQuery,/"userId"=\$2 AND enabled=true/);assert.match(sharedBusinessQuery,/blocked_users/);
 assert.match(saveLabelQuery,/ON CONFLICT \("userId","partnerId"\)/);assert.match(saveLabelQuery,/blocked_users/);
 assert.match(listLabelsQuery,/l\."userId"=\$1/);
});
