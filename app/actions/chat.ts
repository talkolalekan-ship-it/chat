"use server";
import { headers } from "next/headers";
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { contacts, messages, user } from "@/lib/db/schema";

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) throw new Error("Please sign in to continue.");
  return session.user.id;
}
export async function getChats() {
  const me = await currentUser();
  const rows = await db.select({
    id:user.id, name:user.name, image:user.image, lastBody:messages.body,
    lastAt:messages.createdAt
  }).from(user).leftJoin(contacts, and(eq(contacts.contactUserId,user.id),eq(contacts.userId,me)))
    .leftJoin(messages, or(and(eq(messages.senderId,me),eq(messages.recipientId,user.id)),and(eq(messages.senderId,user.id),eq(messages.recipientId,me))))
    .where(or(eq(contacts.userId,me),eq(messages.senderId,me),eq(messages.recipientId,me)))
    .orderBy(asc(user.name)).limit(100);
  const map = new Map<string, typeof rows[number]>();
  for (const row of rows) if (row.id !== me) map.set(row.id,row);
  return [...map.values()];
}
export async function getMessages(partnerId:string) {
  const me=await currentUser();
  await db.update(messages).set({readAt:new Date()}).where(and(eq(messages.senderId,partnerId),eq(messages.recipientId,me),isNull(messages.readAt)));
  const rows=await db.select().from(messages).where(or(and(eq(messages.senderId,me),eq(messages.recipientId,partnerId)),and(eq(messages.senderId,partnerId),eq(messages.recipientId,me)))).orderBy(asc(messages.createdAt),asc(messages.id)).limit(500);
  return rows.map(m=>({id:m.id,body:m.body,fromMe:m.senderId===me,createdAt:m.createdAt.toISOString(),read:!!m.readAt}));
}
export async function sendMessage(partnerId:string, bodyInput:string) {
  const me=await currentUser(); const body=bodyInput.trim();
  if(!body || body.length>4000 || partnerId===me) return {ok:false,error:"Check your message and try again."};
  const [recipient]=await db.select({id:user.id}).from(user).where(eq(user.id,partnerId)).limit(1);
  if(!recipient) return {ok:false,error:"That account was not found."};
  await db.insert(messages).values({senderId:me,recipientId:partnerId,body});
  return {ok:true};
}
export async function addContact(emailInput:string) {
  const me=await currentUser(); const email=emailInput.trim().toLowerCase();
  const [target]=await db.select({id:user.id}).from(user).where(eq(user.email,email)).limit(1);
  if(!target || target.id===me) return {ok:false,error:"No matching account found."};
  await db.insert(contacts).values({userId:me,contactUserId:target.id}).onConflictDoNothing();
  return {ok:true};
}