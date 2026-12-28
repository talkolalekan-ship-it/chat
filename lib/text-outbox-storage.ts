import type {TextIntent,OutboxStore} from "./text-outbox";
const DB="chat73-text-outbox",ITEMS="intents",PREFS="preferences";
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{
 if(typeof indexedDB==="undefined"){reject(Error("IndexedDB unavailable"));return}
 const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{const db=r.result;const entries=db.createObjectStore(ITEMS,{keyPath:["accountId","intentId"]});entries.createIndex("account","accountId");db.createObjectStore(PREFS,{keyPath:"accountId"})};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Storage upgrade blocked"))
})}
function run<T>(mode:IDBTransactionMode,operation:(tx:IDBTransaction,done:(value:T)=>void)=>void):Promise<T>{return open().then(db=>new Promise<T>((resolve,reject)=>{
 const tx=db.transaction([ITEMS,PREFS],mode);let value:T;
 tx.oncomplete=()=>{db.close();resolve(value)};tx.onabort=()=>{db.close();reject(tx.error||Error("Storage transaction aborted"))};tx.onerror=()=>{};try{operation(tx,v=>{value=v})}catch(e){try{tx.abort()}catch{}db.close();reject(e)}
}))}
export const browserOutboxStore:OutboxStore={
 load:(accountId)=>run("readonly",(tx,done)=>{const pref=tx.objectStore(PREFS).get(accountId);pref.onsuccess=()=>{if(!pref.result?.enabled){done({enabled:false,items:[]});return}const all=tx.objectStore(ITEMS).index("account").getAll(accountId);all.onsuccess=()=>done({enabled:true,items:all.result})}}),
 enable:(accountId,items)=>run<void>("readwrite",(tx,done)=>{tx.objectStore(PREFS).put({accountId,enabled:true});for(const item of items)if(item.accountId===accountId)tx.objectStore(ITEMS).put(item);done(undefined)}),
 disable:(accountId)=>run<void>("readwrite",(tx,done)=>{tx.objectStore(PREFS).delete(accountId);const cursor=tx.objectStore(ITEMS).index("account").openCursor(accountId);cursor.onsuccess=()=>{const at=cursor.result;if(at){at.delete();at.continue()}else done(undefined)}}),
 put:(item)=>run<boolean>("readwrite",(tx,done)=>{const get=tx.objectStore(PREFS).get(item.accountId);get.onsuccess=()=>{if(!get.result?.enabled){done(false);return}tx.objectStore(ITEMS).add(item);done(true)}}),
 edit:(accountId,intentId,change)=>run<TextIntent|null>("readwrite",(tx,done)=>{const pref=tx.objectStore(PREFS).get(accountId);pref.onsuccess=()=>{if(!pref.result?.enabled){done(null);return}const items=tx.objectStore(ITEMS);const key=[accountId,intentId];const get=items.get(key);get.onsuccess=()=>{if(!get.result){done(null);return}const next=change(get.result);if(next===undefined){done(get.result);return}if(next===null){items.delete(key);done(null);return}items.put(next);done(next)}}})
};

export async function clearStoredOutbox(accountId:string){try{await browserOutboxStore.disable(accountId)}catch{/* Storage may be unavailable; signout must proceed. */}}
