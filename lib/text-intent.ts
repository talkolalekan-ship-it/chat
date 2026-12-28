import {createHash} from "node:crypto";

export type TextIntent={id:string;hash:string};
type Destination={recipientId:string;groupId:null}|{recipientId:null;groupId:number};

export function textIntent(id:unknown,destination:Destination,body:string,replyToId:number|null):TextIntent|undefined{
 if(id===undefined)return undefined;
 if(typeof id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))throw Error("Invalid message identifier.");
 return {id:id.toLowerCase(),hash:createHash("sha256").update(JSON.stringify([destination.recipientId,destination.groupId,body,replyToId])).digest("hex")};
}
type Stored={id:number;createdAt:Date;clientIntentHash:string|null};
type Result={ok:true;saved:{id:number;createdAt:string};duplicate?:true}|{ok:false;error:string};
const saved=(row:Stored,duplicate=false):Result=>({ok:true,saved:{id:row.id,createdAt:row.createdAt.toISOString()},...(duplicate?{duplicate:true as const}:{})});

export async function commitTextIntent(intent:TextIntent|undefined,ops:{
 lookup:()=>Promise<Stored|undefined>;
 authorize:()=>Promise<string|null>;
 insert:()=>Promise<Stored|undefined>;
 notify:(row:Stored)=>Promise<void>;
}):Promise<Result>{
 const replay=(row:Stored):Result=>row.clientIntentHash===intent?.hash?saved(row,true):{ok:false,error:"This message identifier is already used for a different message."};
 // Already-accepted intents can safely acknowledge even after the original
 // message is edited/deleted or sending permission changes. No new write.
 if(intent){const prior=await ops.lookup();if(prior)return replay(prior)}
 const denied=await ops.authorize();if(denied)return {ok:false,error:denied};
 const row=await ops.insert();
 if(row){await ops.notify(row);return saved(row)}
 // PostgreSQL's unique index arbitrates concurrent sends. A separate statement
 // sees the winning committed row; do not repeat notification on replay.
 if(intent){const winner=await ops.lookup();if(winner)return replay(winner)}
 throw Error("Message confirmation unavailable. Retry using the same identifier.");
}
