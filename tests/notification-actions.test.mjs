import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import fs from "node:fs";
import {notificationInput,notificationMessageTag} from "../lib/notification-actions.ts";
const source=fs.readFileSync(new URL("../public/sw.js",import.meta.url),"utf8");
function harness(ok=true){
 const shown=[],posted=[],opened=[],requests=[],events={};
 const client={url:"https://chat.example/",focused:true,focus:async()=>{},postMessage:x=>posted.push(x)};
 const self={location:{origin:"https://chat.example"},registration:{showNotification:async(title,opts)=>shown.push({title,...opts}),getNotifications:async()=>[]},clients:{matchAll:async()=>[client],openWindow:async url=>opened.push(url)},addEventListener:(n,f)=>events[n]=f};
 vm.runInNewContext(source,{self,URL,URLSearchParams,fetch:async(url,options)=>{requests.push({url,options});return {ok}}});
 async function push(data){let p;events.push({data:{json:()=>data},waitUntil:x=>p=x});await p}
 async function click(action,notification){let p;events.notificationclick({action,notification:{...notification,close:()=>{}},waitUntil:x=>p=x});await p}
 return {shown,posted,opened,requests,push,click};
}
test("signed-in account and bounded message ID required",()=>{
 assert.deepEqual(notificationInput({accountId:"a",messageId:7,action:"read"}),{accountId:"a",messageId:7,action:"read"});
 for(const v of [null,{accountId:"a",messageId:0,action:"read"},{accountId:"a",messageId:7,action:"send"},{accountId:"",messageId:7,action:"mute"}])assert.equal(notificationInput(v),null);
 assert.deepEqual(notificationMessageTag("chat-group-9"),{id:9,group:true});
 assert.equal(notificationMessageTag("chat-call-2"),null);
});
test("generic direct notification supports explicit read, mute and reply",async()=>{
 const h=harness();await h.push({kind:"message",tag:"chat-message-7",accountId:"synthetic",messageId:7,title:"secret name",body:"private body"});
 const n=h.shown[0];assert.equal(n.title,"New message");assert(!n.body.includes("private"));
 assert.equal(n.actions.map(x=>x.action).join(","),"reply,read,mute");
 await h.click("read",n);assert.equal(h.requests.length,1);assert.deepEqual(JSON.parse(h.requests[0].options.body),{accountId:"synthetic",messageId:7,action:"read"});assert.equal(h.posted[0].type,"chat73-notification-updated");
 await h.click("mute",n);assert.equal(JSON.parse(h.requests[1].options.body).action,"mute");
 await h.click("reply",n);assert.equal(h.requests.length,2);assert.match(h.posted[2].route,/#notifyAccount=synthetic&notifyMessage=7&notifyReply=1$/);
});
test("group only supports reply; legacy and call payloads have no unsupported actions",async()=>{
 const h=harness();await h.push({kind:"group",tag:"chat-group-8",accountId:"a",messageId:8});assert.equal(h.shown[0].actions.map(x=>x.action).join(","),"reply");
 await h.push({kind:"call",tag:"chat-call-1",accountId:"a",messageId:8});assert(!h.shown[1].actions);
 await h.push({kind:"message",tag:"chat-message-9"});assert(!h.shown[2].actions);
});
test("failed explicit action opens dashboard with honest failure notice instead of sending or marking a different chat",async()=>{
 const h=harness(false);await h.push({kind:"message",tag:"chat-message-7",accountId:"a",messageId:7});await h.click("mute",h.shown[0]);assert.equal(h.requests.length,1);assert.match(h.posted[0].route,/#notifyAccount=a&notifyFailed=1$/);assert(!h.posted[0].route.includes("notifyMessage"));
});
