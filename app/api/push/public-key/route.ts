export const runtime = "nodejs";
export async function GET() {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
  if (!key) return Response.json({ error: "Web Push is not configured." }, { status: 503 });
  return Response.json({ publicKey: key }, { headers: { "Cache-Control": "public, max-age=3600" } });
}
