"use server";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { and, asc, count, desc, eq, exists, gt, ilike, inArray, isNull, or } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { blockedUsers, callSignals, calls, chatGroups, contacts, groupMembers, messageReactions, messages, statuses, typingStates, user, userPresence, userReports } from "@/lib/db/schema";
import { sendPushToUser } from "@/lib/push";

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) throw new Error("Please sign in to continue.");
  return session.user.id;
}
async function directBlocked(a:string,b:string){
  const [blocked]=await db.select({id:blockedUsers.id}).from(blockedUsers)
    .where(or(and(eq(blockedUsers.blockerId,a),eq(blockedUsers.blockedId,b)),and(eq(blockedUsers.blockerId,b),eq(blockedUsers.blockedId,a)))).limit(1);
  return !!blocked;
}
export async function getChats() {
  const me = await currentUser();
  const rows = await db.select({
    id:user.id, name:user.name, image:user.image, lastBody:messages.body,
    lastAt:messages.createdAt
  }).from(user).leftJoin(contacts, and(eq(contacts.contactUserId,user.id),eq(contacts.userId,me)))
    .leftJoin(messages, or(and(eq(messages.senderId,me),eq(messages.recipientId,user.id)),and(eq(messages.senderId,user.id),eq(messages.recipientId,me))))
    .where(or(eq(contacts.userId,me),eq(messages.senderId,me),eq(messages.recipientId,me)))
    .orderBy(asc(user.name),desc(messages.createdAt)).limit(500);
  const blocked=await db.select({blockerId:blockedUsers.blockerId,blockedId:blockedUsers.blockedId}).from(blockedUsers).where(or(eq(blockedUsers.blockerId,me),eq(blockedUsers.blockedId,me)));
  const blockedIds=new Set(blocked.map(b=>b.blockerId===me?b.blockedId:b.blockerId));
  const map = new Map<string, typeof rows[number]>();
  // Rows are ordered newest-first within each person, so keep the newest
  // conversation preview instead of allowing an older joined message to overwrite it.
  for (const row of rows) if (row.id !== me && !blockedIds.has(row.id) && !map.has(row.id)) map.set(row.id,row);
  const unread=await db.select({senderId:messages.senderId,total:count(messages.id)}).from(messages).where(and(eq(messages.recipientId,me),isNull(messages.readAt))).groupBy(messages.senderId);
  const unreadMap=new Map(unread.map(item=>[item.senderId,Number(item.total)]));
  return [...map.values()]
    .map(person=>({...person,unreadCount:unreadMap.get(person.id)||0}))
    .sort((a,b)=>(b.lastAt?.getTime()??0)-(a.lastAt?.getTime()??0)||a.name.localeCompare(b.name));
}
export async function getMessages(partnerId:string) {
  const me=await currentUser();
  await db.update(messages).set({readAt:new Date()}).where(and(eq(messages.senderId,partnerId),eq(messages.recipientId,me),isNull(messages.readAt)));
  const rows=await db.select().from(messages).where(or(and(eq(messages.senderId,me),eq(messages.recipientId,partnerId)),and(eq(messages.senderId,partnerId),eq(messages.recipientId,me)))).orderBy(asc(messages.createdAt),asc(messages.id)).limit(500);
  const ids=rows.map(m=>m.id);
  const reactions=ids.length?await db.select().from(messageReactions).where(inArray(messageReactions.messageId,ids)):[];
  return rows.map(m=>({id:m.id,body:m.body,fromMe:m.senderId===me,createdAt:m.createdAt.toISOString(),read:!!m.readAt,edited:!!m.editedAt,deleted:!!m.deletedAt,replyToId:m.replyToId,attachmentUrl:m.attachmentUrl,attachmentType:m.attachmentType,attachmentName:m.attachmentName,reactions:reactions.filter(r=>r.messageId===m.id).map(r=>({emoji:r.emoji,userId:r.userId}))}));
}
export async function sendMessage(partnerId:string, bodyInput:string, replyToId?:number) {
  const me=await currentUser(); const body=bodyInput.trim();
  if(!body || body.length>4000 || partnerId===me) return {ok:false,error:"Check your message and try again."};
  const [recipient]=await db.select({id:user.id}).from(user).where(eq(user.id,partnerId)).limit(1);
  if(!recipient) return {ok:false,error:"That account was not found."};
  if(await directBlocked(me,partnerId))return {ok:false,error:"This conversation is unavailable."};
  if(replyToId){const [source]=await db.select({id:messages.id,senderId:messages.senderId,recipientId:messages.recipientId}).from(messages).where(eq(messages.id,replyToId)).limit(1);if(!source||!((source.senderId===me&&source.recipientId===partnerId)||(source.senderId===partnerId&&source.recipientId===me)))return {ok:false,error:"Reply target is not in this conversation."};}
  await db.insert(messages).values({senderId:me,recipientId:partnerId,body,replyToId:replyToId||null});
  await sendPushToUser(partnerId,{title:"New message",body:"You have a new message.",url:"/",tag:"chat-message-"+me,kind:"message"});
  return {ok:true};
}
export async function addContact(phoneInput:string) {
  const me=await currentUser(); const raw=phoneInput.trim(); const digits=raw.replace(/\D/g,"");
  if(!raw.startsWith("+")||digits.length<10||digits.length>15)return {ok:false,error:"Enter the full international phone number, starting with + and country code."};
  const [target]=await db.select({id:user.id}).from(user).where(eq(user.phoneNumber,"+"+digits)).limit(1);
  if(!target || target.id===me || await directBlocked(me,target.id)) return {ok:false,error:"No matching Chat account found."};
  await db.insert(contacts).values({userId:me,contactUserId:target.id}).onConflictDoNothing();
  return {ok:true};
}
export async function createGroup(nameInput:string, memberEmails:string[]) {
  const me=await currentUser();
  const name=nameInput.trim();
  if(name.length<2 || name.length>60) return {ok:false,error:"Group name must be 2–60 characters."};
  const emails=[...new Set(memberEmails.map(e=>e.trim().toLowerCase()).filter(Boolean))].slice(0,49);
  const people=emails.length?await db.select({id:user.id,email:user.email}).from(user).where(inArray(user.email,emails)):[];
  const memberIds=[...new Set([me,...people.map(p=>p.id)])];
  if(memberIds.length<2) return {ok:false,error:"Add at least one registered member by email."};
  const [group]=await db.insert(chatGroups).values({name,createdBy:me}).returning({id:chatGroups.id});
  await db.insert(groupMembers).values(memberIds.map(userId=>({groupId:group.id,userId,role:userId===me?"admin":"member"})));
  return {ok:true,groupId:group.id};
}
export async function getGroups() {
  const me=await currentUser();
  const rows=await db.select({id:chatGroups.id,name:chatGroups.name,description:chatGroups.description,createdAt:chatGroups.createdAt})
    .from(chatGroups).innerJoin(groupMembers,eq(groupMembers.groupId,chatGroups.id))
    .where(eq(groupMembers.userId,me)).orderBy(desc(chatGroups.updatedAt));
  return rows;
}
export async function getGroupMessages(groupId:number) {
  const me=await currentUser();
  const [membership]=await db.select({id:groupMembers.id}).from(groupMembers)
    .where(and(eq(groupMembers.groupId,groupId),eq(groupMembers.userId,me))).limit(1);
  if(!membership) return [];
  const rows=await db.select({id:messages.id,body:messages.body,senderId:messages.senderId,senderName:user.name,createdAt:messages.createdAt,attachmentUrl:messages.attachmentUrl,attachmentType:messages.attachmentType,attachmentName:messages.attachmentName,replyToId:messages.replyToId,editedAt:messages.editedAt,deletedAt:messages.deletedAt})
    .from(messages).innerJoin(user,eq(user.id,messages.senderId))
    .where(eq(messages.groupId,groupId)).orderBy(asc(messages.createdAt),asc(messages.id)).limit(500);
  const ids=rows.map(m=>m.id);
  const reactions=ids.length?await db.select().from(messageReactions).where(inArray(messageReactions.messageId,ids)):[];
  return rows.map(m=>({id:m.id,body:m.body,fromMe:m.senderId===me,senderName:m.senderName,createdAt:m.createdAt.toISOString(),replyToId:m.replyToId,attachmentUrl:m.attachmentUrl,attachmentType:m.attachmentType,attachmentName:m.attachmentName,edited:!!m.editedAt,deleted:!!m.deletedAt,reactions:reactions.filter(r=>r.messageId===m.id).map(r=>({emoji:r.emoji,userId:r.userId}))}));
}
export async function sendGroupMessage(groupId:number, bodyInput:string, replyToId?:number) {
  const me=await currentUser(); const body=bodyInput.trim();
  if(!body || body.length>4000) return {ok:false,error:"Check your message and try again."};
  const [membership]=await db.select({id:groupMembers.id}).from(groupMembers)
    .where(and(eq(groupMembers.groupId,groupId),eq(groupMembers.userId,me))).limit(1);
  if(!membership) return {ok:false,error:"You are not a member of this group."};
  if(replyToId){const [source]=await db.select({id:messages.id,groupId:messages.groupId}).from(messages).where(eq(messages.id,replyToId)).limit(1);if(!source||source.groupId!==groupId)return {ok:false,error:"Reply target is not in this group."};}
  await db.insert(messages).values({senderId:me,groupId,body,replyToId:replyToId||null});
  await db.update(chatGroups).set({updatedAt:new Date()}).where(eq(chatGroups.id,groupId));
  const members=await db.select({userId:groupMembers.userId}).from(groupMembers).where(eq(groupMembers.groupId,groupId));
  await Promise.all(members.filter(member=>member.userId!==me).map(member=>sendPushToUser(member.userId,{title:"New group message",body:"There is a new message in your group.",url:"/",tag:"chat-group-"+groupId,kind:"group"})));
  return {ok:true};
}
export async function publishStatus(textInput:string,privacyInput:"everyone"|"contacts"="contacts") {
  const me=await currentUser(); const body=textInput.trim();
  if(!body || body.length>500) return {ok:false,error:"Status must be 1–500 characters."};
  await db.insert(statuses).values({userId:me,text:body,privacy:privacyInput==="everyone"?"everyone":"contacts",mediaType:"text",expiresAt:new Date(Date.now()+24*60*60*1000)});
  return {ok:true};
}
export async function getStatuses() {
  const me=await currentUser();
  const rows=await db.select({id:statuses.id,userId:statuses.userId,name:user.name,text:statuses.text,mediaUrl:statuses.mediaUrl,mediaType:statuses.mediaType,createdAt:statuses.createdAt,expiresAt:statuses.expiresAt})
    .from(statuses).innerJoin(user,eq(user.id,statuses.userId))
    .where(and(gt(statuses.expiresAt,new Date()),or(eq(statuses.userId,me),eq(statuses.privacy,"everyone"),exists(db.select({id:contacts.id}).from(contacts).where(or(and(eq(contacts.userId,statuses.userId),eq(contacts.contactUserId,me)),and(eq(contacts.userId,me),eq(contacts.contactUserId,statuses.userId)))))))).orderBy(desc(statuses.createdAt)).limit(200);
  return rows.map(s=>({...s,own:s.userId===me,createdAt:s.createdAt.toISOString(),expiresAt:s.expiresAt.toISOString()}));
}

