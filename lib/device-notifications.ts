"use client";
import {useCallback,useEffect,useRef,useState} from "react";

const preferenceSignal="chat73-push-preference";
const supported=()=>typeof window!=="undefined"&&window.isSecureContext&&"serviceWorker" in navigator&&"PushManager" in window&&"Notification" in window;
async function api(accountId:string,method:"POST"|"DELETE",body:Record<string,unknown>){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),8000);
  try{return await fetch("/api/push/subscription",{method,headers:{"Content-Type":"application/json"},credentials:"same-origin",cache:"no-store",body:JSON.stringify({...body,accountId}),signal:abort.signal})}finally{clearTimeout(timer)}
}
async function owns(accountId:string,subscription:PushSubscription){
  const response=await api(accountId,"POST",{check:true,endpoint:subscription.endpoint});
  if(!response.ok)throw new Error("Couldn’t verify notification settings. Try again.");
  return Boolean((await response.json()).enabled);
}
function announce(){
  try{localStorage.setItem(preferenceSignal,crypto.randomUUID())}catch{}
}
async function disable(accountId:string,registration:ServiceWorkerRegistration){
  const existing=await registration.pushManager.getSubscription();
  if(existing){
    // Revoke browser delivery and remove only this account's device registration.
    // Either success blocks future delivery; report failure only if neither succeeds.
    const [removed,unsubscribed]=await Promise.allSettled([
      api(accountId,"DELETE",{endpoint:existing.endpoint}).then(r=>r.ok),
      existing.unsubscribe(),
    ]);
    if(!(removed.status==="fulfilled"&&removed.value)&&!(unsubscribed.status==="fulfilled"&&unsubscribed.value))throw new Error("Couldn’t disable notifications. Try again.");
  }
  try{for(const n of await registration.getNotifications())n.close()}catch{}
  announce();
}
// Call immediately before explicit sign out. Never prevent account logout.
export async function clearDeviceNotifications(accountId:string){
  if(!supported())return;
  try{const reg=await navigator.serviceWorker.getRegistration("/");if(reg)await disable(accountId,reg)}catch{}
}
export function useDeviceNotifications(accountId:string,notice:(message:string)=>void){
  const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(true);
  const flight=useRef(false),generation=useRef(0);
  const update=useCallback(async()=>{
    if(flight.current)return;
    const current=++generation.current;
    if(!supported()){setBusy(false);return}
    setBusy(true);
    try{
      const reg=await navigator.serviceWorker.getRegistration("/");
      const sub=await reg?.pushManager.getSubscription();
      if(current!==generation.current||flight.current)return;
      if(!sub||Notification.permission!=="granted"){setEnabled(false);return}
      const sameAccount=await owns(accountId,sub);
      if(current!==generation.current||flight.current)return;
      setEnabled(sameAccount);
      // A stale subscription from a different account cannot silently remain
      // active after switching accounts. The browser-local endpoint is revoked.
      if(!sameAccount){try{await sub.unsubscribe();announce()}catch{}}
    }catch{if(current===generation.current&&!flight.current)setEnabled(false)}finally{if(current===generation.current&&!flight.current)setBusy(false)}
  },[accountId]);
  useEffect(()=>{
    void update();
    const onFocus=()=>void update(),onVisibility=()=>{if(document.visibilityState==="visible")void update()},onStorage=(event:StorageEvent)=>{if(event.key===preferenceSignal)void update()};
    window.addEventListener("focus",onFocus);
    document.addEventListener("visibilitychange",onVisibility);
    window.addEventListener("storage",onStorage);
    return()=>{window.removeEventListener("focus",onFocus);document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("storage",onStorage)};
  },[update]);
  const toggle=useCallback(async()=>{
    if(!supported()){notice("Background notifications require a supported secure browser. On iPhone, add Chat73 to your Home Screen first.");return}
    if(flight.current)return;
    flight.current=true;generation.current++;setBusy(true);
    try{
      // Request permission directly on a user gesture, not after server calls.
      if(!enabled&&Notification.permission==="default"&&await Notification.requestPermission()!=="granted"){
        notice("Notification permission was not granted.");return;
      }
      const reg=await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const existing=await reg.pushManager.getSubscription();
      if(existing&&await owns(accountId,existing)){
        await disable(accountId,reg);setEnabled(false);notice("Notifications disabled on this device.");return;
      }
      if(Notification.permission!=="granted"){notice("Allow notifications in browser settings to enable alerts.");return}
      if(existing)await existing.unsubscribe();
      const keyResponse=await fetch("/api/push/public-key",{cache:"no-store"});
      const keyData=await keyResponse.json();
      if(!keyResponse.ok||typeof keyData.publicKey!=="string")throw new Error(keyData.error||"Push notifications are not configured on the server.");
      const raw=atob((keyData.publicKey+"=".repeat((4-keyData.publicKey.length%4)%4)).replace(/-/g,"+").replace(/_/g,"/"));
      const applicationServerKey=Uint8Array.from(raw,char=>char.charCodeAt(0));
      const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey});
      try{
        const saved=await api(accountId,"POST",sub.toJSON() as Record<string,unknown>);
        if(!saved.ok)throw new Error("Couldn’t save this device for notifications.");
      }catch(e){await sub.unsubscribe().catch(()=>false);throw e}
      setEnabled(true);announce();notice("Message and call notifications enabled on this device.");
    }catch(error){notice(error instanceof Error?error.message:"Couldn’t change notifications. Try again.")}
    finally{flight.current=false;setBusy(false);void update()}
  },[accountId,enabled,notice,update]);
  return {enabled,busy,toggle};
}
