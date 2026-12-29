"use client";
import {useCallback,useEffect,useRef} from "react";
import {setTypingStatus} from "@/app/actions/chat";
import {activityKind,type ActivityKind} from "@/lib/peer-activity";
export type {ActivityKind} from "@/lib/peer-activity";

// Presence sends metadata only; no draft text or recorded audio. A single
// serialized writer prevents a late start from overtaking a stop in this tab.
export function usePeerActivity(accountId:string,peerId:string|undefined,scopeKey:string){
 const current=useRef({scopeKey,typedAt:-Infinity,recording:false});
 const queue=useRef(Promise.resolve());
 const tickRef=useRef<()=>void>(()=>{});
 const noteTyping=useCallback((scope:string,hasText:boolean)=>{
  if(current.current.scopeKey!==scope)return;
  current.current.typedAt=hasText?Date.now():-Infinity;tickRef.current();
 },[]);
 const noteRecording=useCallback((scope:string,recording:boolean)=>{
  if(current.current.scopeKey!==scope)return;
  current.current.recording=recording;current.current.typedAt=-Infinity;tickRef.current();
 },[]);
 useEffect(()=>{
  current.current={scopeKey,typedAt:-Infinity,recording:false};
  if(!peerId){tickRef.current=()=>{};return;}
  let closed=false;let pending=false;let sent:ActivityKind|null=null;let sentAt=-Infinity;
  const tick=()=>{
   const visible=navigator.onLine&&document.visibilityState==="visible";
   const desired=activityKind(current.current.typedAt,current.current.recording,Date.now(),visible);
   if(closed||pending||(!desired&&!sent)||(desired===sent&&Date.now()-sentAt<2500))return;
   if(!navigator.onLine){sent=null;return;}
   pending=true;
   queue.current=queue.current.then(async()=>{
    if(closed)return;
    const fresh=activityKind(current.current.typedAt,current.current.recording,Date.now(),navigator.onLine&&document.visibilityState==="visible");
    try{const result=await setTypingStatus(peerId,!!fresh,fresh??"typing",accountId);if(result.ok){sent=fresh;sentAt=Date.now();}}
    catch{/* Short expiry clears state even if a stop request cannot reach the server. */}
   }).finally(()=>{pending=false});
  };
  tickRef.current=tick;
  const timer=setInterval(tick,500);
  const visibility=()=>{if(document.visibilityState!=="visible")current.current.typedAt=-Infinity;tick()};
  document.addEventListener("visibilitychange",visibility);window.addEventListener("offline",visibility);
  return()=>{closed=true;clearInterval(timer);document.removeEventListener("visibilitychange",visibility);window.removeEventListener("offline",visibility);tickRef.current=()=>{};
   if(sent||pending)queue.current=queue.current.then(async()=>{if(navigator.onLine)try{await setTypingStatus(peerId,false,"typing",accountId)}catch{}});
  };
 },[accountId,peerId,scopeKey]);
 return {noteTyping,noteRecording};
}
