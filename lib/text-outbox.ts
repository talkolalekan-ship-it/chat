export type OutboxStatus="queued"|"sending"|"uncertain"|"failed";
export type TextIntent={intentId:string;accountId:string;threadKey:string;body:string;replyToId?:number;createdAt:string;status:OutboxStatus;attempted:boolean;error?:string;attemptToken?:string;claimedAt?:number};
export type EnqueueText={threadKey:string;body:string;replyToId?:number};
export type SendOutcome={ok:true;saved:{id:number;createdAt:string;duplicate?:boolean};duplicate?:boolean}|{ok:false;error?:string};
// edit checks and changes the shared entry in ONE read/write transaction. Undefined leaves it unchanged; null removes it.
export type OutboxStore={load:(accountId:string)=>Promise<{enabled:boolean;items:TextIntent[]}>;enable:(accountId:string,items:TextIntent[])=>Promise<void>;disable:(accountId:string)=>Promise<void>;put:(item:TextIntent)=>Promise<boolean>;edit:(accountId:string,intentId:string,change:(current:TextIntent)=>TextIntent|null|undefined)=>Promise<TextIntent|null>};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CLAIM_DURATION=120_000;
function activeClaim(i:TextIntent){return i.status==="sending"&&typeof i.claimedAt==="number"&&Date.now()-i.claimedAt<CLAIM_DURATION&&!!i.attemptToken}
function recover(i:TextIntent):TextIntent{return i.status==="sending"&&!activeClaim(i)?{...i,status:"uncertain",attempted:true,error:"Attempt interrupted. It may already have been sent."}:i}
export function validIntent(v:unknown,accountId:string):v is TextIntent{
 if(!v||typeof v!=="object")return false;
 const i=v as TextIntent;
 return i.accountId===accountId&&uuid.test(i.intentId)&&typeof i.threadKey==="string"&&/^(direct:[^:]{1,200}|group:[1-9][0-9]{0,9})$/.test(i.threadKey)&&typeof i.body==="string"&&!!i.body.trim()&&i.body.length<=4000&&(i.replyToId===undefined||Number.isSafeInteger(i.replyToId))&&typeof i.createdAt==="string"&&Number.isFinite(Date.parse(i.createdAt))&&["queued","sending","uncertain","failed"].includes(i.status)&&typeof i.attempted==="boolean";
}
type Snapshot={items:TextIntent[];online:boolean;ready:boolean;durable:boolean;storageError?:string};
type Options={accountId:string;store:OutboxStore;send:(item:TextIntent)=>Promise<SendOutcome>;onConfirmed:(item:TextIntent,saved:Extract<SendOutcome,{ok:true}>["saved"])=>void;publish:(state:Snapshot)=>void;online:boolean;makeId?:()=>string};
export class TextOutbox{
 private items:TextIntent[]=[];private online:boolean;private ready=false;private durable=false;private destroyed=false;private active=false;private generation=0;private storageError?:string;private pipeline:Promise<unknown>=Promise.resolve();private flushAgain=false;
 private changingStorage=false;private shared=new Set<string>();private uncommitted=new Set<string>();private busy=new Set<string>();
 constructor(private options:Options){this.online=options.online}
 private publish(){if(!this.destroyed)this.options.publish({items:[...this.items],online:this.online,ready:this.ready,durable:this.durable,storageError:this.storageError})}
 private storage<T>(operation:()=>Promise<T>){const p=this.pipeline.then(operation);this.pipeline=p.catch(()=>{});return p}
 private forget(id:string){this.items=this.items.filter(i=>i.intentId!==id);this.shared.delete(id);this.uncommitted.delete(id);this.publish()}
 private replace(item:TextIntent){this.items=this.items.map(i=>i.intentId===item.intentId?item:i);this.publish()}
 private reconcile(id:string,item:TextIntent|null){if(!item){this.forget(id);return}this.replace(recover(item))}
 private async saveNew(item:TextIntent){
  if(!this.shared.has(item.intentId))return;
  try{
   const saved=await this.storage(()=>this.options.store.put(item));
   if(!saved)this.forget(item.intentId);
   else this.uncommitted.delete(item.intentId)
  }catch{this.storageError="Could not save this queued message. Retry or remove it before sending.";this.replace({...item,status:"failed",error:"On-device storage is unavailable."})}
 }
 async initialize(){
  try{const state=await this.options.store.load(this.options.accountId);if(this.destroyed)return;this.durable=state.enabled;
   if(state.enabled){this.items=state.items.filter(i=>validIntent(i,this.options.accountId)).map(recover);this.shared=new Set(this.items.map(i=>i.intentId))}
  }catch{this.storageError="On-device outbox storage is not available."}
  if(this.destroyed)return;this.ready=true;this.publish();void this.flush(true)
 }
 enqueue(input:EnqueueText):boolean{
  if(this.destroyed||!this.ready||this.changingStorage||this.items.length>=200)return false;
  const item:TextIntent={...input,body:input.body.trim(),intentId:(this.options.makeId??(()=>crypto.randomUUID()))(),accountId:this.options.accountId,createdAt:new Date().toISOString(),status:"queued",attempted:false};
  if(!validIntent(item,this.options.accountId))return false;
  if(this.durable){this.shared.add(item.intentId);this.uncommitted.add(item.intentId)}
  this.items=[...this.items,item];this.publish();void this.saveNew(item).then(()=>this.flush(false));return true
 }
 setOnline(value:boolean){if(this.destroyed)return;const reconnected=!this.online&&value;this.online=value;this.publish();if(reconnected)void this.refresh(true)}
 async refresh(includeUncertain=false){
  if(this.destroyed||!this.ready||this.changingStorage)return;
  try{
   const state=await this.storage(()=>this.options.store.load(this.options.accountId));
   if(this.destroyed||this.changingStorage)return;
   this.durable=state.enabled;
   const entries=new Map(state.items.filter(i=>validIntent(i,this.options.accountId)).map(i=>[i.intentId,recover(i)]));
   // Don't overwrite new writes or this tab's active attempt while their transactions settle.
   for(const old of [...this.items]){
    if(this.busy.has(old.intentId)||this.uncommitted.has(old.intentId)||!this.shared.has(old.intentId))continue;
    if(!entries.has(old.intentId))this.forget(old.intentId);else this.replace(entries.get(old.intentId)!);
   }
   if(state.enabled)for(const item of entries.values())if(!this.items.some(i=>i.intentId===item.intentId)){this.shared.add(item.intentId);this.items.push(item)}
   this.publish();
  }catch{this.storageError="Could not refresh saved pending messages.";this.publish()}
  void this.flush(includeUncertain)
 }
 async retry(intentId:string){
  const old=this.items.find(i=>i.intentId===intentId);if(!old||activeClaim(old)||this.destroyed||this.changingStorage||this.busy.has(intentId))return;
  this.busy.add(intentId);
  try{
   const item:TextIntent={...old,status:"queued",error:undefined};
   if(this.uncommitted.has(intentId)){this.replace(item);await this.saveNew(item)}
   else if(this.shared.has(intentId)){
    const current=await this.storage(()=>this.options.store.edit(old.accountId,intentId,i=>activeClaim(i)?undefined:{...recover(i),status:"queued",error:undefined}));
    this.reconcile(intentId,current)
   }else this.replace(item)
  }catch{this.storageError="Could not retry the saved message.";this.publish()}
  finally{this.busy.delete(intentId)}
  void this.flush(false)
 }
 async cancel(intentId:string){
  const old=this.items.find(i=>i.intentId===intentId);if(!old||activeClaim(old)||this.destroyed||this.changingStorage||this.busy.has(intentId))return false;
  this.busy.add(intentId);
  try{
   if(this.shared.has(intentId)){
    // A stale tab must never delete an attempt another tab has already claimed.
    // If it became attempted since this tab displayed it, require a fresh warning/confirmation.
    const current=await this.storage(()=>this.options.store.edit(old.accountId,intentId,i=>activeClaim(i)||(!old.attempted&&i.attempted)?undefined:null));
    if(current){this.reconcile(intentId,current);this.storageError="This message was attempted in another tab. Review its status before removing it.";this.publish();return false}
   }
   this.forget(intentId);return true
  }catch{this.storageError="Could not remove the saved message. It has not been discarded.";this.publish();return false}
  finally{this.busy.delete(intentId)}
 }
 private async flush(includeUncertain:boolean){
  if(this.destroyed||!this.ready||!this.online||this.changingStorage)return;
  if(this.active){if(includeUncertain)this.flushAgain=true;return}
  this.active=true;const gen=this.generation;const attempted=new Set<string>();
  try{
   while(!this.destroyed&&gen===this.generation&&this.online){
    const old=this.items.map(recover).find(i=>!attempted.has(i.intentId)&&!this.busy.has(i.intentId)&&!this.uncommitted.has(i.intentId)&&(i.status==="queued"||(includeUncertain&&i.status==="uncertain")));if(!old)break;
    const id=old.intentId;attempted.add(id);this.busy.add(id);
    const token=crypto.randomUUID();
    let item:TextIntent={...old,status:"sending",attempted:true,error:undefined,attemptToken:token,claimedAt:Date.now()};
    const isShared=this.shared.has(id);
    try{
     if(isShared){
      const current=await this.storage(()=>this.options.store.edit(old.accountId,id,i=>{
       const current=recover(i);
       return current.status==="queued"||(includeUncertain&&current.status==="uncertain")?{...current,status:"sending",attempted:true,error:undefined,attemptToken:token,claimedAt:Date.now()}:undefined
      }));
      if(!current||current.attemptToken!==token){this.reconcile(id,current);continue}
      item=current;
     }
     this.replace(item);
     if(this.destroyed||gen!==this.generation)break;
     let result:SendOutcome|undefined;
     try{result=await this.options.send(item)}catch{/* Uncertain result: retry the same server message ID. */}
     if(this.destroyed||gen!==this.generation)break;
     const failure:TextIntent={...item,status:result?.ok===false?"failed":"uncertain",error:result?.ok===false?result.error||"Could not send.":"Connection interrupted. Retry with the same message ID; it may already have been accepted."};
     if(isShared){
      const current=await this.storage(()=>this.options.store.edit(item.accountId,id,i=>i.attemptToken!==token?undefined:result?.ok===true?null:failure));
      this.reconcile(id,current)
     }else if(result?.ok===true)this.forget(id);else this.replace(failure);
     if(result?.ok===true&&!this.destroyed&&gen===this.generation){try{this.options.onConfirmed(item,{...result.saved,duplicate:result.saved.duplicate??result.duplicate})}catch{/* Server already accepted; do not requeue a UI callback failure. */}}
    }catch{this.storageError="Could not safely coordinate this message with other tabs. Reconnect or refresh before retrying.";this.publish()}
    finally{this.busy.delete(id)}
   }
  }finally{this.active=false;if(this.flushAgain){this.flushAgain=false;void this.flush(true)}}
 }
 async setDurable(enabled:boolean){
  if(this.destroyed||!this.ready||this.changingStorage||enabled===this.durable)return;
  if(this.active||this.busy.size||this.uncommitted.size){this.storageError="Wait for the current queue operation before changing storage.";this.publish();return}
  this.changingStorage=true;
  try {
   if(enabled){
    // Only migrate entries that were never shared; do not recreate stale saved entries.
    const fresh=this.items.filter(i=>!this.shared.has(i.intentId));
    await this.storage(()=>this.options.store.enable(this.options.accountId,fresh));this.durable=true;
    for(const i of fresh)this.shared.add(i.intentId);
   }else{
    await this.storage(()=>this.options.store.disable(this.options.accountId));this.durable=false;
    for(const id of [...this.shared])this.forget(id);
   }
   this.storageError=undefined
  }catch{this.storageError="Could not change on-device outbox storage."}
  finally{this.changingStorage=false}
  this.publish();void this.refresh()
 }
 dispose(){this.destroyed=true;this.generation++;this.items=[]}
 async clearForSignOut(){this.dispose();try{await this.storage(()=>this.options.store.disable(this.options.accountId))}catch{/* Sign-out must still proceed even if storage is unavailable. */}}
}