export async function editMessage(messageId:number, bodyInput:string) {
  const me=await currentUser();const body=bodyInput.trim();
  if(!Number.isInteger(messageId)||!body||body.length>4000) return {ok:false,error:"Message text is invalid."};
  const [message]=await db.select().from(messages).where(and(eq(messages.id,messageId),eq(messages.senderId,me),isNull(messages.deletedAt))).limit(1);
  if(!message) return {ok:false,error:"Message not found or cannot be edited."};
  await db.update(messages).set({body,editedAt:new Date()}).where(eq(messages.id,messageId));
  return {ok:true};
}
export async function deleteMessage(messageId:number) {
  const me=await currentUser();
  const [message]=await db.select({id:messages.id}).from(messages).where(and(eq(messages.id,messageId),eq(messages.senderId,me),isNull(messages.deletedAt))).limit(1);
  if(!message) return {ok:false,error:"Message not found or cannot be deleted."};
  await db.update(messages).set({body:"This message was deleted",deletedAt:new Date()}).where(eq(messages.id,messageId));
  return {ok:true};
}
export async function toggleReaction(messageId:number, emoji:string) {
  const me=await currentUser();
  if(!Number.isInteger(messageId)||!["👍","❤️","😂","😮","😢","🙏"].includes(emoji)) return {ok:false,error:"Unsupported reaction."};
  const [message]=await db.select({id:messages.id,senderId:messages.senderId,recipientId:messages.recipientId,groupId:messages.groupId}).from(messages).where(eq(messages.id,messageId)).limit(1);
  if(!message) return {ok:false,error:"Message not found."};
  if(message.groupId!==null){
    const [member]=await db.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,message.groupId),eq(groupMembers.userId,me))).limit(1);
    if(!member) return {ok:false,error:"You are not a member of this group."};
  } else if(message.senderId!==me && message.recipientId!==me) return {ok:false,error:"You cannot react to this message."};
  const [existing]=await db.select({id:messageReactions.id}).from(messageReactions).where(and(eq(messageReactions.messageId,messageId),eq(messageReactions.userId,me),eq(messageReactions.emoji,emoji))).limit(1);
  if(existing) await db.delete(messageReactions).where(eq(messageReactions.id,existing.id));
  else await db.insert(messageReactions).values({messageId,userId:me,emoji});
  return {ok:true};
}

