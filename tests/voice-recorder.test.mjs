import {test} from "node:test";
import assert from "node:assert/strict";
import {VoiceRecorderController} from "../lib/voice-recorder.ts";
test("voice controller preview, actual MIME, retry, discard and late permission cleanup",async()=>{
 const descriptors=["navigator","MediaRecorder"].map(key=>[key,Object.getOwnPropertyDescriptor(globalThis,key)]);
 let stopped=0,mode="immediate",releasePermission;
 const stream={getTracks:()=>[{stop:()=>stopped++}]};
 class Recorder{
  static isTypeSupported(type){return type==="audio/mp4"}
  constructor(stream,options){this.mimeType=options.mimeType;this.state="inactive"}
  start(){this.state="recording"} pause(){this.state="paused"} resume(){this.state="recording"}
  stop(){this.state="inactive";queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(["voice"],{type:this.mimeType})});this.onstop?.()})}
 }
 Object.defineProperty(globalThis,"navigator",{configurable:true,value:{mediaDevices:{getUserMedia(){return mode==="pending"?new Promise(resolve=>releasePermission=resolve):Promise.resolve(stream)}}}});
 Object.defineProperty(globalThis,"MediaRecorder",{configurable:true,value:Recorder});
 try{
  const ctrl=new VoiceRecorderController(()=>{});let sends=0;
  await ctrl.start();assert.equal(ctrl.state.phase,"recording");
  ctrl.togglePause();assert.equal(ctrl.state.phase,"paused");ctrl.togglePause();
  ctrl.stop();await Promise.resolve();assert.equal(ctrl.state.phase,"preview");assert.equal(ctrl.state.file.name,"voice-note.m4a");assert.equal(sends,0);
  await ctrl.send(async()=>{sends++;throw Error("failed")});assert.equal(ctrl.state.phase,"preview");
  await ctrl.send(async()=>{sends++});assert.equal(ctrl.state.phase,"idle");assert.equal(sends,2);assert.equal(stopped,1);
  const pendingCtrl=new VoiceRecorderController(()=>{});mode="pending";const pending=pendingCtrl.start();pendingCtrl.dispose();releasePermission(stream);await pending;assert.equal(stopped,2);
  mode="immediate";const discarded=new VoiceRecorderController(()=>{});await discarded.start();discarded.discard();await Promise.resolve();assert.equal(discarded.state.phase,"idle");assert.equal(stopped,3);
 }finally{for(const [key,descriptor] of descriptors){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}}
});
