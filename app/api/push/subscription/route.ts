import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";

export const runtime = "nodejs";
export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  const value = body as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  if (typeof value.endpoint !== "string" || typeof value.keys?.p256dh !== "string" || typeof value.keys?.auth !== "string") {
    return Response.json({ error: "Invalid push subscription" }, { status: 400 });
  }
  let endpoint: URL;
  try { endpoint = new URL(value.endpoint); } catch { return Response.json({ error: "Invalid endpoint" }, { status: 400 }); }
  const host = endpoint.hostname.toLowerCase();
  const trustedPushHost = host === "fcm.googleapis.com" || host === "web.push.apple.com" ||
    host === "updates.push.services.mozilla.com" || host.endsWith(".push.services.mozilla.com") ||
    host.endsWith(".notify.windows.com");
  if (endpoint.protocol !== "https:" || !trustedPushHost || value.endpoint.length > 2048 || value.keys.p256dh.length > 256 || value.keys.auth.length > 256) {
    return Response.json({ error: "Unsupported push subscription" }, { status: 400 });
  }
  await db.insert(pushSubscriptions).values({
    userId: session.user.id,
    endpoint: value.endpoint,
    p256dh: value.keys.p256dh,
    auth: value.keys.auth,
    userAgent: request.headers.get("user-agent")?.slice(0, 500) || null,
    updatedAt: new Date()
  }).onConflictDoUpdate({
    target: pushSubscriptions.endpoint,
    set: { userId: session.user.id, p256dh: value.keys.p256dh, auth: value.keys.auth, userAgent: request.headers.get("user-agent")?.slice(0, 500) || null, updatedAt: new Date() }
  });
  return Response.json({ ok: true });
}

export async function DELETE(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: "Invalid JSON" }, { status: 400 }); }
  const endpoint = (body as { endpoint?: unknown })?.endpoint;
  if (typeof endpoint !== "string" || endpoint.length > 2048) return Response.json({ error: "Invalid endpoint" }, { status: 400 });
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, session.user.id)));
  return Response.json({ ok: true });
}