export async function sendAttachment(input:{recipientId?:string;groupId?:number;url:string;mimeType:string;name:string;size:number;caption?:string}) {
  const me=await currentUser();
  const cloudName=process.env.CLOUDINARY_CLOUD_NAME;
  let parsed:URL;
  try{parsed=new URL(input.url)}catch{return {ok:false,error:"Invalid media URL."}}
  if(!cloudName||parsed.protocol!=="https:"||parsed.hostname!=="res.cloudinary.com"||!parsed.pathname.startsWith(`/${cloudName}/`))return {ok:false,error:"Media URL is not trusted."};
  if(!Number.isInteger(input.size)||input.size<1||input.size>25*1024*1024)return {ok:false,error:"Files must be 25 MB or smaller."};
  if(!/^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|quicktime)|audio\/(mpeg|mp4|webm|ogg)|application\/(pdf|msword|vnd\.openxmlformats-officedocument\.wordprocessingml\.document|vnd\.ms-excel|vnd\.openxmlformats-officedocument\.spreadsheetml\.sheet|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.presentationml\.presentation|zip)|text\/(plain|csv))$/.test(input.mimeType))return {ok:false,error:"Supported files: images, videos, audio, PDF, Word, Excel, PowerPoint, TXT, CSV and ZIP."};
  const name=input.name.trim().slice(0,180);
  if(!name)return {ok:false,error:"File name is required."};
  const caption=(input.caption||"").trim().slice(0,1000);
  if(input.groupId){
    const [member]=await db.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,input.groupId),eq(groupMembers.userId,me))).limit(1);
    if(!member)return {ok:false,error:"You are not a member of this group."};
    await db.insert(messages).values({senderId:me,groupId:input.groupId,body:caption||name,attachmentUrl:input.url,attachmentType:input.mimeType,attachmentName:name,attachmentSize:input.size});
    const members=await db.select({userId:groupMembers.userId}).from(groupMembers).where(eq(groupMembers.groupId,input.groupId));
    await Promise.all(members.filter(member=>member.userId!==me).map(member=>sendPushToUser(member.userId,{title:"New group attachment",body:"A group member shared a file.",url:"/",tag:"chat-group-"+input.groupId,kind:"group"})));
  }else if(input.recipientId){
    if(input.recipientId===me)return {ok:false,error:"Invalid recipient."};
    const [recipient]=await db.select({id:user.id}).from(user).where(eq(user.id,input.recipientId)).limit(1);
    if(!recipient)return {ok:false,error:"Recipient not found."};
    if(await directBlocked(me,input.recipientId))return {ok:false,error:"This conversation is unavailable."};
    await db.insert(messages).values({senderId:me,recipientId:input.recipientId,body:caption||name,attachmentUrl:input.url,attachmentType:input.mimeType,attachmentName:name,attachmentSize:input.size});
    await sendPushToUser(input.recipientId,{title:"New attachment",body:"You received a file.",url:"/",tag:"chat-message-"+me,kind:"message"});
  }else return {ok:false,error:"Choose a conversation."};
  return {ok:true};
}
export async function publishMediaStatus(input:{url:string;mimeType:string;name:string;size:number;privacy?:"everyone"|"contacts"}) {
  const me=await currentUser();
  const cloudName=process.env.CLOUDINARY_CLOUD_NAME;
  let parsed:URL;
  try{parsed=new URL(input.url)}catch{return {ok:false,error:"Invalid media URL."}}
  if(!cloudName||parsed.protocol!=="https:"||parsed.hostname!=="res.cloudinary.com"||!parsed.pathname.startsWith(`/${cloudName}/`))return {ok:false,error:"Media URL is not trusted."};
  if(!Number.isInteger(input.size)||input.size<1||input.size>25*1024*1024)return {ok:false,error:"Files must be 25 MB or smaller."};
  if(!(input.mimeType.startsWith("image/")||input.mimeType.startsWith("video/")))return {ok:false,error:"Statuses support images and videos only."};
  await db.insert(statuses).values({userId:me,mediaUrl:input.url,mediaType:input.mimeType.startsWith("video/")?"video":"image",privacy:input.privacy==="everyone"?"everyone":"contacts",text:input.name.slice(0,180),expiresAt:new Date(Date.now()+24*60*60*1000)});
  return {ok:true};
}

