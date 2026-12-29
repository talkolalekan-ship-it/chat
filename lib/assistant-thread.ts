import { randomUUID } from "node:crypto";
import { pool } from "@/lib/db";
export type AssistantTurn={prompt:string;answer:string;generatedImage?:true};
export type AssistantThread={id:string;turns:AssistantTurn[];revision:number;updatedAt:string};
export const THREAD_CAP=10, TURN_CAP=20;
export const threadId=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function listThreads(owner:string){
 const r=await pool.query(`SELECT id, left(turns->0->>'prompt',65) AS title, updated_at AS "updatedAt" FROM chat_assistant_thread WHERE owner_id=$1 ORDER BY updated_at DESC LIMIT $2`,[owner,THREAD_CAP]);
 return r.rows as {id:string;title:string|null;updatedAt:string}[];
}
export async function readThread(owner:string,id:string){
 if(!threadId(id))return null;
 const r=await pool.query('SELECT id, turns, revision, updated_at AS "updatedAt" FROM chat_assistant_thread WHERE owner_id=$1 AND id=$2',[owner,id]);
 return (r.rows[0] as AssistantThread|undefined)??null;
}
export async function createThread(owner:string){
 const c=await pool.connect();
 try{await c.query("BEGIN");await c.query("SELECT pg_advisory_xact_lock(hashtext($1))",["chat73-assistant:"+owner]);
 const r=await c.query('INSERT INTO chat_assistant_thread(owner_id,id) SELECT $1,$2 WHERE (SELECT count(*) FROM chat_assistant_thread WHERE owner_id=$1)<$3 RETURNING id, turns, revision, updated_at AS "updatedAt"',[owner,randomUUID(),THREAD_CAP]);
 await c.query("COMMIT");return (r.rows[0] as AssistantThread|undefined)??null;
 }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
}
export async function deleteThread(owner:string,id:string){
 if(!threadId(id))return false;
 return Boolean((await pool.query("DELETE FROM chat_assistant_thread WHERE owner_id=$1 AND id=$2",[owner,id])).rowCount);
}
export async function appendThread(owner:string,thread:AssistantThread,turn:AssistantTurn){
 const r=await pool.query('UPDATE chat_assistant_thread SET turns=turns || $4::jsonb,revision=revision+1,updated_at=now() WHERE owner_id=$1 AND id=$2 AND revision=$3 AND jsonb_array_length(turns)<$5 RETURNING revision',[owner,thread.id,thread.revision,JSON.stringify([turn]),TURN_CAP]);
 return Boolean(r.rowCount);
}
