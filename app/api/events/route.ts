import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  const userId = session.user.id;
  let lastId = 0, lastSignalId = 0, lastCallId = 0;
  try {
    const initial = await pool.query("SELECT COALESCE(MAX(m.id), 0)::int AS max_id FROM messages m WHERE m.senderId = $1 OR m.recipientId = $1 OR EXISTS (SELECT 1 FROM group_members gm WHERE gm.groupId = m.groupId AND gm.userId = $1)", [userId]);
    lastId = initial.rows[0]?.max_id ?? 0;
    const signals = await pool.query("SELECT COALESCE(MAX(id), 0)::int AS max_id FROM call_signals WHERE recipientId = $1", [userId]);
    lastSignalId = signals.rows[0]?.max_id ?? 0;
    const callRows = await pool.query("SELECT COALESCE(MAX(id), 0)::int AS max_id FROM calls WHERE calleeId = $1", [userId]);
    lastCallId = callRows.rows[0]?.max_id ?? 0;
  } catch {
    return new Response("Event service unavailable", { status: 503 });
  }
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const emit = (value: string) => { if (!closed) controller.enqueue(encoder.encode(value)); };
      emit("event: ready\\ndata: connected\\n\\n");
      let checking = false;
      timer = setInterval(async () => {
        if (checking || closed) return;
        checking = true;
        try {
          const result = await pool.query(
            "SELECT m.id FROM messages m WHERE m.id > $1 AND (m.senderId = $2 OR m.recipientId = $2 OR EXISTS (SELECT 1 FROM group_members gm WHERE gm.groupId = m.groupId AND gm.userId = $2)) ORDER BY m.id ASC LIMIT 100",
            [lastId, userId]
          );
          for (const row of result.rows) {
            lastId = Math.max(lastId, Number(row.id));
            emit("id: " + lastId + "\\nevent: message\\ndata: {\\"id\\":" + lastId + "}\\n\\n");
          }
          const signals = await pool.query("SELECT id, callId FROM call_signals WHERE recipientId = $1 AND id > $2 ORDER BY id ASC LIMIT 100", [userId,lastSignalId]);
          for (const row of signals.rows) {
            lastSignalId = Math.max(lastSignalId,Number(row.id));
            emit("id: signal-" + lastSignalId + "\\nevent: call\\ndata: {\\"callId\\":" + Number(row.callId) + "}\\n\\n");
          }
          const calls = await pool.query("SELECT id FROM calls WHERE calleeId = $1 AND id > $2 AND status = 'ringing' ORDER BY id ASC LIMIT 10", [userId,lastCallId]);
          for (const row of calls.rows) {
            lastCallId = Math.max(lastCallId,Number(row.id));
            emit("event: incoming-call\\ndata: {\\"callId\\":" + Number(row.id) + "}\\n\\n");
          }
          if (!result.rows.length && !signals.rows.length && !calls.rows.length) emit(": keep-alive\\n\\n");
        } catch {
          emit("event: service-error\\ndata: retrying\\n\\n");
        } finally { checking = false; }
      }, 1500);
      request.signal.addEventListener("abort", () => {
        closed = true;
        if (timer) clearInterval(timer);
        try { controller.close(); } catch {}
      }, { once: true });
    },
    cancel() { closed = true; if (timer) clearInterval(timer); }
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no"
  }});
}