export async function searchUsers(queryInput:string) {
  const me=await currentUser();const query=queryInput.trim().slice(0,80);
  if(query.length<2)return [];
  const digits=query.replace(/\D/g,"");
  const blocked=await db.select({id:blockedUsers.blockedId}).from(blockedUsers).where(eq(blockedUsers.blockerId,me));
  const blockedIds=blocked.map(x=>x.id);
  const conditions=[ilike(user.name,`%${query}%`)];
  if(digits.length>=4)conditions.push(eq(user.phoneNumber,"+"+digits));
  const rows=await db.select({id:user.id,name:user.name,email:user.email,phoneNumber:user.phoneNumber,image:user.image,about:user.about})
    .from(user).where(or(...conditions)).limit(30);
  return rows.filter(person=>person.id!==me&&!blockedIds.includes(person.id));
}
export async function updateProfile(input:{name:string;about:string;image?:string|null}) {
  const me=await currentUser();const name=input.name.trim().slice(0,80);const about=input.about.trim().slice(0,160);
  if(name.length<2)return {ok:false,error:"Name must be at least 2 characters."};
  let image:string|null|undefined=input.image;
  if(image){try{const url=new URL(image);if(url.protocol!=="https:"||url.hostname!=="res.cloudinary.com")return {ok:false,error:"Profile photos must use approved media storage."}}catch{return {ok:false,error:"Invalid profile photo URL."}}}
  await db.update(user).set({name,about,...(image!==undefined?{image}:{}),updatedAt:new Date()}).where(eq(user.id,me));
  return {ok:true};
}
export async function blockUser(targetId:string) {
  const me=await currentUser();if(!targetId||targetId===me)return {ok:false,error:"Invalid account."};
  const [target]=await db.select({id:user.id}).from(user).where(eq(user.id,targetId)).limit(1);
  if(!target)return {ok:false,error:"Account not found."};
  await db.insert(blockedUsers).values({blockerId:me,blockedId:targetId}).onConflictDoNothing();
  await db.delete(contacts).where(or(and(eq(contacts.userId,me),eq(contacts.contactUserId,targetId)),and(eq(contacts.userId,targetId),eq(contacts.contactUserId,me))));
  return {ok:true};
}
export async function reportUser(targetId:string,reason:string,detailsInput:string) {
  const me=await currentUser();const allowed=["spam","harassment","impersonation","inappropriate content","other"];
  if(!targetId||targetId===me||!allowed.includes(reason))return {ok:false,error:"Choose a valid report reason."};
  const [target]=await db.select({id:user.id}).from(user).where(eq(user.id,targetId)).limit(1);
  if(!target)return {ok:false,error:"Account not found."};
  await db.insert(userReports).values({reporterId:me,reportedUserId:targetId,reason,details:detailsInput.trim().slice(0,1000)||null});
  return {ok:true};
}

