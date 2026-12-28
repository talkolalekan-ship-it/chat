"use server";
import {headers} from "next/headers";
import {after} from "next/server";
import {and,asc,eq,ilike,inArray,isNull,or,sql} from "drizzle-orm";
import {auth} from "@/lib/auth";
import {db} from "@/lib/db";
import {blockedUsers,chatGroups,contacts,groupMembers,messages,user} from "@/lib/db/schema";
import {sendPushToUser} from "@/lib/push";
type PickMode="forward"|"create"|"members";
type MemberAction="add"|"remove"|"admin"|"member";
async function account(expected:string){
 const session=await auth.api.getSession({headers:await headers()});
 if(!session?.user||session.user.id!==expected)throw Error("Sign in again.");
 return session.user.id;
}
const validId=(x:unknown):x is string=>typeof x==="string"&&x.length>0&&x.length<=200;
const validInt=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0&&x<=2147483647;
function allowed(me:string){
 const blocked=db.select({id:blockedUsers.id}).from(blockedUsers).where(or(and(eq(blockedUsers.blockerId,me),eq(blockedUsers.blockedId,user.id)),and(eq(blockedUsers.blockerId,user.id),eq(blockedUsers.blockedId,me))));
 return and(sql`${user.id} <> ${me}`,sql`not exists (${blocked})`);
}
function matchName(q:string){
 const digits=q.replace(/\D/g,"");
 if(/^\+?[\d\s().-]+$/.test(q)&&digits.length>=10&&digits.length<=15)return eq(user.phoneNumber,"+"+digits);
 return ilike(user.name,`%${q.replace(/[\\%_]/g,"\\$&")}%`);
}
export async function pickerPeople(expected:string,mode:PickMode,query:string,groupId?:number,action:MemberAction="add"){
 const me=await account(expected);
 const q=typeof query==="string"?query.trim().slice(0,80):"";
 if(!["forward","create","members"].includes(mode))return [];
 if(mode==="members"){
  if(!validInt(groupId))return [];
  const [admin]=await db.select({role:groupMembers.role}).from(groupMembers).where(and(eq(groupMembers.groupId,groupId),eq(groupMembers.userId,me))).limit(1);
  if(admin?.role!=="admin")throw Error("Only group administrators can manage members.");
  if(action!=="add"){
   const [group]=await db.select({creator:chatGroups.createdBy}).from(chatGroups).where(eq(chatGroups.id,groupId)).limit(1);
   if(!group)return [];
   return db.select({id:user.id,name:user.name,image:user.image,role:groupMembers.role}).from(groupMembers).innerJoin(user,eq(user.id,groupMembers.userId)).where(and(eq(groupMembers.groupId,groupId),sql`${user.id} <> ${group.creator}`,q?ilike(user.name,`%${q.replace(/[\\%_]/g,"\\$&")}%`):undefined)).orderBy(asc(user.name),asc(user.id)).limit(100);
  }
 }
 const own=db.select({id:contacts.id}).from(contacts).where(and(eq(contacts.userId,me),eq(contacts.contactUserId,user.id)));
 // Correlated EXISTS keeps one row per person even with many messages.
 // Only direct chats involving the signed-in account qualify (not shared groups).
 const sent=db.select({id:messages.id}).from(messages).where(and(isNull(messages.groupId),eq(messages.senderId,me),eq(messages.recipientId,user.id)));
 const received=db.select({id:messages.id}).from(messages).where(and(isNull(messages.groupId),eq(messages.recipientId,me),eq(messages.senderId,user.id)));
 const known=or(sql`exists (${own})`,sql`exists (${sent})`,sql`exists (${received})`);
 const current=mode==="members"&&validInt(groupId)?db.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,groupId),eq(groupMembers.userId,user.id))):null;
 return db.select({id:user.id,name:user.name,image:user.image,role:sql<string|null>`null`}).from(user)
  .where(and(allowed(me),mode==="forward"?sql`exists (${own})`:q.length<2?known:undefined,q.length>=2?matchName(q):undefined,current?sql`not exists (${current})`:undefined))
  .orderBy(mode==="forward"?asc(user.name):sql`case when ${known} then 0 else 1 end`,asc(user.name),asc(user.id)).limit(100);
}

