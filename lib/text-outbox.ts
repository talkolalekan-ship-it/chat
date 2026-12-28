export type OutboxStatus="queued"|"sending"|"uncertain"|"failed";
export type TextIntent={intentId:string;accountId:string;threadKey:string;body:string;replyToId?:number;createdAt:string;status:OutboxStatus;attempted:boolean;error?:string};
export type EnqueueText={threadKey:string;body:string;replyToId?:number};
export type SendOutcome={ok:true;saved:{id:number;createdAt:string;duplicate?:boolean};duplicate?:boolean}|{ok:false;error?:string};
export type OutboxStore={load:(accountId:string)=>Promise<{enabled:boolean;items:TextIntent[]}>;enable:(accountId:string,items:TextIntent[])=>Promise<void>;disable:(accountId:string)=>Promise<void>;put:(item:TextIntent)=>Promise<void>;remove:(accountId:string,intentId:string)=>Promise<void>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function validIntent(v:unknown,accountId:string):v is TextIntent{
 if(!v||typeof v!=="object")return false;
 const i=v as TextIntent;
 return i.accountId===accountId&&uuid.test(i.intentId)&&typeof i.threadKey==="string"&&/^(direct:[^:]{1,200}|group:[1-9][0-9]{0,9})$/.test(i.threadKey)&&typeof i.body==="string"&&!!i.body.trim()&&i.body.length<=4000&&(i.replyToId===undefined||Number.isSafeInteger(i.replyToId))&&typeof i.createdAt==="string"&&Number.isFinite(Date.parse(i.createdAt))&&["queued","sending","uncertain","failed"].includes(i.status)&&typeof i.attempted==="boolean";
}
type Snapshot={items:TextIntent[];online:boolean;ready:boolean;durable:boolean;storageError?:string};
type Options={accountId:string;store:OutboxStore;send:(item:TextIntent)=>Promise<SendOutcome>;onConfirmed:(item:TextIntent,saved:Extract<SendOutcome,{ok:true}>["saved"])=>void;publish:(state:Snapshot)=>void;online:boolean;makeId?:()=>string};
export class TextOutbox{
 private items:TextIntent[]=[];private online:boolean;private ready=false;private durable=false;private destroyed=false;private active=false;private generation=0;private storageError?:string;private pipeline:Promise<unknown>=Promise.resolve();private flushAgain=false;
 constructor(private options:Options){this.online=options.online}
 private publish(){if(!this.destroyed)this.options.publish({items:[...this.items],online:this.online,ready:this.ready,durable:this.durable,storageError:this.storageError})}
 private storage(operation:()=>Promise<unknown>){const p=this.pipeline.then(operation);this.pipeline=p.catch(()=>{});return p}
 private async persist(item:TextIntent){if(!this.durable)return;try{await this.storage(()=>this.options.store.put(item))}catch{this.storageError="Could not save this queued message on this device. Keep Chat73 open.";this.publish()}}
 private async remove(item:TextIntent){if(!this.durable)return;try{await this.storage(()=>this.options.store.remove(item.accountId,item.intentId))}catch{this.storageError="Could not clear a saved queue entry. Retrying uses its same message ID.";this.publish()}}
 async initialize(){
  try{const state=await this.options.store.load(this.options.accountId);if(this.destroyed)return;this.durable=state.enabled;
   if(state.enabled)this.items=state.items.filter(i=>validIntent(i,this.options.accountId)).map(i=>i.status==="sending"?{...i,status:"uncertain",attempted:true,error:"Attempt interrupted. It may already have been sent."}:i);
  }catch{this.storageError="On-device outbox storage is not available."}
  if(this.destroyed)return;this.ready=true;this.publish();void this.flush(true)
 }
 enqueue(input:EnqueueText):boolean{
  if(this.destroyed||!this.ready||this.items.length>=200)return false;
  const item:TextIntent={...input,body:input.body.trim(),intentId:(this.options.makeId??(()=>crypto.randomUUID()))(),accountId:this.options.accountId,createdAt:new Date().toISOString(),status:"queued",attempted:false};
  if(!validIntent(item,this.options.accountId))return false;
  this.items=[...this.items,item];this.publish();void this.persist(item).then(()=>this.flush(false));return true
 }
 private replace(item:TextIntent){this.items=this.items.map(i=>i.intentId===item.intentId?item:i);this.publish()}
 setOnline(value:boolean){if(this.destroyed)return;const reconnected=!this.online&&value;this.online=value;this.publish();if(reconnected)void this.flush(true)}
 retry(intentId:string){const old=this.items.find(i=>i.intentId===intentId);if(!old||old.status==="sending"||this.destroyed)return;const item:TextIntent={...old,status:"queued",error:undefined};this.replace(item);void this.persist(item).then(()=>this.flush(false))}
 cancel(intentId:string){const old=this.items.find(i=>i.intentId===intentId);if(!old||old.status==="sending"||this.destroyed)return false;this.items=this.items.filter(i=>i.intentId!==intentId);this.publish();void this.remove(old);return true}
 private async flush(includeUncertain:boolean){
  if(this.destroyed||!this.ready||!this.online)return;
  if(this.active){if(includeUncertain)this.flushAgain=true;return}
  this.active=true;const gen=this.generation;const attempted=new Set<string>();
  try{
   while(!this.destroyed&&gen===this.generation&&this.online){
    const old=this.items.find(i=>!attempted.has(i.intentId)&&(i.status==="queued"||(includeUncertain&&i.status==="uncertain")));if(!old)break;
    attempted.add(old.intentId);
    const item:TextIntent={...old,status:"sending",attempted:true,error:undefined};this.replace(item);await this.persist(item);
    if(this.destroyed||gen!==this.generation)break;
    try {
     const result=await this.options.send(item);if(this.destroyed||gen!==this.generation)break;
     if(result.ok===true){this.items=this.items.filter(i=>i.intentId!==item.intentId);this.publish();await this.remove(item);if(!this.destroyed&&gen===this.generation){try{this.options.onConfirmed(item,{...result.saved,duplicate:result.saved.duplicate??result.duplicate})}catch{/* Server already accepted; do not requeue a UI callback failure. */}}}
     else {const failure:TextIntent={...item,status:"failed",error:result.error||"Could not send."};this.replace(failure);await this.persist(failure)}
    }catch {if(this.destroyed||gen!==this.generation)break;const failure:TextIntent={...item,status:"uncertain",error:"Connection interrupted. Retry with the same message ID; it may already have been accepted."};this.replace(failure);await this.persist(failure)}
   }
  }finally{this.active=false;if(this.flushAgain){this.flushAgain=false;void this.flush(true)}}
 }
 async setDurable(enabled:boolean){
  if(this.destroyed||!this.ready||enabled===this.durable)return;
  try {
   if(enabled){this.durable=true;await this.storage(()=>this.options.store.enable(this.options.accountId,this.items))}
   else {this.durable=false;await this.storage(()=>this.options.store.disable(this.options.accountId))}
   this.storageError=undefined
  }catch{this.durable=!enabled;this.storageError="Could not change on-device outbox storage."}
  this.publish()
 }
 dispose(){this.destroyed=true;this.generation++;this.items=[]}
 async clearForSignOut(){this.dispose();try{await this.storage(()=>this.options.store.disable(this.options.accountId))}catch{/* Sign-out must still proceed even if storage is unavailable. */}}
}