export async function getGroupMembers(groupId:number) {
  const me=await currentUser();
  const [mine]=await db.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,groupId),eq(groupMembers.userId,me))).limit(1);
  if(!mine)return [];
  return db.select({userId:user.id,name:user.name,email:user.email,image:user.image,role:groupMembers.role})
    .from(groupMembers).innerJoin(user,eq(user.id,groupMembers.userId)).where(eq(groupMembers.groupId,groupId)).orderBy(asc(groupMembers.joinedAt));
}
export async function manageGroupMember(input:{groupId:number;email:string;action:"add"|"remove"|"admin"|"member"}) {
  const me=await currentUser();
  const [group]=await db.select({createdBy:chatGroups.createdBy}).from(chatGroups).where(eq(chatGroups.id,input.groupId)).limit(1);
  if(!group)return {ok:false,error:"Group not found."};
  const [admin]=await db.select({role:groupMembers.role}).from(groupMembers).where(and(eq(groupMembers.groupId,input.groupId),eq(groupMembers.userId,me))).limit(1);
  if(!admin||admin.role!=="admin")return {ok:false,error:"Only group administrators can manage members."};
  const email=input.email.trim().toLowerCase();
  const [target]=await db.select({id:user.id}).from(user).where(eq(user.email,email)).limit(1);
  if(!target)return {ok:false,error:"Registered user not found."};
  if(input.action==="add"){
    await db.insert(groupMembers).values({groupId:input.groupId,userId:target.id,role:"member"}).onConflictDoNothing();
    return {ok:true};
  }
  if(target.id===group.createdBy&&input.action==="remove")return {ok:false,error:"The group creator cannot be removed."};
  const [membership]=await db.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,input.groupId),eq(groupMembers.userId,target.id))).limit(1);
  if(!membership)return {ok:false,error:"That person is not a group member."};
  if(input.action==="remove")await db.delete(groupMembers).where(eq(groupMembers.id,membership.id));
  else await db.update(groupMembers).set({role:input.action}).where(eq(groupMembers.id,membership.id));
  return {ok:true};
}

