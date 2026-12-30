import {auth} from "@/lib/auth";
import {pool} from "@/lib/db";
import {defaultBusiness,validateBusinessProfile,validateReplies,validBusinessLabel,labelQuery,saveLabelQuery,clearLabelQuery,sharedBusinessQuery,listLabelsQuery} from "@/lib/business-tools";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
const validId=(x:unknown):x is string=>typeof x==="string"&&x.length>0&&x.length<=200;
export async function GET(req:Request){
 try{
  const session=await auth.api.getSession({headers:req.headers});const me=session?.user?.id; if(!me)return json({error:"Sign in first."},401);
  const params=new URL(req.url).searchParams;
  if(params.get("accountId")!==me)return json({error:"Sign in again."},403);
  const partner=params.get("partner");
  if(partner!==null){
   if(!validId(partner)||partner===me)return json({error:"Invalid conversation."},400);
   if(params.get("view")==="profile")return json({profile:(await pool.query(sharedBusinessQuery,[me,partner])).rows[0]??null});
   const [settings,label]=await Promise.all([pool.query('SELECT replies FROM chat_business_settings WHERE "userId"=$1',[me]),pool.query(labelQuery,[me,partner])]);
   return json({replies:settings.rows[0]?.replies??[],label:label.rows[0]?.label??""});
  }
  const [settings,labels]=await Promise.all([pool.query('SELECT enabled,name,category,description,hours,replies FROM chat_business_settings WHERE "userId"=$1',[me]),pool.query(listLabelsQuery,[me])]);
  return json({settings:settings.rows[0]??defaultBusiness,labels:labels.rows});
 }catch{return json({error:"Business tools are unavailable. Try again."},503)}
}
export async function POST(req:Request){
 if(req.headers.get("origin")!==new URL(req.url).origin||!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"Request not accepted."},403);
 try{
  const session=await auth.api.getSession({headers:req.headers});const me=session?.user?.id;if(!me)return json({error:"Sign in first."},401);
  if(Number(req.headers.get("content-length"))>131072)return json({error:"Request too large."},413);
  const reader=req.body?.getReader();if(!reader)return json({error:"Invalid request."},400);
  let size=0,raw="";const decoder=new TextDecoder("utf-8",{fatal:true});
  try{while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.byteLength;if(size>131072){await reader.cancel().catch(()=>{});return json({error:"Request too large."},413)}raw+=decoder.decode(chunk.value,{stream:true})}raw+=decoder.decode()}finally{reader.releaseLock()}
  let body;try{body=JSON.parse(raw)}catch{return json({error:"Invalid request."},400)}
  if(body?.accountId!==me)return json({error:"Sign in again."},403);
  if(body.action==="profile"){
   const p=validateBusinessProfile(body.profile);if(!p)return json({error:"Check your business name and field lengths."},400);
   await pool.query('INSERT INTO chat_business_settings ("userId",enabled,name,category,description,hours) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT ("userId") DO UPDATE SET enabled=EXCLUDED.enabled,name=EXCLUDED.name,category=EXCLUDED.category,description=EXCLUDED.description,hours=EXCLUDED.hours',[me,p.enabled,p.name,p.category,p.description,p.hours]);
   return json({ok:true});
  }
  if(body.action==="replies"){
   const replies=validateReplies(body.replies);if(!replies)return json({error:"Use unique titles and nonempty replies (20 maximum)."},400);
   await pool.query('INSERT INTO chat_business_settings ("userId",replies) VALUES ($1,$2::jsonb) ON CONFLICT ("userId") DO UPDATE SET replies=EXCLUDED.replies',[me,JSON.stringify(replies)]);
   return json({ok:true});
  }
  if(body.action==="label"&&validId(body.partner)&&body.partner!==me){
   if(body.label===""){await pool.query(clearLabelQuery,[me,body.partner]);return json({ok:true})}
   if(!validBusinessLabel(body.label))return json({error:"Unknown label."},400);
   const result=await pool.query(saveLabelQuery,[me,body.partner,body.label]);
   return result.rows.length?json({ok:true}):json({error:"This conversation is unavailable."},404);
  }
  return json({error:"Unknown action."},400);
 }catch{return json({error:"Business tools could not save. Try again."},503)}
}
