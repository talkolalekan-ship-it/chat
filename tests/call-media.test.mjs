import test from "node:test";
import assert from "node:assert/strict";
import {canTransition,connectionAction,connectedTime} from "../lib/call-media.mjs";
test("connected, interruption, connecting and recovery preserve truthful phase",()=>{
 assert.equal(connectionAction("connected",false),"connected");
 assert.equal(connectionAction("disconnected",true),"recover");
 assert.equal(connectionAction("connecting",true),"recover");
 assert.equal(connectionAction("connecting",false),"wait");
 assert.equal(connectionAction("failed",true),"failed");
 assert.equal(connectionAction("closed",true),"failed");
 assert.equal(canTransition("active","reconnecting"),true);
 assert.equal(canTransition("reconnecting","active"),true);
 assert.equal(canTransition("reconnecting","connecting"),false);
 assert.equal(canTransition("active","ringing"),false);
});
test("recovering never restarts timer",()=>{
 assert.equal(connectedTime(1000,5000),1000);
 assert.equal(connectedTime(null,5000),5000);
});