export async function updateProfilePhoto(imageInput:string) {
  const me=await currentUser();let url:URL;
  try{url=new URL(imageInput)}catch{return {ok:false,error:"Invalid profile photo URL."}}
  const cloudName=process.env.CLOUDINARY_CLOUD_NAME;
  if(!cloudName||url.protocol!=="https:"||url.hostname!=="res.cloudinary.com"||!url.pathname.startsWith(`/${cloudName}/image/`))return {ok:false,error:"Profile photos must be uploaded to approved image storage."};
  await db.update(user).set({image:imageInput,updatedAt:new Date()}).where(eq(user.id,me));
  return {ok:true};
}

export async function startCall(calleeId:string,kind:"audio"|"video") {
  const callerId=await currentUser();
  if(callerId===calleeId||await directBlocked(callerId,calleeId))return {ok:false,error:"This contact is unavailable."};
  const [callee]=await db.select({id:user.id}).from(user).where(eq(user.id,calleeId)).limit(1);
  if(!callee)return {ok:false,error:"Contact not found."};
  const [existing]=await db.select({id:calls.id}).from(calls).where(and(or(eq(calls.callerId,callerId),eq(calls.calleeId,callerId)),or(eq(calls.callerId,calleeId),eq(calls.calleeId,calleeId)),eq(calls.status,"ringing"))).limit(1);
  if(existing)return {ok:false,error:"One of you is already receiving a call."};
  const [call]=await db.insert(calls).values({callerId,calleeId,kind,status:"ringing"}).returning({id:calls.id});
  await sendPushToUser(calleeId,{title:"Incoming "+(kind==="video"?"video":"voice")+" call",body:"You are receiving a call.",url:"/",tag:"chat-call-"+call.id,kind:"call"});
  return {ok:true,callId:call.id};
}
export async function getIncomingCalls() {
  const me=await currentUser();
  return db.select({id:calls.id,callerId:calls.callerId,callerName:user.name,kind:calls.kind,createdAt:calls.createdAt})
    .from(calls).innerJoin(user,eq(user.id,calls.callerId))
    .where(and(eq(calls.calleeId,me),eq(calls.status,"ringing"))).orderBy(desc(calls.createdAt)).limit(5);
}
export async function getCallSignals(callId:number,afterId:number) {
  const me=await currentUser();
  const [call]=await db.select({callerId:calls.callerId,calleeId:calls.calleeId,status:calls.status}).from(calls).where(eq(calls.id,callId)).limit(1);
  if(!call||(call.callerId!==me&&call.calleeId!==me))return [];
  return db.select({id:callSignals.id,kind:callSignals.kind,payload:callSignals.payload,senderId:callSignals.senderId})
    .from(callSignals).where(and(eq(callSignals.callId,callId),eq(callSignals.recipientId,me),gt(callSignals.id,afterId))).orderBy(asc(callSignals.id)).limit(100);
}
export async function sendCallSignal(input:{callId:number;kind:"offer"|"answer"|"ice";payload:string}) {
  const me=await currentUser();
  if(!Number.isInteger(input.callId)||!["offer","answer","ice"].includes(input.kind)||input.payload.length>16000)return {ok:false,error:"Invalid call signal."};
  let parsed:unknown;try{parsed=JSON.parse(input.payload)}catch{return {ok:false,error:"Invalid call signal payload."}}
  if(!parsed||typeof parsed!=="object")return {ok:false,error:"Invalid call signal payload."};
  const [call]=await db.select().from(calls).where(eq(calls.id,input.callId)).limit(1);
  if(!call||(call.callerId!==me&&call.calleeId!==me)||!["ringing","accepted"].includes(call.status))return {ok:false,error:"Call is no longer active."};
  const recipientId=call.callerId===me?call.calleeId:call.callerId;
  await db.insert(callSignals).values({callId:call.id,senderId:me,recipientId,kind:input.kind,payload:input.payload});
  return {ok:true};
}
export async function updateCallStatus(callId:number,status:"accepted"|"rejected"|"ended") {
  const me=await currentUser();
  const [call]=await db.select().from(calls).where(eq(calls.id,callId)).limit(1);
  if(!call||(call.callerId!==me&&call.calleeId!==me))return {ok:false,error:"Call not found."};
  if(status==="accepted"||status==="rejected"){
    if(call.calleeId!==me||call.status!=="ringing")return {ok:false,error:"This call cannot be answered."};
    await db.update(calls).set({status,...(status==="accepted"?{answeredAt:new Date()}:{endedAt:new Date()})}).where(eq(calls.id,callId));
    await db.insert(callSignals).values({callId,senderId:me,recipientId:call.callerId,kind:"status",payload:JSON.stringify({status})});
    if(status==="rejected")await sendPushToUser(call.callerId,{title:"Missed call",body:"You have a missed call.",url:"/",tag:"chat-missed-call-"+call.id,kind:"call"});
  }else{
    if(!["ringing","accepted"].includes(call.status))return {ok:false,error:"Call already ended."};
    await db.update(calls).set({status:"ended",endedAt:new Date()}).where(eq(calls.id,callId));
    const other=call.callerId===me?call.calleeId:call.callerId;
    await db.insert(callSignals).values({callId,senderId:me,recipientId:other,kind:"status",payload:JSON.stringify({status:"ended"})});
  }
  return {ok:true};
}
export async function getCallHistory() {
  const me=await currentUser();
  const rows=await db.select({id:calls.id,callerId:calls.callerId,calleeId:calls.calleeId,kind:calls.kind,status:calls.status,createdAt:calls.createdAt,callerName:user.name})
    .from(calls).innerJoin(user,eq(user.id,calls.callerId))
    .where(or(eq(calls.callerId,me),eq(calls.calleeId,me))).orderBy(desc(calls.createdAt)).limit(50);
  const partnerIds=[...new Set(rows.map(row=>row.callerId===me?row.calleeId:row.callerId))];
  const partners=partnerIds.length?await db.select({id:user.id,name:user.name}).from(user).where(inArray(user.id,partnerIds)):[];
  const names=new Map(partners.map(p=>[p.id,p.name]));
  return rows.map(row=>({...row,partnerId:row.callerId===me?row.calleeId:row.callerId,partnerName:names.get(row.callerId===me?row.calleeId:row.callerId)||"Unknown contact",direction:row.callerId===me?"outgoing":"incoming"}));
}

