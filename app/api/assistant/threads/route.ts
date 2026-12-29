import { auth } from "@/lib/auth";
import { getChatAiConfig } from "@/lib/chat-ai";
import { createThread, deleteThread, listThreads, readThread, threadId } from "@/lib/assistant-thread";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const json=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
export async function GET(request:Request){
 try{const session=await auth.api.getSession({headers:request.headers});if(!session?.user)return json({error:"Sign in first."},401);
 const id=new URL(request.url).searchParams.get("id");
 if(id){if(!threadId(id))return json({error:"Invalid conversation."},400);
 const thread=await readThread(session.user.id,id);return thread?json({thread}):json({error:"Conversation not found."},404)}
 return json({threads:await listThreads(session.user.id)});
 }catch{return json({error:"Saved assistant chats are unavailable."},503)}
}
export async function POST(request:Request){
 if(request.headers.get("origin")!==new URL(request.url).origin||!request.headers.get("content-type")?.startsWith("application/json"))return json({error:"Request not accepted."},403);
 try{
 const session=await auth.api.getSession({headers:request.headers});if(!session?.user)return json({error:"Sign in first."},401);
 if(Number(request.headers.get("content-length"))>1000)return json({error:"Request too large."},413);
 const reader=request.body?.getReader();if(!reader)return json({error:"Invalid request."},400);
 const decoder=new TextDecoder("utf-8",{fatal:true});let raw="",bytes=0;
 try{for(;;){const n=await reader.read();if(n.done)break;bytes+=n.value.byteLength;if(bytes>1000){await reader.cancel().catch(()=>{});return json({error:"Request too large."},413)}raw+=decoder.decode(n.value,{stream:true})}raw+=decoder.decode()}
 finally{reader.releaseLock()}
 const input=JSON.parse(raw);
 if(input?.action==="delete"&&threadId(input.id)){return json({deleted:await deleteThread(session.user.id,input.id)})}
 if(input?.action!=="create")return json({error:"Unknown action."},400);
 if(!getChatAiConfig(process.env))return json({error:"Assistant is not enabled."},503);
 const thread=await createThread(session.user.id);return thread?json({thread}):json({error:"Delete a saved assistant chat before starting another (10 chat limit)."},409);
 }catch{return json({error:"Saved assistant chats are unavailable."},503)}
}
