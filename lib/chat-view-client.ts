export type ViewRequest={view:"inbox"|"direct"|"group"|"peer"|"ack";partnerId?:string;groupId?:number;beforeId?:number;visible?:boolean;ids?:number[]};
export async function chatView<T>(accountId:string,input:ViewRequest,controller=new AbortController()):Promise<T>{
 const timeout=setTimeout(()=>controller.abort(),15000);
 try{
  const response=await fetch("/api/chat-view",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accountId,...input}),cache:"no-store",credentials:"same-origin",signal:controller.signal});
  if(!response.ok)throw new Error(response.status===401?"Sign in again to load your chats.":"Couldn’t load chats. Try again.");
  return await response.json() as T;
 }finally{clearTimeout(timeout)}
}

export type RefreshFlight={key:string;again:boolean;controller:AbortController;promise:Promise<boolean>};
type Slot={current:RefreshFlight|null};

export function cancelRefresh(slot:Slot){
 const previous=slot.current;
 slot.current=null;
 previous?.controller.abort();
}

// One in-flight request per view. While it is waiting, coalesce new signals
// into a follow-up, but display each completed response right away. Switching
// views invalidates the old request even if the network cannot cancel it.
export function runRefresh<T>(slot:Slot,key:string,load:(controller:AbortController)=>Promise<T>,apply:(value:T)=>void,onError:()=>void,onSettled:()=>void):Promise<boolean>{
 const existing=slot.current;
 if(existing?.key===key){existing.again=true;return existing.promise}
 if(existing)cancelRefresh(slot);
 const flight:RefreshFlight={key,again:false,controller:new AbortController(),promise:Promise.resolve(false)};
 slot.current=flight;
 flight.promise=(async()=>{
  let ok=false;
  try{
   do{
    flight.again=false;
    flight.controller=new AbortController();
    try{
     const value=await load(flight.controller);
     if(slot.current!==flight)return false;
     apply(value);ok=true;
    }catch{if(slot.current===flight){onError();ok=false}}
    finally{if(slot.current===flight)onSettled()}
   }while(flight.again&&slot.current===flight);
   return slot.current===flight&&ok;
  }finally{if(slot.current===flight)slot.current=null}
 })();
 return flight.promise;
}