export async function getCallIceServers() {
  const me=await currentUser();
  const servers:RTCIceServer[]=[{urls:"stun:stun.l.google.com:19302"}];
  const turnUrl=process.env.TURN_URL,secret=process.env.TURN_SHARED_SECRET;
  if(turnUrl&&secret){
    const username=`${Math.floor(Date.now()/1000)+3600}:${me}`;
    const credential=createHmac("sha1",secret).update(username).digest("base64");
    servers.push({urls:turnUrl,username,credential});
  }
  return servers;
}

export async function getMyProfile() {
  const me=await currentUser();
  const [profile]=await db.select({id:user.id,name:user.name,email:user.email,image:user.image,about:user.about}).from(user).where(eq(user.id,me)).limit(1);
  return profile;
}
export async function getBlockedUsers() {
  const me=await currentUser();
  return db.select({id:user.id,name:user.name,email:user.email,image:user.image}).from(blockedUsers)
    .innerJoin(user,eq(user.id,blockedUsers.blockedId)).where(eq(blockedUsers.blockerId,me)).orderBy(asc(user.name));
}
export async function unblockUser(targetId:string) {
  const me=await currentUser();
  await db.delete(blockedUsers).where(and(eq(blockedUsers.blockerId,me),eq(blockedUsers.blockedId,targetId)));
  return {ok:true};
}

