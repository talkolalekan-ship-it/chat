"use client";
import {useEffect,useRef,useState,useCallback} from "react";
import {TextOutbox,type EnqueueText,type TextIntent,type SendOutcome} from "./text-outbox";
import {browserOutboxStore} from "./text-outbox-storage";
type Snapshot={items:TextIntent[];online:boolean;ready:boolean;durable:boolean;storageError?:string};
const initial:Snapshot={items:[],online:true,ready:false,durable:false};
export function useTextOutbox(accountId:string,send:(item:TextIntent)=>Promise<SendOutcome>,onConfirmed:(item:TextIntent,saved:{id:number;createdAt:string;duplicate?:boolean})=>void){
 const ref=useRef<TextOutbox|null>(null);
 const callback=useRef({accountId,send,onConfirmed});callback.current={accountId,send,onConfirmed};
 const [snap,setSnap]=useState<{accountId:string;value:Snapshot}>({accountId,value:initial});
 useEffect(()=>{
  const scope=accountId;
  const controller=new TextOutbox({accountId:scope,store:browserOutboxStore,online:navigator.onLine,send:item=>{if(callback.current.accountId!==scope)throw Error("Account changed");return callback.current.send(item)},onConfirmed:(item,saved)=>{if(callback.current.accountId===scope)callback.current.onConfirmed(item,saved)},publish:value=>setSnap({accountId:scope,value})});
  ref.current=controller;setSnap({accountId:scope,value:{...initial,online:navigator.onLine}});void controller.initialize();
  const online=()=>controller.setOnline(navigator.onLine);window.addEventListener("online",online);window.addEventListener("offline",online);const focus=()=>{if(document.visibilityState==="visible")void controller.refresh()};window.addEventListener("focus",focus);document.addEventListener("visibilitychange",focus);
  return()=>{window.removeEventListener("online",online);window.removeEventListener("offline",online);window.removeEventListener("focus",focus);document.removeEventListener("visibilitychange",focus);controller.dispose();if(ref.current===controller)ref.current=null}
 },[accountId]);
 const value=snap.accountId===accountId?snap.value:initial;
 return {...value,enqueue:useCallback((input:EnqueueText)=>ref.current?.enqueue(input)??false,[accountId]),retry:useCallback((id:string)=>ref.current?.retry(id),[accountId]),cancel:useCallback((id:string)=>ref.current?.cancel(id)??Promise.resolve(false),[accountId]),setDurable:useCallback((enabled:boolean)=>ref.current?.setDurable(enabled),[accountId]),clearForSignOut:useCallback(async()=>{await ref.current?.clearForSignOut()},[accountId])}
}
