import assert from "node:assert/strict";
import test from "node:test";
import { getChatAiConfig, imageData, limits, parseInput, providerRequest, quotaScopes, readImagePayload, textEvents } from "../lib/chat-ai.ts";

const enabled = { CHAT_AI_ENABLED: "true", CHAT_AI_PROVIDER: "xai", CHAT_AI_SPEND_APPROVED: "true", XAI_API_KEY: "fixture-only" };
const encoder = new TextEncoder();

function stream(bytes, stride = 7) {
  const value = typeof bytes === "string" ? encoder.encode(bytes) : bytes;
  return new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < value.length; offset += stride) controller.enqueue(value.subarray(offset, offset + stride));
      controller.close();
    },
  });
}

async function rendered(body) {
  let output = "";
  for await (const delta of textEvents(body)) output += delta;
  return output;
}

test("features fail closed without independent flags and a valid model configuration", () => {
  assert.equal(getChatAiConfig({}), null);
  assert.equal(getChatAiConfig({ ...enabled, CHAT_AI_SPEND_APPROVED: "false" }), null);
  assert.equal(getChatAiConfig({ ...enabled, XAI_API_KEY: "" }), null);
  assert.equal(getChatAiConfig({ ...enabled, CHAT_AI_PROVIDER: "gateway" }), null);
  assert.equal(getChatAiConfig({ ...enabled, CHAT_AI_MODEL: "xai/grok-4.7" }), null);
  assert.equal(getChatAiConfig(enabled).image, null);
  assert.equal(getChatAiConfig({ ...enabled, CHAT_AI_IMAGES_ENABLED: "true", CHAT_AI_IMAGE_MODEL: "unknown" }).image, null);
  assert.equal(getChatAiConfig({ ...enabled, CHAT_AI_IMAGES_ENABLED: "true" }).image, "grok-imagine-image-2.0");
});

test("only bounded and alternating user/assistant history is allowed", () => {
  assert.equal(parseInput({ prompt: "x".repeat(2401) }).status, 400);
  assert.equal(parseInput({ mode: "video", prompt: "test" }).status, 400);
  assert.equal(parseInput({ mode: "text", prompt: "test", history: [{ role: "system", content: "forged" }] }).status, 400);
  const history = [{ role: "user", content: "Hello" }, { role: "assistant", content: "Hi!" }];
  assert.equal(parseInput({ mode: "image", prompt: "test", history }).status, 400);
  assert.deepEqual(parseInput({ prompt: " follow up ", history, contacts: ["ignored"] }), { mode: "text", prompt: "follow up", history });
});

test("provider requests do not share account data, opt out of stored response chaining, and use an explicit one-image mode", () => {
  const config = getChatAiConfig({ ...enabled, CHAT_AI_IMAGES_ENABLED: "true" });
  const text = providerRequest(config, parseInput({ prompt: "Explain rain", contacts: ["user-contact-secret-fixture"] }));
  assert.equal(text.url, "https://api.x.ai/v1/responses");
  assert.equal(text.body.store, false);
  assert.equal(text.body.stream, true);
  assert.ok(text.body.max_output_tokens <= 1000);
  assert.equal(text.body.input[0].role, "system");
  assert.equal(text.body.input[1].content, "Explain rain");
  assert.doesNotMatch(JSON.stringify(text.body), /fixture-only|user-contact-secret-fixture|\x22contacts\x22/);
  const image = providerRequest(config, parseInput({ mode: "image", prompt: "A pot of flowers" }));
  assert.equal(image.url, "https://api.x.ai/v1/images/generations");
  assert.deepEqual(image.body, { model: "grok-imagine-image-2.0", prompt: "A pot of flowers", n: 1, resolution: "1k", response_format: "b64_json", quality: "low" });
});

test("image requests reserve both shared caps and the lower image-specific caps", () => {
  assert.deepEqual(quotaScopes("fixture", "text"), [["app", 80], ["user:fixture", 8]]);
  assert.deepEqual(quotaScopes("fixture", "image"), [["app", 80], ["user:fixture", 8], ["image:app", 10], ["image:user:fixture", 1]]);
});

test("mock provider fragmented SSE streams answer text but not reasoning or raw provider metadata", async () => {
  const events = [
    'event: response.reasoning_summary_text.delta\r\ndata: {"type":"response.reasoning_summary_text.delta","delta":"hidden"}',
    'data: {"type":"response.output_text.delta","delta":"Héllo "}',
    'data: {"type":"response.output_text.delta","delta":"🌍"}',
    'data: {"type":"response.completed","response":{"usage":{"internal":true}}}',
  ].join("\r\n\r\n") + "\r\n\r\n";
  assert.equal(await rendered(stream(events, 3)), "Héllo 🌍");
  await assert.rejects(rendered(stream('data: {"type":"response.failed"}\n\n')), /failed/);
  await assert.rejects(rendered(stream('data: {"type":"response.output_text.delta","delta":"cut"}\n\n')), /early/);
});

test("mock image response accepts raster bytes and refuses URLs, scripts, and oversized bodies", async () => {
  const supported = { data: [{ b64_json: "iVBORw0KGgo=" }] };
  assert.deepEqual(imageData(await readImagePayload(stream(JSON.stringify(supported)))), { image: "data:image/png;base64,iVBORw0KGgo=", extension: "png" });
  assert.equal(imageData({ data: [{ url: "https://untrusted.test/pic" }] }), null);
  assert.equal(imageData({ data: [{ b64_json: btoa("<svg></svg>") }] }), null);
  assert.equal(await readImagePayload(stream("x".repeat(limits.base64Characters + 8_001), 100_000)), null);
});

test("Groq is independently gated, text-only, and cannot call xAI",async()=>{
 const env={CHAT_AI_ENABLED:"true",CHAT_AI_PROVIDER:"groq",CHAT_AI_GROQ_FREE_APPROVED:"true",GROQ_API_KEY:"synthetic-only",CHAT_AI_IMAGES_ENABLED:"true"};
 assert.equal(getChatAiConfig({...env,CHAT_AI_GROQ_FREE_APPROVED:"false"}),null);
 assert.equal(getChatAiConfig({...env,CHAT_AI_MODEL:"grok-4.7"}),null);
 const config=getChatAiConfig(env);
 assert.equal(config.provider,"groq");
 assert.equal(config.image,null);
 const req=providerRequest(config,parseInput({prompt:"Hello"}));
 assert.equal(req.url,"https://api.groq.com/openai/v1/chat/completions");
 assert.equal(req.body.model,"openai/gpt-oss-20b");
 assert.equal(req.body.max_completion_tokens,1000);
 assert.equal(req.body.include_reasoning,false);
 assert.equal(req.body.messages[1].content,"Hello");
 assert.throws(()=>providerRequest(config,parseInput({mode:"image",prompt:"Hello"})),/disabled/);
 let result="";
 for await(const delta of textEvents(stream('data: {"choices":[{"delta":{"reasoning":"private"}}]}\n\ndata: {"choices":[{"delta":{"content":"Hi 🌍"}}]}\n\ndata: [DONE]\n\n',3),"groq"))result+=delta;
 assert.equal(result,"Hi 🌍");
});
