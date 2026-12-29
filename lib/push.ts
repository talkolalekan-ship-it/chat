import webpush from "web-push";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { notificationMessageTag } from "@/lib/notification-actions";
import { pushSubscriptions } from "@/lib/db/schema";

type PushPayload = { title: string; body: string; url?: string; tag?: string; ttlSeconds?: number; kind?: "message" | "call" | "group" };

function configured() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return false;
  try {
    webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", publicKey, privateKey);
    return true;
  } catch {
    return false;
  }
}

export async function sendPushToUser(userId: string, payload: PushPayload) {
  if (!configured()) return;
  try {
    const message=notificationMessageTag(payload.tag);
    if(message&&!message.group){
      // Enforce current recipient preference before fan-out, not merely in the UI.
      try{
        const prefs=await db.execute<{muted:boolean}>(sql`SELECT p.muted FROM public.messages m JOIN public.contact_chat_preferences p ON p."userId"=m."recipientId" AND p."partnerId"=m."senderId" WHERE m.id=${message.id} AND m."recipientId"=${userId} LIMIT 1`);
        if(prefs.rows[0]?.muted)return;
      }catch(error){
        // A staged migration may not exist on old installations; otherwise fail closed.
        const e=error as {code?:string;cause?:{code?:string}};
        if(e.code!=="42P01"&&e.cause?.code!=="42P01")return;
      }
    }
    const devices = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    await Promise.all(devices.map(async device => {
      try {
        await webpush.sendNotification(
          { endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } },
          JSON.stringify({...payload,...(message?{accountId:userId,messageId:message.id}:{})}),
          { TTL: payload.ttlSeconds ?? 60 * 60, urgency: payload.kind === "call" ? "high" : "normal" }
        );
        await db.update(pushSubscriptions).set({ updatedAt: new Date() }).where(eq(pushSubscriptions.id, device.id));
      } catch (error) {
        const statusCode = typeof error === "object" && error !== null && "statusCode" in error ? Number((error as {statusCode?:number}).statusCode) : 0;
        if (statusCode === 404 || statusCode === 410) {
          await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, device.id)).catch(() => undefined);
        }
      }
    }));
  } catch {
    // Push delivery is best-effort and must never roll back or duplicate a persisted chat action.
  }
}