export async function forwardMessage(messageId:number,targetEmail:string) {
  const me=await currentUser();const email=targetEmail.trim().toLowerCase();
  const [target]=await db.select({id:user.id}).from(user).where(eq(user.email,email)).limit(1);
  if(!target||target.id===me||await directBlocked(me,target.id))return {ok:false,error:"Recipient not available."};
  const [source]=await db.select().from(messages).where(eq(messages.id,messageId)).limit(1);
  if(!source)return {ok:false,error:"Message not found."};
  let allowed=false;
  if(source.groupId!==null){const [member]=await db.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,source.groupId),eq(groupMembers.userId,me))).limit(1);allowed=!!member}
  else allowed=source.senderId===me||source.recipientId===me;
  if(!allowed)return {ok:false,error:"You cannot forward this message."};
  await db.insert(messages).values({senderId:me,recipientId:target.id,body:source.body,attachmentUrl:source.attachmentUrl,attachmentType:source.attachmentType,attachmentName:source.attachmentName,attachmentSize:source.attachmentSize,forwardedFromId:source.id});
  return {ok:true};
}

export async function heartbeat() {
  const me=await currentUser();
  await db.insert(userPresence).values({userId:me,lastSeen:new Date()}).onConflictDoUpdate({target:userPresence.userId,set:{lastSeen:new Date()}});
  return {ok:true};
}
export async function getUserPresence(targetId:string) {
  const me=await currentUser();
  if(!targetId||targetId===me||await directBlocked(me,targetId))return {online:false,lastSeen:null};
  const [presence]=await db.select({lastSeen:userPresence.lastSeen}).from(userPresence).where(eq(userPresence.userId,targetId)).limit(1);
  if(!presence)return {online:false,lastSeen:null};
  return {online:presence.lastSeen.getTime()>Date.now()-60000,lastSeen:presence.lastSeen.toISOString()};
}

export async function setTypingStatus(recipientId:string,typing:boolean) {
  const me=await currentUser();
  if(!recipientId||recipientId===me||await directBlocked(me,recipientId))return {ok:false};
  if(!typing){await db.delete(typingStates).where(and(eq(typingStates.userId,me),eq(typingStates.recipientId,recipientId)));return {ok:true};}
  await db.insert(typingStates).values({userId:me,recipientId,updatedAt:new Date()}).onConflictDoUpdate({target:[typingStates.userId,typingStates.recipientId],set:{updatedAt:new Date()}});
  return {ok:true};
}
export async function getTypingStatus(senderId:string) {
  const me=await currentUser();
  if(!senderId||senderId===me||await directBlocked(me,senderId))return false;
  const [typing]=await db.select({updatedAt:typingStates.updatedAt}).from(typingStates).where(and(eq(typingStates.userId,senderId),eq(typingStates.recipientId,me))).limit(1);
  return !!typing&&typing.updatedAt.getTime()>Date.now()-6000;
}

export async function searchMessages(input:{query:string;partnerId?:string;groupId?:number}) {
  const me=await currentUser();const query=input.query.trim().slice(0,100);
  if(query.length<2)return [];
  if(input.groupId){
    const [member]=await db.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,input.groupId),eq(groupMembers.userId,me))).limit(1);
    if(!member)return [];
    return db.select({id:messages.id,body:messages.body,createdAt:messages.createdAt,senderId:messages.senderId})
      .from(messages).where(and(eq(messages.groupId,input.groupId),ilike(messages.body,`%${query}%`))).orderBy(desc(messages.createdAt)).limit(50);
  }
  if(input.partnerId){
    if(await directBlocked(me,input.partnerId))return [];
    return db.select({id:messages.id,body:messages.body,createdAt:messages.createdAt,senderId:messages.senderId})
      .from(messages).where(and(or(and(eq(messages.senderId,me),eq(messages.recipientId,input.partnerId)),and(eq(messages.senderId,input.partnerId),eq(messages.recipientId,me))),ilike(messages.body,`%${query}%`))).orderBy(desc(messages.createdAt)).limit(50);
  }
  return [];
}
