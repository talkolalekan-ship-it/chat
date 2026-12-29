/* Chat73 service worker: one notification owner across all browser tabs. */
const OFFLINE_CACHE="chat73-offline-v2";
const OFFLINE_URL="/offline.html";
self.addEventListener("install", event => {
  event.waitUntil((async()=>{try{const cache=await caches.open(OFFLINE_CACHE);await cache.add(new Request(OFFLINE_URL,{cache:"reload",credentials:"omit"}))}catch{}await self.skipWaiting()})());
});
self.addEventListener("activate", event => {
  event.waitUntil((async()=>{try{for(const key of await caches.keys())if(key.startsWith("chat73-offline-")&&key!==OFFLINE_CACHE)await caches.delete(key)}catch{}await self.clients.claim()})());
});
self.addEventListener("fetch", event => {
  const request=event.request;
  if(request.method!=="GET"||request.mode!=="navigate"||new URL(request.url).origin!==self.location.origin)return;
  event.respondWith(fetch(request).catch(async()=>{
    try{const fallback=await caches.match(OFFLINE_URL);if(fallback)return fallback}catch{}
    return new Response("You are offline. Reconnect to use Chat73.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
  }));
});
// Never expose names, snippets, contact IDs or arbitrarily supplied URLs on the lock screen.
function notificationDetails(data){
  const tag=typeof data.tag==="string"?data.tag.slice(0,100):"chat-notification";
  const missed=tag.startsWith("chat-missed-call-");
  const call=data.kind==="call"||missed||tag.startsWith("chat-call-");
  const group=data.kind==="group"||tag.startsWith("chat-group-");
  const message=(!call&&typeof data.accountId==="string"&&data.accountId.length>0&&data.accountId.length<=256&&Number.isInteger(data.messageId)&&data.messageId>0&&data.messageId<=2147483647)?{accountId:data.accountId,messageId:data.messageId,group}:null;
  return {message,title:missed?"Missed call":call?"Incoming call":group?"New group message":"New message",
    body:missed?"Open Chat73 to view your call history.":call?"Open Chat73 to respond.":"Open Chat73 to view your messages.",
    route:call?"/?notifications=calls":"/?notifications=chats",tag};
}
self.addEventListener("push", event => {
  let data={};try{const parsed=event.data?.json();if(parsed&&typeof parsed==="object")data=parsed}catch{}
  const details=notificationDetails(data);
  const options={body:details.body,icon:"/pwa-icon-192.png",badge:"/pwa-icon-192.png",
    tag:details.tag,renotify:false,data:{route:details.route,message:details.message}};
  if(details.message)options.actions=details.message.group?[{action:"reply",title:"Reply"}]:[{action:"reply",title:"Reply"},{action:"read",title:"Mark as read"},{action:"mute",title:"Mute chat"}];
  event.waitUntil((async()=>{if(details.tag.startsWith("chat-missed-call-")){try{const previous=await self.registration.getNotifications({tag:details.tag.replace("chat-missed-call-","chat-call-")});for(const note of previous)note.close()}catch{}}await self.registration.showNotification(details.title,options)})());
});
self.addEventListener("notificationclick", event=>{
  event.notification.close();
  const route=event.notification.data?.route==="/?notifications=calls"?"/?notifications=calls":"/?notifications=chats";
  const message=event.notification.data?.message;
  const action=event.action;
  const valid=message&&typeof message.accountId==="string"&&message.accountId.length<=256&&Number.isInteger(message.messageId)&&message.messageId>0&&message.messageId<=2147483647;
  // IDs go into the client-only fragment, not the request URL or lock-screen text.
  let fragment=valid&&(!action||action==="reply")?"#"+new URLSearchParams({notifyAccount:message.accountId,notifyMessage:String(message.messageId),notifyReply:action==="reply"?"1":"0"}).toString():"";

  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});
    const eligible=windows.filter(client=>new URL(client.url).origin===self.location.origin&&"focus" in client);
    if(valid&&!message.group&&(action==="read"||action==="mute")){
      try{
        const response=await fetch("/api/push/action",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({accountId:message.accountId,messageId:message.messageId,action})});
        if(!response.ok)throw Error("Action unavailable");
        for(const client of eligible)client.postMessage({type:"chat73-notification-updated",accountId:message.accountId});
        return;
      }catch{
        // Do not report success or write anything while offline/signed out.
        fragment="#"+new URLSearchParams({notifyAccount:message.accountId,notifyFailed:"1"}).toString();
      }
    }
    const target=new URL(route+fragment,self.location.origin).href;
    const existing=eligible.find(client=>client.focused)||eligible.find(client=>client.visibilityState==="visible")||eligible[0];
    if(existing){
      await existing.focus();
      // Keep unsent drafts and active calls intact in an existing dashboard.
      if(new URL(existing.url).pathname==="/")existing.postMessage({type:"chat73-notification-route",route:route+fragment});
      else if(!["/sign-in","/sign-up","/forgot-password","/reset-password"].includes(new URL(existing.url).pathname)&&"navigate" in existing)await existing.navigate(target);
      return;
    }
    if(self.clients.openWindow)await self.clients.openWindow(target);
  })());
});
