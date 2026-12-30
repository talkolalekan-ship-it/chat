import { randomUUID } from "node:crypto";
import type {AssistantFile} from "@/lib/assistant-file";
import { pool } from "@/lib/db";
export type AssistantTurn={prompt:string;answer:string;generatedImage?:true;attachment?:AssistantFile};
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

// Every provider-bound request reserves a durable ID before using quota. Locks only
// span SQL, never the network. A lease exceeds the provider/function timeout.
export async function reserveOperation(owner:string,thread:AssistantThread,operationId:string){
 const c=await pool.connect();
 try{
  await c.query("BEGIN");
  const current=await c.query('SELECT revision,jsonb_array_length(turns) AS count FROM chat_assistant_thread WHERE owner_id=$1 AND id=$2 FOR UPDATE',[owner,thread.id]);
  if(!current.rowCount||current.rows[0].revision!==thread.revision||current.rows[0].count>=TURN_CAP){
   await c.query("ROLLBACK");return false;
  }
  const r=await c.query(`INSERT INTO chat_assistant_operation(owner_id,thread_id,operation_id,revision)
    SELECT $1,$2,$3,$4 WHERE NOT EXISTS (SELECT 1 FROM chat_assistant_operation WHERE owner_id=$1 AND thread_id=$2 AND finished_at IS NULL AND lease_until>now())
    AND (SELECT count(*) FROM chat_assistant_operation WHERE owner_id=$1 AND thread_id=$2)<100
    ON CONFLICT DO NOTHING RETURNING operation_id`,[owner,thread.id,operationId,thread.revision]);
  if(r.rowCount) await c.query("UPDATE chat_assistant_thread SET active_operation=$3 WHERE owner_id=$1 AND id=$2",[owner,thread.id,operationId]);
  await c.query("COMMIT");return Boolean(r.rowCount);
 }catch(e){await c.query("ROLLBACK").catch(()=>{});throw e}finally{c.release()}
}
export async function finishOperation(owner:string,threadId:string,operationId:string){
 await pool.query('UPDATE chat_assistant_operation SET finished_at=now() WHERE owner_id=$1 AND thread_id=$2 AND operation_id=$3 AND finished_at IS NULL',[owner,threadId,operationId]);
}
export async function saveOperation(owner:string,thread:AssistantThread,operationId:string,turn:AssistantTurn){
 // Fence by revision and the unexpired in-flight operation. If an older request ran
 // past its lease, it cannot overwrite any later attempt.
 const r=await pool.query(`UPDATE chat_assistant_thread t SET turns=t.turns || $4::jsonb,revision=t.revision+1,updated_at=now()
  WHERE t.owner_id=$1 AND t.id=$2 AND t.revision=$3 AND jsonb_array_length(t.turns)<$5
  AND t.active_operation=$6 AND EXISTS (SELECT 1 FROM chat_assistant_operation o WHERE o.owner_id=t.owner_id AND o.thread_id=t.id
    AND o.operation_id=$6 AND o.revision=$3 AND o.finished_at IS NULL AND o.lease_until>clock_timestamp())
  RETURNING t.revision`,[owner,thread.id,thread.revision,JSON.stringify([turn]),TURN_CAP,operationId]);
 return Boolean(r.rowCount);
}
