import { auth } from "@/lib/auth";
import { pool } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const maxBodyBytes = 10_000;
const maxPromptCharacters = 2_400;
const dailyAccountLimit = 8;
const dailyAppLimit = 80;
const systemPrompt = [
  "You are Chat Assistant, a text-only assistant in a messaging app.",
  "You only have the single prompt sent to you and have no access to the user's messages, identity, contacts, tools, or app account.",
  "Never claim to have performed actions in the app. Reply concisely in the language the user uses.",
  "You can help write a message, translate supplied text, or brainstorm. If a request is unsafe, decline briefly and suggest a safe alternative.",
].join(" ");

function json(body: Record<string, unknown>, status = 200, headers?: HeadersInit) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
}

function getConfig(request: Request) {
  if (process.env.CHAT_AI_ENABLED !== "true") return null;
  const model = process.env.CHAT_AI_MODEL?.trim();
  const token = process.env.AI_GATEWAY_API_KEY?.trim() ||
    (process.env.VERCEL === "1" ? request.headers.get("x-vercel-oidc-token") : null) ||
    process.env.VERCEL_OIDC_TOKEN?.trim();
  if (!model || !token || !/^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/i.test(model)) return null;
  return { model, token };
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const fetchSite = request.headers.get("sec-fetch-site");
  return origin === new URL(request.url).origin && (!fetchSite || fetchSite === "same-origin");
}

async function readPrompt(request: Request): Promise<{ prompt: string } | { status: number; error: string }> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return { status: 415, error: "Expected a JSON request." };
  }
  if (Number(request.headers.get("content-length")) > maxBodyBytes) {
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
      if (bytes > maxBodyBytes) {
        await reader.cancel().catch(() => {});
        return { status: 413, error: "This request is too large." };
      }
      body += decoder.decode(value, { stream: true });
    }
    const data: unknown = JSON.parse(body + decoder.decode());
    if (!data || typeof data !== "object" || !("prompt" in data) || typeof data.prompt !== "string") {
      return { status: 400, error: "Enter a prompt first." };
    }
    const prompt = data.prompt.trim();
    if (!prompt || prompt.length > maxPromptCharacters) {
      return { status: 400, error: "Use 1–2,400 characters for your prompt." };
    }
    return { prompt };
  } catch {
    return { status: 400, error: "This request could not be read." };
  } finally {
    reader.releaseLock();
  }
}

// PostgreSQL counts usage across regions and instances. Both scopes must pass.
async function reserveUsage(userId: string) {
  const connection = await pool.connect();
  try {
    await connection.query("BEGIN");
    for (const [key, limit] of [["app", dailyAppLimit], [`user:${userId}`, dailyAccountLimit]] as const) {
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
    if (!session?.user) return json({ error: "Sign in to use Chat Assistant." }, 401);
    return json({ enabled: Boolean(getConfig(request)) });
  } catch {
    return json({ error: "Assistant availability could not be checked." }, 503);
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return json({ error: "Request origin was not accepted." }, 403);

  try {
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return json({ error: "Sign in to use Chat Assistant." }, 401);
    const config = getConfig(request);
    if (!config) return json({ error: "Chat Assistant is not enabled on this deployment." }, 503);

    const input = await readPrompt(request);
    if ("error" in input) return json({ error: input.error }, input.status);

    if (!await reserveUsage(session.user.id)) {
      return json({ error: "Chat Assistant reached its daily request limit. Try again tomorrow." }, 429);
    }

    const response = await fetch("https://ai-gateway.vercel.sh/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: "system", content: systemPrompt }, { role: "user", content: input.prompt }],
        max_completion_tokens: 700,
        providerOptions: { gateway: { disallowPromptTraining: true } },
      }),
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(18_000)]),
      cache: "no-store",
      redirect: "error",
    });

    if (!response.ok) {
      if (response.status === 429) return json({ error: "The AI provider is busy. Try again later." }, 429);
      return json({ error: "The AI provider could not answer right now." }, 502);
    }
    const data = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
    const answer = data.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || !answer.trim()) {
      return json({ error: "There was no answer. Try rephrasing your prompt." }, 502);
    }
    return json({ answer: answer.trim().slice(0, 12_000) });
  } catch {
    return json({ error: "Chat Assistant is temporarily unavailable." }, 503);
  }
}
