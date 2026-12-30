import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session?.user) return new Response("Unauthorized", { status: 401 });
  const userId = session.user.id;
  let lastId = 0, lastSignalId = 0, lastCallId = 0;
  // Database columns are quoted camelCase. Keep participant checks in SQL
  // and never include private message or signaling payloads in the stream.
  const visibleMessage = `(m."senderId" = $1 OR m."recipientId" = $1 OR EXISTS (
    SELECT 1 FROM group_members gm WHERE gm."groupId" = m."groupId" AND gm."userId" = $1
  ))`;
  try {
    const initial = await pool.query(`SELECT
      (SELECT COALESCE(MAX(m.id), 0)::int FROM messages m WHERE ${visibleMessage}) AS message_id,
      (SELECT COALESCE(MAX(id), 0)::int FROM call_signals WHERE "recipientId" = $1) AS signal_id,
      (SELECT COALESCE(MAX(id), 0)::int FROM calls WHERE "calleeId" = $1) AS call_id`, [userId]);
    const cursor = initial.rows[0];
    lastId = cursor?.message_id ?? 0;
    lastSignalId = cursor?.signal_id ?? 0;
    lastCallId = cursor?.call_id ?? 0;
  } catch {
    return new Response("Event service unavailable", { status: 503 });
  }
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const finish = () => {
        if (closed) return;
        closed = true;
        if (timer) clearInterval(timer);
        if (deadline) clearTimeout(deadline);
        request.signal.removeEventListener("abort",finish);
        try { controller.close(); } catch {}
      };
      if (request.signal.aborted) { finish(); return; }
      request.signal.addEventListener("abort", finish, { once: true });
      // Close cleanly before the host's 300-second function cap. EventSource
      // reconnects automatically and the ready event refreshes missed updates.
      deadline = setTimeout(finish, 240_000);
      const emit = (value: string) => { if (!closed) controller.enqueue(encoder.encode(value)); };
      emit("event: ready\ndata: connected\n\n");
      let checking = false;
      timer = setInterval(async () => {
        if (checking || closed) return;
        checking = true;
        try {
          const { rows } = await pool.query<{
            messages: {id:number;incoming:boolean}[];
            signals: {id:number;call_id:number}[];
            calls: {id:number}[];
          }>(`SELECT
            ARRAY(SELECT row_to_json(recent) FROM (
              SELECT m.id, (m."senderId" <> $1) AS incoming FROM messages m
              WHERE m.id > $2 AND ${visibleMessage} ORDER BY m.id ASC LIMIT 100
            ) recent) AS messages,
            ARRAY(SELECT row_to_json(recent) FROM (
              SELECT id, "callId" AS call_id FROM call_signals
              WHERE "recipientId" = $1 AND id > $3 ORDER BY id ASC LIMIT 100
            ) recent) AS signals,
            ARRAY(SELECT row_to_json(recent) FROM (
              SELECT id FROM calls WHERE "calleeId" = $1 AND id > $4 AND status = 'ringing'
              ORDER BY id ASC LIMIT 10
            ) recent) AS calls`, [userId,lastId,lastSignalId,lastCallId]);
          for (const row of rows[0].messages) {
            lastId = row.id;
            emit("event: message\ndata: " + JSON.stringify(row) + "\n\n");
          }
          for (const row of rows[0].signals) {
            lastSignalId = row.id;
            emit("event: call\ndata: " + JSON.stringify({callId:row.call_id}) + "\n\n");
          }
          for (const row of rows[0].calls) {
            lastCallId = row.id;
            emit("event: incoming-call\ndata: " + JSON.stringify({callId:row.id}) + "\n\n");
          }
          if (!rows[0].messages.length && !rows[0].signals.length && !rows[0].calls.length) emit(": keep-alive\n\n");
        } catch {
          emit("event: service-error\ndata: retrying\n\n");
        } finally { checking = false; }
      }, 1500);

    },
    cancel() { closed = true; if (timer) clearInterval(timer); if(deadline) clearTimeout(deadline); }
  });
  return new Response(stream, { headers: {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "private, no-store, no-transform",
    "Connection": "keep-alive",
    "X-Accel-Buffering": "no"
  }});
}
