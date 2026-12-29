"use server";
import {receivedActivity} from "@/lib/peer-activity";
import { normalizePhone } from "@/lib/phone";
import { createHmac } from "node:crypto";
import { textIntent, commitTextIntent } from "@/lib/text-intent";
import { deletedPlaceholder, validMessageIds } from "@/lib/message-reliability";
import { headers } from "next/headers";
import { after } from "next/server";
import { and, asc, desc, eq, exists, gt, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { blockedUsers, callSignals, calls, chatGroups, contacts, groupMembers, messageReactions, messages, statuses, typingStates, user, userPresence, userReports } from "@/lib/db/schema";
import { sendPushToUser } from "@/lib/push";
import { CALL_RING_TIMEOUT_MS } from "@/lib/call-settings";

import { STATUS_LIFETIME_MS, STATUS_MAX_BYTES, statusMediaMime } from "@/lib/status-media";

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
const MESSAGE_PAGE_SIZE = 80;
const pageCursor = alias(messages, "page_cursor");

async function notifyAfterSend(task: () => Promise<unknown>) {
  const bestEffort = async () => { try { await task(); } catch {} };
  // Delivery depends on the committed message, not on a device push service.
  // Next/Vercel keep the invocation alive for this work after responding.
  try { after(bestEffort); }
  catch { await bestEffort(); } // Preserve push when invoked outside a Next request.
}

async function reactionsByMessage(ids: number[]) {
  const byMessage = new Map<number, {emoji:string;userId:string}[]>();
  if (!ids.length) return byMessage;
  const rows = await db.select({
    messageId: messageReactions.messageId, emoji: messageReactions.emoji, userId: messageReactions.userId,
  }).from(messageReactions).where(inArray(messageReactions.messageId, ids));
  for (const {messageId, ...reaction} of rows) {
    const previous = byMessage.get(messageId);
    if (previous) previous.push(reaction);
    else byMessage.set(messageId, [reaction]);
  }
  return byMessage;
}

export async function getChats() { return listChats(await currentUser()); }
async function listChats(me:string) {
  // Build one row per conversation before applying the list cap. A busy
  // conversation should never crowd quieter contacts out of the list.
  const {rows} = await db.execute<{
    id:string; name:string; image:string|null; lastBody:string|null; lastAt:Date|string|null; unreadCount:number;
  }>(sql`
    WITH direct_messages AS (
      SELECT m."recipientId" AS partner_id, m.id, m.body, m."createdAt" AS sent_at, FALSE AS unread
        FROM messages m
        WHERE m."senderId" = ${me} AND m."recipientId" IS NOT NULL AND m."recipientId" <> ${me}
      UNION ALL
      SELECT m."senderId", m.id, m.body, m."createdAt", m."readAt" IS NULL
        FROM messages m
        WHERE m."recipientId" = ${me} AND m."senderId" <> ${me}
    ), latest AS (
      SELECT DISTINCT ON (partner_id)
        partner_id, body, sent_at,
        count(*) FILTER (WHERE unread) OVER (PARTITION BY partner_id)::int AS unread_count
      FROM direct_messages
      ORDER BY partner_id, sent_at DESC, id DESC
    ), partners AS (
      SELECT partner_id FROM latest
      UNION
      SELECT c."contactUserId" FROM contacts c WHERE c."userId" = ${me}
    )
    SELECT u.id, u.name, u.image, l.body AS "lastBody",
      l.sent_at AT TIME ZONE 'UTC' AS "lastAt", COALESCE(l.unread_count, 0) AS "unreadCount"
    FROM partners p
    JOIN "user" u ON u.id = p.partner_id
    LEFT JOIN latest l ON l.partner_id = p.partner_id
    WHERE p.partner_id <> ${me} AND NOT EXISTS (
      SELECT 1 FROM blocked_users b WHERE
        (b."blockerId" = ${me} AND b."blockedId" = p.partner_id) OR
        (b."blockedId" = ${me} AND b."blockerId" = p.partner_id)
    )
    ORDER BY l.sent_at DESC NULLS LAST, u.name, u.id
    LIMIT 500
  `);
  return rows.map(row => ({ ...row, lastAt: row.lastAt === null ? null : new Date(row.lastAt) }));
}

export async function getMessages(partnerId:string, beforeId?:number) {
  return listDirectMessages(await currentUser(),partnerId,beforeId);
}
async function listDirectMessages(me:string,partnerId:string,beforeId?:number,changedIds?:number[]) {
  if (beforeId !== undefined && (!Number.isInteger(beforeId) || beforeId < 1 || beforeId > 2147483647)) return [];
  const rows=await db.select().from(messages).where(and(
    or(and(eq(messages.senderId,me),eq(messages.recipientId,partnerId)),and(eq(messages.senderId,partnerId),eq(messages.recipientId,me))),
    changedIds ? and(inArray(messages.id,changedIds),sql`(${messages.editedAt} is not null or ${messages.deletedAt} is not null)`) : undefined,
    beforeId === undefined ? undefined : sql`(${messages.createdAt}, ${messages.id}) < (${
      db.select({sentAt:pageCursor.createdAt,id:pageCursor.id}).from(pageCursor).where(and(eq(pageCursor.id,beforeId),
        or(and(eq(pageCursor.senderId,me),eq(pageCursor.recipientId,partnerId)),and(eq(pageCursor.senderId,partnerId),eq(pageCursor.recipientId,me))),
      ))
    })`,
  )).orderBy(desc(messages.createdAt),desc(messages.id)).limit(changedIds?changedIds.length:MESSAGE_PAGE_SIZE);
  const reactions = await reactionsByMessage(rows.filter(m=>!m.deletedAt).map(m=>m.id));
  return rows.reverse().map(m=>deletedPlaceholder({id:m.id,body:m.body,fromMe:m.senderId===me,createdAt:m.createdAt.toISOString(),read:!!m.readAt,edited:!!m.editedAt,deleted:!!m.deletedAt,revision:(m.deletedAt??m.editedAt)?.toISOString()??null,replyToId:m.replyToId,attachmentUrl:m.attachmentUrl,attachmentType:m.attachmentType,attachmentName:m.attachmentName,reactions:reactions.get(m.id)??[]}));
}
type TextDestination={recipientId:string;groupId:null}|{recipientId:null;groupId:number};
async function sendText(me:string,destination:TextDestination,bodyInput:string,replyToId?:number,clientIntentId?:string){
 const body=typeof bodyInput==="string"?bodyInput.trim():"";
 if(!body||body.length>4000||destination.recipientId===me||replyToId!==undefined&&(!Number.isInteger(replyToId)||replyToId<1||replyToId>2147483647))return {ok:false,error:"Check your message and try again."} as const;
 const reply=replyToId??null;
 let intent:ReturnType<typeof textIntent>;
 try{intent=textIntent(clientIntentId,destination,body,reply)}catch{return {ok:false,error:"Invalid message identifier."} as const}
 const result=await commitTextIntent(intent,{
  lookup:async()=>{if(!intent)return undefined;const [row]=await db.select({id:messages.id,createdAt:messages.createdAt,clientIntentHash:messages.clientIntentHash}).from(messages).where(and(eq(messages.senderId,me),eq(messages.clientIntentId,intent.id))).limit(1);return row},
  authorize:async()=>{
   if(destination.recipientId!==null){
    const partnerId=destination.recipientId;
    const [recipient]=await db.select({id:user.id}).from(user).where(eq(user.id,partnerId)).limit(1);
    if(!recipient)return "That account was not found.";
    if(await directBlocked(me,partnerId))return "This conversation is unavailable.";
    if(reply){const [source]=await db.select({id:messages.id,senderId:messages.senderId,recipientId:messages.recipientId}).from(messages).where(eq(messages.id,reply)).limit(1);if(!source||!((source.senderId===me&&source.recipientId===partnerId)||(source.senderId===partnerId&&source.recipientId===me)))return "Reply target is not in this conversation.";}
   }else{
    const groupId=destination.groupId;
    const [membership]=await db.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,groupId),eq(groupMembers.userId,me))).limit(1);
    if(!membership)return "You are not a member of this group.";
    if(reply){const [source]=await db.select({id:messages.id,groupId:messages.groupId}).from(messages).where(eq(messages.id,reply)).limit(1);if(!source||source.groupId!==groupId)return "Reply target is not in this group.";}
   }
   return null;
  },
  insert:async()=>db.transaction(async tx=>{
   const [row]=await tx.insert(messages).values({senderId:me,...destination,body,replyToId:reply,clientIntentId:intent?.id??null,clientIntentHash:intent?.hash??null})
    .onConflictDoNothing({target:[messages.senderId,messages.clientIntentId]}).returning({id:messages.id,createdAt:messages.createdAt,clientIntentHash:messages.clientIntentHash});
   if(row&&destination.groupId!==null)await tx.update(chatGroups).set({updatedAt:new Date()}).where(eq(chatGroups.id,destination.groupId));
   return row;
  }),
  notify:async(row)=>{
   if(destination.recipientId!==null){const partnerId=destination.recipientId;await notifyAfterSend(()=>sendPushToUser(partnerId,{title:"New message",body:"You have a new message.",url:"/",tag:"chat-message-"+row.id,kind:"message"}));return}
   const groupId=destination.groupId;
   await notifyAfterSend(async()=>{const members=await db.select({userId:groupMembers.userId}).from(groupMembers).where(eq(groupMembers.groupId,groupId));await Promise.all(members.filter(member=>member.userId!==me).map(member=>sendPushToUser(member.userId,{title:"New group message",body:"There is a new message in your group.",url:"/",tag:"chat-group-"+row.id,kind:"group"})))});
  }
 });
 return result;
}
export async function sendMessage(partnerId:string,bodyInput:string,replyToId?:number,accountId?:string,clientIntentId?:string){
 const me=await currentUser();if(accountId!==undefined&&me!==accountId)return {ok:false,error:"Sign in again before sending."} as const;
 if(typeof partnerId!=="string"||!partnerId||partnerId.length>256)return {ok:false,error:"Invalid recipient."} as const;
 return sendText(me,{recipientId:partnerId,groupId:null},bodyInput,replyToId,clientIntentId);
}
export async function addContact(phoneInput:string) {
  const me=await currentUser(); const raw=typeof phoneInput==="string"?phoneInput.trim():""; const phone=raw.startsWith("+")?normalizePhone(raw,undefined,true):"";
  if(!phone)return {ok:false,error:"Choose a country and enter a valid full phone number."};
  const [target]=await db.select({id:user.id}).from(user).where(eq(user.phoneNumber,phone)).limit(1);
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
export async function getGroups() { return listGroups(await currentUser()); }
async function listGroups(me:string) {
  const rows=await db.select({id:chatGroups.id,name:chatGroups.name,description:chatGroups.description,createdAt:chatGroups.createdAt,role:groupMembers.role})
    .from(chatGroups).innerJoin(groupMembers,eq(groupMembers.groupId,chatGroups.id))
    .where(eq(groupMembers.userId,me)).orderBy(desc(chatGroups.updatedAt));
  return rows;
}
export async function getGroupMessages(groupId:number, beforeId?:number) {
  return listGroupMessages(await currentUser(),groupId,beforeId);
}
async function listGroupMessages(me:string,groupId:number,beforeId?:number,changedIds?:number[]) {
  if (beforeId !== undefined && (!Number.isInteger(beforeId) || beforeId < 1 || beforeId > 2147483647)) return [];
  const [membership]=await db.select({id:groupMembers.id}).from(groupMembers)
    .where(and(eq(groupMembers.groupId,groupId),eq(groupMembers.userId,me))).limit(1);
  if(!membership) return [];
  const rows=await db.select({id:messages.id,body:messages.body,senderId:messages.senderId,senderName:user.name,createdAt:messages.createdAt,attachmentUrl:messages.attachmentUrl,attachmentType:messages.attachmentType,attachmentName:messages.attachmentName,replyToId:messages.replyToId,editedAt:messages.editedAt,deletedAt:messages.deletedAt})
    .from(messages).innerJoin(user,eq(user.id,messages.senderId))
    .where(and(eq(messages.groupId,groupId),changedIds ? and(inArray(messages.id,changedIds),sql`(${messages.editedAt} is not null or ${messages.deletedAt} is not null)`) : undefined,beforeId === undefined ? undefined : sql`(${messages.createdAt}, ${messages.id}) < (${
      db.select({sentAt:pageCursor.createdAt,id:pageCursor.id}).from(pageCursor).where(and(eq(pageCursor.id,beforeId),eq(pageCursor.groupId,groupId)))
    })`))
    .orderBy(desc(messages.createdAt),desc(messages.id)).limit(changedIds?changedIds.length:MESSAGE_PAGE_SIZE);
  const reactions = await reactionsByMessage(rows.filter(m=>!m.deletedAt).map(m=>m.id));
  return rows.reverse().map(m=>deletedPlaceholder({id:m.id,body:m.body,fromMe:m.senderId===me,senderName:m.senderName,createdAt:m.createdAt.toISOString(),replyToId:m.replyToId,attachmentUrl:m.attachmentUrl,attachmentType:m.attachmentType,attachmentName:m.attachmentName,edited:!!m.editedAt,deleted:!!m.deletedAt,revision:(m.deletedAt??m.editedAt)?.toISOString()??null,reactions:reactions.get(m.id)??[]}));
}
export async function sendGroupMessage(groupId:number,bodyInput:string,replyToId?:number,accountId?:string,clientIntentId?:string){
 const me=await currentUser();if(accountId!==undefined&&me!==accountId)return {ok:false,error:"Sign in again before sending."} as const;
 if(!Number.isInteger(groupId)||groupId<1||groupId>2147483647)return {ok:false,error:"Invalid group."} as const;
 return sendText(me,{recipientId:null,groupId},bodyInput,replyToId,clientIntentId);
}
async function statusUser() {
  const session=await auth.api.getSession({headers:await headers()});
  return session?.user;
}
function serializeStatus<T extends {createdAt:Date;expiresAt:Date}>(row:T) {
  return {...row,createdAt:row.createdAt.toISOString(),expiresAt:row.expiresAt.toISOString()};
}
export async function publishStatus(textInput:string,privacyInput:"everyone"|"contacts"="contacts") {
  const author=await statusUser();
  if(!author)return {ok:false,error:"Sign in again to post a status."} as const;
  const body=typeof textInput==="string"?textInput.trim():"";
  if(!body||body.length>500)return {ok:false,error:"Status must be 1–500 characters."} as const;
  try{
    const [row]=await db.insert(statuses).values({userId:author.id,text:body,privacy:privacyInput==="everyone"?"everyone":"contacts",mediaType:"text",expiresAt:new Date(Date.now()+STATUS_LIFETIME_MS)}).returning();
    return {ok:true,status:serializeStatus({...row,own:true,name:author.name})} as const;
  }catch{
    return {ok:false,error:"Couldn’t save your status. Try posting again."} as const;
  }
}
export async function getStatuses() {
  const me=await currentUser();
  const blocked=exists(db.select({id:blockedUsers.id}).from(blockedUsers).where(or(
    and(eq(blockedUsers.blockerId,statuses.userId),eq(blockedUsers.blockedId,me)),
    and(eq(blockedUsers.blockerId,me),eq(blockedUsers.blockedId,statuses.userId)),
  )));
  const isContact=exists(db.select({id:contacts.id}).from(contacts).where(and(
    eq(contacts.userId,statuses.userId),eq(contacts.contactUserId,me),
  )));
  const rows=await db.select({id:statuses.id,userId:statuses.userId,name:user.name,text:statuses.text,mediaUrl:statuses.mediaUrl,mediaType:statuses.mediaType,createdAt:statuses.createdAt,expiresAt:statuses.expiresAt})
    .from(statuses).innerJoin(user,eq(user.id,statuses.userId))
    .where(and(gt(statuses.expiresAt,new Date()),or(
      eq(statuses.userId,me),
      and(sql`not ${blocked}`,or(eq(statuses.privacy,"everyone"),isContact)),
    )))
    .orderBy(desc(statuses.createdAt),desc(statuses.id)).limit(200);
  return rows.map(row=>serializeStatus({...row,own:row.userId===me}));
}

export async function editMessage(messageId:number, bodyInput:string) {
  const me=await currentUser();const body=bodyInput.trim();
  if(!Number.isInteger(messageId)||!body||body.length>4000) return {ok:false,error:"Message text is invalid."};
  const now=new Date();
  const [saved]=await db.update(messages).set({body,editedAt:now})
    .where(and(eq(messages.id,messageId),eq(messages.senderId,me),isNull(messages.deletedAt))).returning({id:messages.id});
  if(!saved)return {ok:false,error:"Message not found or cannot be edited."} as const;
  return {ok:true,body,revision:now.toISOString()} as const;
}
export async function deleteMessage(messageId:number) {
  const me=await currentUser();
  if(!Number.isInteger(messageId))return {ok:false,error:"Invalid message."} as const;
  const now=new Date();
  const [saved]=await db.update(messages).set({body:"This message was deleted",deletedAt:now,attachmentUrl:null,attachmentType:null,attachmentName:null,attachmentSize:null,replyToId:null})
    .where(and(eq(messages.id,messageId),eq(messages.senderId,me),isNull(messages.deletedAt))).returning({id:messages.id});
  if(!saved)return {ok:false,error:"Message not found or cannot be deleted."} as const;
  return {ok:true,revision:now.toISOString()} as const;
}
export async function toggleReaction(messageId:number, emoji:string) {
  const me=await currentUser();
  if(!Number.isInteger(messageId)||!["👍","❤️","😂","😮","😢","🙏"].includes(emoji)) return {ok:false,error:"Unsupported reaction."};
  const [message]=await db.select({id:messages.id,senderId:messages.senderId,recipientId:messages.recipientId,groupId:messages.groupId}).from(messages).where(and(eq(messages.id,messageId),isNull(messages.deletedAt))).limit(1);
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

export async function sendAttachment(input:{recipientId?:string;groupId?:number;url:string;mimeType:string;name:string;size:number;caption?:string;accountId?:string}) {
  const me=await currentUser();
  if(input.accountId!==undefined&&input.accountId!==me)return {ok:false,error:"Sign in again before sending this file."};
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
    const [saved]=await db.insert(messages).values({senderId:me,groupId:input.groupId,body:caption||name,attachmentUrl:input.url,attachmentType:input.mimeType,attachmentName:name,attachmentSize:input.size}).returning({id:messages.id});
    await db.update(chatGroups).set({updatedAt:new Date()}).where(eq(chatGroups.id,input.groupId));
    await notifyAfterSend(async()=>{const members=await db.select({userId:groupMembers.userId}).from(groupMembers).where(eq(groupMembers.groupId,input.groupId!));
    await Promise.all(members.filter(member=>member.userId!==me).map(member=>sendPushToUser(member.userId,{title:"New group attachment",body:"A group member shared a file.",url:"/",tag:"chat-group-"+saved.id,kind:"group"})))});
  }else if(input.recipientId){
    if(input.recipientId===me)return {ok:false,error:"Invalid recipient."};
    const [recipient]=await db.select({id:user.id}).from(user).where(eq(user.id,input.recipientId)).limit(1);
    if(!recipient)return {ok:false,error:"Recipient not found."};
    if(await directBlocked(me,input.recipientId))return {ok:false,error:"This conversation is unavailable."};
    const [saved]=await db.insert(messages).values({senderId:me,recipientId:input.recipientId,body:caption||name,attachmentUrl:input.url,attachmentType:input.mimeType,attachmentName:name,attachmentSize:input.size}).returning({id:messages.id});
    await notifyAfterSend(()=>sendPushToUser(input.recipientId!,{title:"New attachment",body:"You received a file.",url:"/",tag:"chat-message-"+saved.id,kind:"message"}));
  }else return {ok:false,error:"Choose a conversation."};
  return {ok:true};
}
export async function publishMediaStatus(input:{url:string;mimeType:string;name:string;size:number;privacy?:"everyone"|"contacts"}) {
  const author=await statusUser();
  if(!author)return {ok:false,error:"Sign in again to post a status."} as const;
  if(!input||typeof input.url!=="string"||typeof input.name!=="string")return {ok:false,error:"Choose a supported photo or video file."} as const;
  const mimeType=statusMediaMime(input.mimeType,input.name);
  if(!mimeType)return {ok:false,error:"Choose a supported photo or video file."} as const;
  if(!Number.isInteger(input.size)||input.size<1||input.size>STATUS_MAX_BYTES)return {ok:false,error:"Files must be 25 MB or smaller."} as const;
  const cloudName=process.env.CLOUDINARY_CLOUD_NAME;
  if(!cloudName)return {ok:false,error:"Status media storage is unavailable."} as const;
  const mediaType=mimeType.startsWith("video/")?"video":"image";
  let parsed:URL;
  try{parsed=new URL(input.url)}catch{return {ok:false,error:"Invalid status media URL."} as const}
  if(parsed.origin!=="https://res.cloudinary.com"||parsed.username||parsed.password||!parsed.pathname.startsWith(`/${cloudName}/${mediaType}/upload/`))return {ok:false,error:"The photo or video could not be verified."} as const;
  try{
    const [row]=await db.insert(statuses).values({userId:author.id,mediaUrl:parsed.href,mediaType,privacy:input.privacy==="everyone"?"everyone":"contacts",text:input.name.slice(0,180),expiresAt:new Date(Date.now()+STATUS_LIFETIME_MS)}).returning();
    return {ok:true,status:serializeStatus({...row,own:true,name:author.name})} as const;
  }catch{
    return {ok:false,error:"The upload finished, but the status couldn’t be saved. Try posting again."} as const;
  }
}

function discoverableProfile(me:string) {
  const blocked=db.select({id:blockedUsers.id}).from(blockedUsers).where(or(
    and(eq(blockedUsers.blockerId,me),eq(blockedUsers.blockedId,user.id)),
    and(eq(blockedUsers.blockerId,user.id),eq(blockedUsers.blockedId,me)),
  ));
  return and(sql`${user.id} <> ${me}`,sql`not exists (${blocked})`);
}
export async function searchUsers(queryInput:string) {
  const me=await currentUser();
  const query=typeof queryInput==="string"?queryInput.trim().slice(0,80):"";
  if(query.length<2)return [];
  const digits=query.replace(/\D/g,"");
  const exactPhone=/^\+?[\d\s().-]+$/.test(query)&&digits.length>=7&&digits.length<=15;
  const literalName=query.replace(/[\\%_]/g,"\\$&");
  const match=exactPhone?eq(user.phoneNumber,"+"+digits):ilike(user.name,`%${literalName}%`);
  return db.select({id:user.id,name:user.name,image:user.image})
    .from(user).where(and(discoverableProfile(me),match)).orderBy(asc(user.name),asc(user.id)).limit(30);
}
export async function addContactById(targetId:string) {
  const me=await currentUser();
  if(typeof targetId!=="string"||!targetId||targetId.length>200)return {ok:false,error:"No matching Chat account found."};
  const [target]=await db.select({id:user.id}).from(user).where(and(eq(user.id,targetId),discoverableProfile(me))).limit(1);
  if(!target)return {ok:false,error:"No matching Chat account found."};
  await db.insert(contacts).values({userId:me,contactUserId:target.id}).onConflictDoNothing();
  return {ok:true};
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
  return db.select({userId:user.id,name:user.name,image:user.image,role:groupMembers.role})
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
  if(kind!=="audio"&&kind!=="video")return {ok:false,error:"Select voice or video calling."};
  if(callerId===calleeId||await directBlocked(callerId,calleeId))return {ok:false,error:"This contact is unavailable."};
  const [callee]=await db.select({id:user.id}).from(user).where(eq(user.id,calleeId)).limit(1);
  if(!callee)return {ok:false,error:"Contact not found."};
  return db.transaction(async tx=>{
    const [first,second]=[callerId,calleeId].sort();
    // Serialize crossed attempts for the same pair without locking unrelated chats.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${first}),hashtext(${second}))`);
    const freshSince=new Date(Date.now()-CALL_RING_TIMEOUT_MS);
    const [existing]=await tx.select({id:calls.id}).from(calls).where(and(
      or(and(eq(calls.callerId,callerId),eq(calls.calleeId,calleeId)),and(eq(calls.callerId,calleeId),eq(calls.calleeId,callerId))),
      eq(calls.status,"ringing"),
      gt(calls.createdAt,freshSince)
    )).limit(1);
    if(existing)return {ok:false,error:"One of you is already receiving a call."};
    const [call]=await tx.insert(calls).values({callerId,calleeId,kind,status:"ringing"}).returning({id:calls.id});
    return {ok:true,callId:call.id};
  });
}
export async function getIncomingCalls() {
  const me=await currentUser();
  return db.select({id:calls.id,callerId:calls.callerId,callerName:user.name,kind:calls.kind,createdAt:calls.createdAt})
    .from(calls).innerJoin(user,eq(user.id,calls.callerId))
    .where(and(eq(calls.calleeId,me),eq(calls.status,"ringing"),gt(calls.createdAt,new Date(Date.now()-CALL_RING_TIMEOUT_MS)),
      exists(db.select({id:callSignals.id}).from(callSignals).where(and(eq(callSignals.callId,calls.id),eq(callSignals.kind,"offer"))))
    )).orderBy(desc(calls.createdAt)).limit(5);
}
export async function acknowledgeIncomingCall(callId:number) {
  const me=await currentUser();
  if (!Number.isInteger(callId)) return;
  await db.transaction(async tx=>{
    const [call]=await tx.select({id:calls.id,callerId:calls.callerId}).from(calls).where(and(
      eq(calls.id,callId),eq(calls.calleeId,me),eq(calls.status,"ringing"),
      gt(calls.createdAt,new Date(Date.now()-CALL_RING_TIMEOUT_MS))
    )).for("update").limit(1);
    if(!call)return;
    const [seen]=await tx.select({id:callSignals.id}).from(callSignals).where(and(
      eq(callSignals.callId,call.id),eq(callSignals.senderId,me),eq(callSignals.kind,"status"),eq(callSignals.payload,'{"status":"ringing"}')
    )).limit(1);
    if(!seen)await tx.insert(callSignals).values({callId:call.id,senderId:me,recipientId:call.callerId,kind:"status",payload:'{"status":"ringing"}'});
  });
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
  if(!Number.isInteger(input.callId)||!["offer","answer","ice"].includes(input.kind)||typeof input.payload!=="string"||input.payload.length>16000)return {ok:false,error:"Invalid call signal."};
  let parsed:unknown;try{parsed=JSON.parse(input.payload)}catch{return {ok:false,error:"Invalid call signal payload."}}
  if(!parsed||typeof parsed!=="object")return {ok:false,error:"Invalid call signal payload."};
  if(input.kind==="ice"){
    if(!("candidate" in parsed)||typeof parsed.candidate!=="string")return {ok:false,error:"Invalid connection candidate."};
  } else if (!("type" in parsed)||parsed.type!==input.kind||!("sdp" in parsed)||typeof parsed.sdp!=="string") {
    return {ok:false,error:"Invalid call description."};
  }
  const [call]=await db.select().from(calls).where(eq(calls.id,input.callId)).limit(1);
  if(!call||(call.callerId!==me&&call.calleeId!==me)||!["ringing","accepted"].includes(call.status)
    ||(call.status==="ringing"&&call.createdAt.getTime()<=Date.now()-CALL_RING_TIMEOUT_MS))return {ok:false,error:"Call is no longer active."};
  if((input.kind==="offer"&&call.callerId!==me)||(input.kind==="answer"&&(call.calleeId!==me||call.status!=="accepted")))return {ok:false,error:"Invalid signaling action."};
  const recipientId=call.callerId===me?call.calleeId:call.callerId;
  await db.insert(callSignals).values({callId:call.id,senderId:me,recipientId,kind:input.kind,payload:input.payload});
  if(input.kind==="offer"){
    await sendPushToUser(recipientId,{title:"Incoming "+(call.kind==="video"?"video":"voice")+" call",body:"You are receiving a call.",url:"/",tag:"chat-call-"+call.id,kind:"call",ttlSeconds:Math.ceil(CALL_RING_TIMEOUT_MS/1000)});
  }
  return {ok:true};
}
export async function updateCallStatus(callId:number,status:"accepted"|"rejected"|"ended"|"missed") {
  const me=await currentUser();
  if(!Number.isInteger(callId)||!["accepted","rejected","ended","missed"].includes(status))return {ok:false,error:"Invalid call status."};
  const result=await db.transaction(async tx=>{
    const [call]=await tx.select().from(calls).where(eq(calls.id,callId)).for("update").limit(1);
    if(!call||(call.callerId!==me&&call.calleeId!==me))return {ok:false,error:"Call not found."};
    if(status==="accepted"||status==="rejected"){
      if(call.calleeId!==me||call.status!=="ringing"||call.createdAt.getTime()<=Date.now()-CALL_RING_TIMEOUT_MS)return {ok:false,error:"This call is no longer ringing."};
    }else if(status==="missed"){
      if(call.callerId!==me||call.status!=="ringing")return {ok:false,error:"This call is no longer ringing."};
    }else if(!["ringing","accepted"].includes(call.status))return {ok:false,error:"Call already ended."};
    await tx.update(calls).set({status,...(status==="accepted"?{answeredAt:new Date()}:{endedAt:new Date()})}).where(eq(calls.id,callId));
    const other=call.callerId===me?call.calleeId:call.callerId;
    await tx.insert(callSignals).values({callId,senderId:me,recipientId:other,kind:"status",payload:JSON.stringify({status})});
    return {ok:true,other};
  });
  if(result.ok&&status==="missed"&&result.other)await sendPushToUser(result.other,{title:"Missed call",body:"You have a missed call.",url:"/",tag:"chat-missed-call-"+callId,kind:"call"});
  if(!result.ok)return {ok:false,error:result.error};
  return {ok:true};
}
export async function getCallHistory(partnerId?:string) {
  const me=await currentUser();
  if(partnerId!==undefined&&(typeof partnerId!=="string"||!partnerId||partnerId===me||await directBlocked(me,partnerId)))return [];
  const rows=await db.select({id:calls.id,callerId:calls.callerId,calleeId:calls.calleeId,kind:calls.kind,status:calls.status,createdAt:calls.createdAt,answeredAt:calls.answeredAt,endedAt:calls.endedAt,callerName:user.name})
    .from(calls).innerJoin(user,eq(user.id,calls.callerId))
    .where(partnerId?or(and(eq(calls.callerId,me),eq(calls.calleeId,partnerId)),and(eq(calls.callerId,partnerId),eq(calls.calleeId,me))):or(eq(calls.callerId,me),eq(calls.calleeId,me))).orderBy(desc(calls.createdAt),desc(calls.id)).limit(50);
  const partnerIds=[...new Set(rows.map(row=>row.callerId===me?row.calleeId:row.callerId))];
  const partners=partnerIds.length?await db.select({id:user.id,name:user.name}).from(user).where(inArray(user.id,partnerIds)):[];
  const names=new Map(partners.map(p=>[p.id,p.name]));
  return rows.map(row=>({...row,status:row.status==="ringing"&&row.createdAt.getTime()<=Date.now()-CALL_RING_TIMEOUT_MS?"missed":row.status,partnerId:row.callerId===me?row.calleeId:row.callerId,partnerName:names.get(row.callerId===me?row.calleeId:row.callerId)||"Unknown contact",direction:row.callerId===me?"outgoing":"incoming"}));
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
  return db.select({id:user.id,name:user.name,image:user.image}).from(blockedUsers)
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
  const [source]=await db.select().from(messages).where(and(eq(messages.id,messageId),isNull(messages.deletedAt))).limit(1);
  if(!source)return {ok:false,error:"Message not found."};
  let allowed=false;
  if(source.groupId!==null){const [member]=await db.select({id:groupMembers.id}).from(groupMembers).where(and(eq(groupMembers.groupId,source.groupId),eq(groupMembers.userId,me))).limit(1);allowed=!!member}
  else allowed=source.senderId===me||source.recipientId===me;
  if(!allowed)return {ok:false,error:"You cannot forward this message."};
  const [saved]=await db.insert(messages).values({senderId:me,recipientId:target.id,body:source.body,attachmentUrl:source.attachmentUrl,attachmentType:source.attachmentType,attachmentName:source.attachmentName,attachmentSize:source.attachmentSize,forwardedFromId:source.id}).returning({id:messages.id});
  await notifyAfterSend(()=>sendPushToUser(target.id,{title:"New message",body:"You have a new message.",url:"/",tag:"chat-message-"+saved.id,kind:"message"}));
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

export async function setTypingStatus(recipientId:string,typing:boolean,kind:"typing"|"recording"="typing",accountId?:string) {
  const me=await currentUser();
  if((accountId!==undefined&&accountId!==me)||!recipientId||recipientId.length>256||recipientId===me||!["typing","recording"].includes(kind)||typeof typing!=="boolean"||await directBlocked(me,recipientId))return {ok:false};
  if(!typing){await db.delete(typingStates).where(and(eq(typingStates.userId,me),eq(typingStates.recipientId,recipientId)));return {ok:true};}
  await db.insert(typingStates).values({userId:me,recipientId,kind,updatedAt:new Date()}).onConflictDoUpdate({target:[typingStates.userId,typingStates.recipientId],set:{kind,updatedAt:new Date()}});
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
      .from(messages).where(and(eq(messages.groupId,input.groupId),isNull(messages.deletedAt),ilike(messages.body,`%${query}%`))).orderBy(desc(messages.createdAt)).limit(50);
  }
  if(input.partnerId){
    if(await directBlocked(me,input.partnerId))return [];
    return db.select({id:messages.id,body:messages.body,createdAt:messages.createdAt,senderId:messages.senderId})
      .from(messages).where(and(or(and(eq(messages.senderId,me),eq(messages.recipientId,input.partnerId)),and(eq(messages.senderId,input.partnerId),eq(messages.recipientId,me))),isNull(messages.deletedAt),ilike(messages.body,`%${query}%`))).orderBy(desc(messages.createdAt)).limit(50);
  }
  return [];
}

// Private view requests run independently of Next's serialized client action
// queue. Keep the same account, participant and membership checks for reads.
export async function readChatView(input:{
  accountId:string;view:"inbox"|"direct"|"group"|"peer"|"ack";
  partnerId?:string;groupId?:number;beforeId?:number;visible?:boolean;ids?:number[];
}) {
  const me=await currentUser();
  if(me!==input.accountId)throw new Error("Please sign in to continue.");
  if(input.ids!==undefined&&!validMessageIds(input.ids))throw new Error("Invalid conversation request.");
  if(input.view==="ack"&&typeof input.partnerId==="string"&&input.partnerId.length>0&&input.partnerId.length<=256&&input.partnerId!==me&&input.ids){
    await db.update(messages).set({readAt:new Date()}).where(and(eq(messages.senderId,input.partnerId),eq(messages.recipientId,me),isNull(messages.readAt),inArray(messages.id,input.ids)));
    return {ok:true};
  }
  if(input.view==="inbox"){
    const [chatList,groupList]=await Promise.all([listChats(me),listGroups(me)]);
    return {chats:chatList,groups:groupList};
  }
  if(input.view==="direct"&&typeof input.partnerId==="string"&&input.partnerId.length>0&&input.partnerId.length<=256&&input.partnerId!==me){
    return listDirectMessages(me,input.partnerId,input.beforeId,input.ids);
  }
  if(input.view==="group"&&Number.isInteger(input.groupId)&&input.groupId!>0&&input.groupId!<=2147483647){
    return listGroupMessages(me,input.groupId!,input.beforeId,input.ids);
  }
  if(input.view==="peer"&&typeof input.partnerId==="string"&&input.partnerId.length>0&&input.partnerId.length<=256&&input.partnerId!==me){
    const offline={online:false,lastSeen:null,typing:false,activity:null,activityExpiresInMs:0};
    const blocked=exists(db.select({id:blockedUsers.id}).from(blockedUsers).where(or(
      and(eq(blockedUsers.blockerId,me),eq(blockedUsers.blockedId,input.partnerId)),
      and(eq(blockedUsers.blockerId,input.partnerId),eq(blockedUsers.blockedId,me)),
    )));
    const [peer]=await db.select({lastSeen:userPresence.lastSeen,typingAt:typingStates.updatedAt,activityKind:typingStates.kind})
      .from(user).leftJoin(userPresence,eq(userPresence.userId,user.id))
      .leftJoin(typingStates,and(eq(typingStates.userId,user.id),eq(typingStates.recipientId,me)))
      .where(and(eq(user.id,input.partnerId),sql`not ${blocked}`)).limit(1);
    if(!peer)return offline;
    return {online:!!peer.lastSeen&&peer.lastSeen.getTime()>Date.now()-60000,lastSeen:peer.lastSeen?.toISOString()??null,...receivedActivity(peer.typingAt?.getTime(),peer.activityKind,Date.now())};
  }
  throw new Error("Invalid conversation request.");
}
