import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";
import { getChatAiConfig, imageData, limits, parseInput, providerRequest, quotaScopes, readImagePayload, textEvents, type Mode } from "@/lib/chat-ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function json(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  return origin === new URL(request.url).origin && (!fetchSite || fetchSite === "same-origin");
}

async function readInput(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return { status: 415, error: "Expected a JSON request." };
  }
  if (Number(request.headers.get("content-length")) > limits.requestBytes) {
    return { status: 413, error: "This request is too large." };
  }
  const reader = request.body?.getReader();
  if (!reader) return { status: 400, error: "Enter a prompt first." };
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limits.requestBytes) {
        await reader.cancel().catch(() => {});
        return { status: 413, error: "This request is too large." };
      }
      body += decoder.decode(value, { stream: true });
    }
    return parseInput(JSON.parse(body + decoder.decode()));
  } catch {
    return { status: 400, error: "This request could not be read." };
  } finally {
    reader.releaseLock();
  }
}

async function reserveUsage(userId: string, mode: Mode) {
  const connection = await pool.connect();
  try {
    await connection.query("BEGIN");
    for (const [key, limit] of quotaScopes(userId, mode)) {
      const result = await connection.query(
        `INSERT INTO chat_assistant_quota (scope_key, day_utc, used)
         VALUES ($1, (now() AT TIME ZONE 'UTC')::date, 1)
         ON CONFLICT (scope_key, day_utc) DO UPDATE SET used = chat_assistant_quota.used + 1
         WHERE chat_assistant_quota.used < $2 RETURNING used`,
        [key, limit],
      );
      if (!result.rowCount) {
        await connection.query("ROLLBACK");
        return false;
      }
    }
    await connection.query("COMMIT");
    return true;
  } catch (error) {
    await connection.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

export async function GET(request: Request) {
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return json({ error: "Sign in to use Chat73 Assistant." }, 401);
    const config = getChatAiConfig(process.env);
    return json({ enabled: Boolean(config), images: Boolean(config?.image) });
  } catch {
    return json({ error: "Assistant availability could not be checked." }, 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Request origin was not accepted." }, 403);
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return json({ error: "Sign in to use Chat73 Assistant." }, 401);
    const config = getChatAiConfig(process.env);
    if (!config) return json({ error: "Chat73 Assistant is not enabled on this deployment." }, 503);
    const input = await readInput(request);
    if ("error" in input) return json({ error: input.error }, input.status);
    if (input.mode === "image" && !config.image) return json({ error: "Image creation is not enabled." }, 503);
    if (!await reserveUsage(session.user.id, input.mode)) {
      return json({ error: input.mode === "image" ? "Today’s image limit has been reached." : "Today’s assistant limit has been reached." }, 429);
    }

    const provider = providerRequest(config, input);
    const upstreamController = new AbortController();
    const response = await fetch(provider.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(provider.body),
      signal: AbortSignal.any([request.signal, upstreamController.signal, AbortSignal.timeout(input.mode === "image" ? 50_000 : 42_000)]),
      cache: "no-store",
      redirect: "error",
    });

    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return response.status === 429
        ? json({ error: "Grok is busy right now. Try again later." }, 429)
        : json({ error: "Grok could not complete this request." }, 502);
    }

    if (input.mode === "image") {
      const image = imageData(await readImagePayload(response.body));
      return image ? json(image) : json({ error: "No supported image was returned. Try a different description." }, 502);
    }

    if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
      await response.body?.cancel().catch(() => {});
      return json({ error: "Grok did not return a reply stream." }, 502);
    }
    // Relay only answer text and our own terminal states. Never relay raw provider frames.
    const encoder = new TextEncoder();
    const events = textEvents(response.body);
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await events.next();
          controller.enqueue(encoder.encode(JSON.stringify(next.done ? { done: true } : { delta: next.value }) + "\n"));
          if (next.done) controller.close();
        } catch {
          controller.enqueue(encoder.encode('{"error":"Grok did not finish the reply."}\n'));
          controller.close();
        }
      },
      async cancel() {
        upstreamController.abort();
        await events.return(undefined).catch(() => {});
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return json({ error: "Chat73 Assistant is temporarily unavailable." }, 503);
  }
}
