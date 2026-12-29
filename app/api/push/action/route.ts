import {auth} from "@/lib/auth";
import {db} from "@/lib/db";
import {messages,groupMembers,chatGroups,blockedUsers,user} from "@/lib/db/schema";
import {and,eq,isNull,or,sql} from "drizzle-orm";
import {notificationInput} from "@/lib/notification-actions";
export const runtime="nodejs";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export async function POST(request:Request){
 const origin=request.headers.get("origin");
 if(request.headers.get("sec-fetch-site")==="cross-site"||(origin&&origin!==new URL(request.url).origin))return json({error:"Forbidden"},403);
 if(!request.headers.get("content-type")?.includes("application/json"))return json({error:"Invalid request"},400);
 try{
  const input=notificationInput(await request.json().catch(()=>null));if(!input)return json({error:"Invalid request"},400);
  const session=await auth.api.getSession({headers:request.headers});
  const me=session?.user?.id;if(!me||me!==input.accountId)return json({error:"Sign in again"},401);
  const [message]=await db.select({senderId:messages.senderId,recipientId:messages.recipientId,groupId:messages.groupId,deletedAt:messages.deletedAt}).from(messages).where(eq(messages.id,input.messageId)).limit(1);
  if(!message||message.senderId===me||message.deletedAt)return json({error:"Message no longer available"},404);
  if(message.groupId!==null){
   if(input.action!=="reply")return json({error:"Only opening group replies is supported"},400);
   const [group]=await db.select({id:chatGroups.id,name:chatGroups.name,description:chatGroups.description,createdAt:chatGroups.createdAt,role:groupMembers.role}).from(groupMembers).innerJoin(chatGroups,eq(groupMembers.groupId,chatGroups.id)).where(and(eq(groupMembers.groupId,message.groupId),eq(groupMembers.userId,me))).limit(1);
   return group?json({ok:true,group}):json({error:"Conversation no longer available"},404);
  }
  if(message.recipientId!==me)return json({error:"Conversation no longer available"},404);
  const peer=message.senderId;
  const [blocked]=await db.select({id:blockedUsers.id}).from(blockedUsers).where(or(and(eq(blockedUsers.blockerId,me),eq(blockedUsers.blockedId,peer)),and(eq(blockedUsers.blockerId,peer),eq(blockedUsers.blockedId,me)))).limit(1);
  if(blocked)return json({error:"Conversation no longer available"},404);
  if(input.action==="read"){
   await db.update(messages).set({readAt:new Date()}).where(and(eq(messages.id,input.messageId),eq(messages.recipientId,me),eq(messages.senderId,peer),isNull(messages.readAt),isNull(messages.deletedAt)));
   return json({ok:true});
  }
  if(input.action==="mute"){
   // Shared with contact-profile preferences; preserve favorite and other settings.
   await db.execute(sql`INSERT INTO public.contact_chat_preferences ("userId","partnerId",muted) VALUES (${me},${peer},true) ON CONFLICT ("userId","partnerId") DO UPDATE SET muted=true`);
   return json({ok:true});
  }
  const [contact]=await db.select({id:user.id,name:user.name,image:user.image}).from(user).where(eq(user.id,peer)).limit(1);
  return contact?json({ok:true,person:{...contact,lastBody:null,lastAt:null}}):json({error:"Conversation no longer available"},404);
 }catch{return json({error:"Could not complete notification action"},503)}
}
