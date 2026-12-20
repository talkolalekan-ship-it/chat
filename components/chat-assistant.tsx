"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownToLine, ArrowUp, ImagePlus, MessageCircle, Sparkles, Square, X } from "lucide-react";
import styles from "./chat-assistant.module.css";

const starters = [
  { label: "Draft a reply", prompt: "Help me write a friendly, concise reply to: " },
  { label: "Say it better", prompt: "Help me make this clearer without changing what I mean: " },
  { label: "Translate", prompt: "Translate this into English: " },
];
type Turn = { prompt: string; answer: string; image?: string; extension?: string };
type Availability = "checking" | "ready" | "off" | "error";
type Mode = "text" | "image";

export default function ChatAssistant({ launcherClassName }: { launcherClassName?: string } = {}) {
  const panel = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const [availability, setAvailability] = useState<Availability>("checking");
  const [allowImages, setAllowImages] = useState(false);
  const [mode, setMode] = useState<Mode>("text");
  const [prompt, setPrompt] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState("");
  const [partial, setPartial] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [turns, pending]);
  useEffect(() => {
    const el = transcript.current;
    if (el && el.scrollHeight - el.clientHeight - el.scrollTop < 220) el.scrollTop = el.scrollHeight;
  }, [partial]);
  useEffect(() => () => active.current?.abort(), []);

  async function open() {
    panel.current?.showModal();
    setAvailability("checking");
    setError("");
    try {
      const response = await fetch("/api/assistant", { cache: "no-store" });
      if (!response.ok) return setAvailability("error");
      const data: { enabled?: boolean; images?: boolean } = await response.json();
      setAllowImages(data.images === true);
      if (!data.images) setMode("text");
      setAvailability(data.enabled ? "ready" : "off");
    } catch {
      setAvailability("error");
    }
  }

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitted = prompt.trim();
    if (!submitted || availability !== "ready" || active.current || (mode === "image" && !allowImages)) return;
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setPartial("");
    setPending(submitted);
    const history = mode === "text" ? turns.filter(turn => !turn.image).slice(-3).flatMap(turn => [
      { role: "user", content: turn.prompt.slice(0, 1_000) },
      { role: "assistant", content: turn.answer.slice(0, 1_800) },
    ]) : [];
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, prompt: submitted, history }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { error?: unknown };
        throw new Error(typeof data.error === "string" ? data.error : "Couldn’t complete this request.");
      }
      if (mode === "image") {
        const result = await response.json() as { image?: unknown; extension?: unknown };
        if (typeof result.image !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(result.image) ||
            typeof result.extension !== "string" || !["jpg", "png", "webp"].includes(result.extension)) {
          throw new Error("No usable image was returned.");
        }
        const { image, extension } = result as { image: string; extension: string };
        setTurns(previous => [...previous.slice(-7), { prompt: submitted, answer: "", image, extension }]);
      } else {
        if (!response.body || !response.headers.get("content-type")?.includes("application/x-ndjson")) {
          throw new Error("Couldn’t read the reply.");
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "", answer = "", complete = false;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let boundary: number;
            while ((boundary = buffer.indexOf("\n")) >= 0) {
              const line = buffer.slice(0, boundary);
              buffer = buffer.slice(boundary + 1);
              if (!line) continue;
              const next = JSON.parse(line) as { done?: boolean; delta?: unknown; error?: unknown };
              if (typeof next.error === "string") throw new Error(next.error);
              if (typeof next.delta === "string") answer += next.delta;
              if (next.done === true) complete = true;
            }
            if (answer.length > 12_000 || buffer.length > 100_000) throw new Error("This reply was too large.");
            setPartial(answer);
            if (complete) break;
          }
        } finally {
          await reader.cancel().catch(() => {});
          reader.releaseLock();
        }
        if (!complete || !answer.trim()) throw new Error("The reply didn’t finish. Try again.");
        setTurns(previous => [...previous.slice(-7), { prompt: submitted, answer }]);
      }
      setPrompt("");
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Couldn’t reach the assistant.");
    } finally {
      active.current = null;
      setPending("");
      setPartial("");
    }
  }

  return (
    <>
      <button type="button" className={launcherClassName ?? `icon-btn ${styles.trigger}`} onClick={() => void open()}
        aria-label="Open Chat73 Assistant" title="Chat73 Assistant">
        <Sparkles size={19} aria-hidden="true" />
      </button>
      <dialog ref={panel} className={styles.dialog} aria-labelledby="chat-assistant-title" onClose={() => active.current?.abort()}>
        <div className={styles.layout}>
          <header className={styles.header}>
            <span className={styles.mark}><Sparkles size={22} aria-hidden="true" /></span>
            <div className={styles.heading}>
              <h2 id="chat-assistant-title">Chat73 Assistant</h2>
              <p>Powered by Grok</p>
            </div>
            <button type="button" className={styles.close} onClick={() => panel.current?.close()}
              aria-label="Close Chat73 Assistant"><X size={21} aria-hidden="true" /></button>
          </header>
          <div className={styles.body} ref={transcript}>
            <p className={styles.privacy}>Grok receives what you submit here and up to three recent text exchanges with this assistant. It can’t see your Chat73 messages or contacts. Grok may retain API content for up to 30 days. Don’t include sensitive details.</p>
            {availability !== "ready" && <p role="status" className={styles.state}>
              {availability === "checking" ? "Checking availability…" : availability === "off" ?
                "The assistant hasn’t been enabled yet." : "Couldn’t check availability. Close and reopen to try again."}
            </p>}
            {availability === "ready" && !turns.length && !pending && mode === "text" && (
              <div className={styles.starters}>{starters.map(starter => <button type="button" key={starter.label}
                onClick={() => { setPrompt(starter.prompt); input.current?.focus(); }}>{starter.label}</button>)}</div>
            )}
            {turns.map((turn, index) => (
              <div className={styles.turn} key={index}>
                <p className={styles.question}><small>You</small>{turn.prompt}</p>
                {turn.image ?
                  <figure className={styles.picture}>
                    {/* This is a validated raster data URL; no additional fetch or image optimizer. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={turn.image} alt="AI-generated result" />
                    <figcaption><a href={turn.image} download={`chat73-image.${turn.extension}`}>
                      <ArrowDownToLine size={14} aria-hidden="true" /> Download image
                    </a></figcaption>
                  </figure> :
                  <p className={styles.answer}><small>Assistant</small>{turn.answer}</p>}
              </div>
            ))}
            {pending && <div className={styles.turn}>
              <p className={styles.question}><small>You</small>{pending}</p>
              <p className={styles.answer}><small>Assistant</small>
                {mode === "image" ? "Creating your image…" : partial || "Thinking…"}</p>
            </div>}
          </div>
          <form className={styles.form} onSubmit={ask}>
            {error && <p className={styles.error} role="alert">{error}</p>}
            {allowImages && <div className={styles.modes} role="group" aria-label="Assistant mode">
              <button type="button" aria-pressed={mode === "text"} disabled={Boolean(pending)} onClick={() => setMode("text")}>
                <MessageCircle size={15} aria-hidden="true" /> Chat
              </button>
              <button type="button" aria-pressed={mode === "image"} disabled={Boolean(pending)} onClick={() => setMode("image")}>
                <ImagePlus size={15} aria-hidden="true" /> Create image
              </button>
            </div>}
            <div className={styles.inputRow}>
              <textarea ref={input} value={prompt} rows={2} maxLength={2400} disabled={Boolean(pending)}
                aria-label={mode === "image" ? "Describe an image" : "Message Chat73 Assistant"}
                placeholder={mode === "image" ? "Describe the image you want…" : "Ask Chat73 Assistant…"}
                onChange={event => setPrompt(event.target.value)}
                onKeyDown={event => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }} />
              {pending ?
                <button type="button" className={styles.send} onClick={() => active.current?.abort()} aria-label="Stop generating">
                  <Square size={17} aria-hidden="true" />
                </button> :
                <button type="submit" className={styles.send} disabled={availability !== "ready" || !prompt.trim()}
                  aria-label={mode === "image" ? "Generate image" : "Send prompt"}><ArrowUp size={21} aria-hidden="true" /></button>}
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
