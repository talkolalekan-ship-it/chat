import {assistantFilePrompt} from "@/lib/assistant-file";
import { finishOperation, readThread, reserveOperation, saveOperation, threadId, TURN_CAP } from "@/lib/assistant-thread";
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
    const data=JSON.parse(body + decoder.decode());
    if(!threadId(data?.threadId)||!threadId(data?.operationId)||!Number.isSafeInteger(data?.revision)||data.revision<0||data?.consent!==true||!["xai","groq"].includes(data?.provider))return {status:400,error:"Open an assistant chat and agree to the provider disclosure first."};
    const parsed=parseInput({mode:data.mode??"text",prompt:data.prompt,attachment:data.attachment});
    if("error" in parsed)return parsed;
    return {...parsed,threadId:data.threadId,operationId:data.operationId,revision:data.revision,provider:data.provider};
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
    return json({ enabled: Boolean(config), images: Boolean(config?.image), provider: config?.provider ?? null });
  } catch {
    return json({ error: "Assistant availability could not be checked." }, 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Request origin was not accepted." }, 403);
  let finish: (()=>Promise<void>) | undefined;
  let handedToStream=false;
  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return json({ error: "Sign in to use Chat73 Assistant." }, 401);
    const config = getChatAiConfig(process.env);
    if (!config) return json({ error: "Chat73 Assistant is not enabled on this deployment." }, 503);
    const input = await readInput(request);
    if ("error" in input) return json({ error: input.error }, input.status);
    if(input.provider!==config.provider)return json({error:"The AI provider changed. Reopen Chat73 Assistant to review its disclosure."},409);
    const thread=await readThread(session.user.id,input.threadId);
    if(!thread)return json({error:"This assistant chat is unavailable."},404);
    if(thread.revision!==input.revision)return json({error:"This chat changed. Reopen it to recover saved replies."},409);
    if(thread.turns.length>=TURN_CAP)return json({error:"This chat has reached its 20-exchange limit. Start a new chat."},409);
    // Only the authenticated owner's separate AI transcript is sent, never normal messages.
    input.history=input.mode==="text"?thread.turns.filter(t=>!t.generatedImage).slice(-3).flatMap(t=>[
      {role:"user" as const,content:assistantFilePrompt(t.prompt,t.attachment).slice(0,3000)},{role:"assistant" as const,content:t.answer.slice(0,1800)}
    ]):[];
    if(input.attachment&&config.provider!=="groq")return json({error:"Text file reading is unavailable for this AI configuration."},400);
  if (input.mode === "image" && !config.image) return json({ error: "Image creation is not enabled." }, 503);
    if (!await reserveOperation(session.user.id,thread,input.operationId)) return json({error:"This chat has a pending, repeated, or expired request. Reopen to check saved replies before trying again."},409);
    finish=()=>finishOperation(session.user.id,thread.id,input.operationId).catch(()=>{});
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
        ? json({ error: "The AI provider is busy right now. Try again later." }, 429)
        : json({ error: "The AI provider could not complete this request." }, 502);
    }

    if (input.mode === "image") {
      const image = imageData(await readImagePayload(response.body));
      if(!image)return json({ error: "No supported image was returned. Try a different description." }, 502);
      const saved=await saveOperation(session.user.id,thread,input.operationId,{prompt:input.prompt,answer:"",generatedImage:true}).catch(()=>false);
      return json({...image,saved});
    }

    if (!response.body || !response.headers.get("content-type")?.includes("text/event-stream")) {
      await response.body?.cancel().catch(() => {});
      return json({ error: "The AI provider did not return a reply stream." }, 502);
    }
    // Relay only answer text and our own terminal states. Never relay raw provider frames.
    const encoder = new TextEncoder();
    const events = textEvents(response.body,config.provider);
    let answer="";
    const stream = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          const next = await events.next();
          if(next.done){
            const saved=await saveOperation(session.user.id,thread,input.operationId,{prompt:input.prompt,answer,...(input.attachment?{attachment:input.attachment}:{})}).catch(()=>false);
            await finish?.();
            controller.enqueue(encoder.encode(JSON.stringify({ done:true,saved })+"\n"));
          }else {answer+=next.value;controller.enqueue(encoder.encode(JSON.stringify({delta:next.value})+"\n"));}
          if (next.done) controller.close();
        } catch {
          await finish?.();
          controller.enqueue(encoder.encode('{"error":"The AI provider did not finish the reply."}\n'));
          controller.close();
        }
      },
      async cancel() {
        upstreamController.abort();
        await events.return(undefined).catch(() => {});
        await finish?.();
      },
    });
    handedToStream=true;
    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return json({ error: "Chat73 Assistant is temporarily unavailable." }, 503);
  } finally { if (!handedToStream) await finish?.(); }
}