export async function forwardByContact(expected:string,messageId:number,targetId:string){
 const me=await account(expected);
 if(!validInt(messageId)||!validId(targetId))return {ok:false,error:"Invalid message or recipient."};
 const result=await db.transaction(async tx=>{
  const [target]=await tx.select({id:user.id}).from(contacts).innerJoin(user,eq(user.id,contacts.contactUserId)).where(and(eq(contacts.userId,me),eq(user.id,targetId),allowed(me))).limit(1);
  if(!target)return {ok:false,error:"That contact is unavailable."} as const;
  const [source]=await tx.select().from(messages).where(and(eq(messages.id,messageId),isNull(messages.deletedAt))).limit(1).for("share");
  if(!source)return {ok:false,error:"Message unavailable."} as const;
  if(source.groupId!==null){
   const [member]=await tx.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,source.groupId),eq(groupMembers.userId,me))).limit(1).for("share");
   if(!member)return {ok:false,error:"Message unavailable."} as const;
  }else if(source.senderId!==me&&source.recipientId!==me)return {ok:false,error:"Message unavailable."} as const;
  const [saved]=await tx.insert(messages).values({senderId:me,recipientId:targetId,body:source.body,attachmentUrl:source.attachmentUrl,attachmentType:source.attachmentType,attachmentName:source.attachmentName,attachmentSize:source.attachmentSize,forwardedFromId:source.id}).returning({id:messages.id});
  return {ok:true,messageId:saved.id} as const;
 });
 if(result.ok){const notify=async()=>{try{await sendPushToUser(targetId,{title:"New message",body:"You have a new message.",url:"/",tag:"chat-message-"+result.messageId,kind:"message"})}catch{}};try{after(notify)}catch{await notify()}}
 return result;
}

export async function createGroupByIds(expected:string,nameInput:string,ids:string[]){
 const me=await account(expected);
 const name=typeof nameInput==="string"?nameInput.trim():"";
 if(name.length<2||name.length>60)return {ok:false,error:"Group name must be 2–60 characters."};
 if(!Array.isArray(ids)||!ids.length||ids.length>49||!ids.every(validId))return {ok:false,error:"Choose 1–49 people."};
 const unique=[...new Set(ids)].filter(id=>id!==me);
 if(!unique.length)return {ok:false,error:"Choose at least one person."};
 return db.transaction(async tx=>{
  const people=await tx.select({id:user.id}).from(user).where(and(inArray(user.id,unique),allowed(me)));
  if(people.length!==unique.length)return {ok:false,error:"One or more selected people are unavailable."} as const;
  const [group]=await tx.insert(chatGroups).values({name,createdBy:me}).returning({id:chatGroups.id});
  await tx.insert(groupMembers).values([{groupId:group.id,userId:me,role:"admin"},...unique.map(userId=>({groupId:group.id,userId,role:"member"}))]);
  return {ok:true,groupId:group.id} as const;
 });
}
export async function manageGroupById(expected:string,groupId:number,targetId:string,action:MemberAction){
 const me=await account(expected);
 if(!validInt(groupId)||!validId(targetId)||!["add","remove","admin","member"].includes(action))return {ok:false,error:"Invalid group member request."};
 return db.transaction(async tx=>{
  const [group]=await tx.select({creator:chatGroups.createdBy}).from(chatGroups).where(eq(chatGroups.id,groupId)).limit(1).for("update");
  if(!group)return {ok:false,error:"Group unavailable."} as const;
  const [admin]=await tx.select({role:groupMembers.role}).from(groupMembers).where(and(eq(groupMembers.groupId,groupId),eq(groupMembers.userId,me))).limit(1);
  if(admin?.role!=="admin")return {ok:false,error:"Only group administrators can manage members."} as const;
  if(targetId===group.creator)return {ok:false,error:"The group creator cannot be changed."} as const;
  if(action==="add"){
   const [target]=await tx.select({id:user.id}).from(user).where(and(eq(user.id,targetId),allowed(me))).limit(1);
   if(!target)return {ok:false,error:"That person is unavailable."} as const;
   await tx.insert(groupMembers).values({groupId,userId:targetId,role:"member"}).onConflictDoNothing();
  }else{
   const [member]=await tx.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,groupId),eq(groupMembers.userId,targetId))).limit(1);
   if(!member)return {ok:false,error:"That person is no longer a member."} as const;
   if(action==="remove")await tx.delete(groupMembers).where(eq(groupMembers.id,member.id));
   else await tx.update(groupMembers).set({role:action}).where(eq(groupMembers.id,member.id));
  }
  return {ok:true} as const;
 });
}
