import test from "node:test";
import assert from "node:assert/strict";
import {activityKind,receivedActivity} from "../lib/peer-activity.ts";
test("activity derives from recent input, never merely from a persisted draft",()=>{
 assert.equal(activityKind(-Infinity,false,10000,true),null);
 assert.equal(activityKind(7000,false,10000,true),"typing");
 assert.equal(activityKind(6000,false,10000,true),null);
});
test("recording uses actual active microphone phase, and hides when away/offline",()=>{
 assert.equal(activityKind(7000,true,10000,true),"recording");
 assert.equal(activityKind(7000,true,10000,false),null);
 assert.equal(activityKind(7000,false,10000,false),null);
});
test("peer activity has a bounded expiry even with clock drift",()=>{
 assert.deepEqual(receivedActivity(undefined,null,10000),{activity:null,activityExpiresInMs:0,typing:false});
 assert.deepEqual(receivedActivity(5500,"recording",10000),{activity:"recording",activityExpiresInMs:1500,typing:false});
 assert.deepEqual(receivedActivity(4000,"typing",10000),{activity:null,activityExpiresInMs:0,typing:false});
 assert.deepEqual(receivedActivity(11000,"typing",10000),{activity:"typing",activityExpiresInMs:6000,typing:true});
});
test("dark-mode text and action color tokens have at least AA contrast against worst-case bubble surface",()=>{
 const lum=(hex)=>{const rgb=hex.match(/.{2}/g).map(c=>parseInt(c,16)/255).map(c=>c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4));return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722};
 const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
 for(const color of ["f3fff7","c5d8cd","a4f1c5","8bd9ff"])for(const bg of ["101c17","182b22","24533d","213d30"])assert.ok(ratio(color,bg)>=4.5,color+" on "+bg);
});
