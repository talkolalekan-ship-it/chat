"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowUp, Sparkles, X } from "lucide-react";
import styles from "./chat-assistant.module.css";

const starters = [
  { label: "Draft a reply", prompt: "Help me write a friendly, concise reply to: " },
  { label: "Say it better", prompt: "Help me make this clearer without changing what I mean: " },
  { label: "Translate", prompt: "Translate this into English: " },
];
type Turn = { prompt: string; answer: string };
type Availability = "checking" | "ready" | "off" | "error";

export default function ChatAssistant({ launcherClassName }: { launcherClassName?: string } = {}) {
  const panel = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const busyRef = useRef(false);
  const [availability, setAvailability] = useState<Availability>("checking");
  const [prompt, setPrompt] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");

  async function open() {
    panel.current?.showModal();
    setAvailability("checking");
    setError("");
    try {
      const response = await fetch("/api/assistant", { cache: "no-store" });
      if (!response.ok) {
        setAvailability("error");
        return;
      }
      const data: { enabled?: boolean } = await response.json();
      setAvailability(data.enabled ? "ready" : "off");
    } catch {
      setAvailability("error");
    }
  }

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitted = prompt.trim();
    if (!submitted || availability !== "ready" || busyRef.current) return;
    setError("");
    setPending(submitted);
    busyRef.current = true;
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: submitted }),
      });
      const data = await response.json() as { answer?: unknown; error?: unknown };
      if (!response.ok || typeof data.answer !== "string") {
        setError(typeof data.error === "string" ? data.error : "Couldn’t get an answer. Try again.");
        return;
      }
      const answer = data.answer;
      setTurns((previous) => [...previous.slice(-7), { prompt: submitted, answer }]);
      setPrompt("");
    } catch {
      setError("Couldn’t reach Chat Assistant. Your prompt is still here.");
    } finally {
      busyRef.current = false;
      setPending("");
    }
  }

  return (
    <>
      <button type="button" className={launcherClassName ?? `icon-btn ${styles.trigger}`} onClick={() => void open()}
        aria-label="Open Chat Assistant" title="Chat Assistant">
        <Sparkles size={19} aria-hidden="true" />
      </button>
      <dialog ref={panel} className={styles.dialog} aria-labelledby="chat-assistant-title">
        <div className={styles.layout}>
          <header className={styles.header}>
            <span className={styles.mark}><Sparkles size={22} aria-hidden="true" /></span>
            <div className={styles.heading}>
              <h2 id="chat-assistant-title">Chat Assistant</h2>
              <p>A separate space to write, translate, and brainstorm</p>
            </div>
            <button type="button" className={styles.close} onClick={() => panel.current?.close()}
              aria-label="Close Chat Assistant"><X size={21} aria-hidden="true" /></button>
          </header>
          <div className={styles.body}>
            <p className={styles.privacy}>Only the text you submit here goes to the AI provider. It can’t see your chats or contacts. Each request is separate, so don’t share sensitive information.</p>
            {availability !== "ready" && <p role="status" className={styles.state}>
              {availability === "checking" ? "Checking availability…" : availability === "off" ?
                "Chat Assistant isn’t enabled on this deployment." : "Couldn’t check availability. Close and reopen to try again."}
            </p>}
            {availability === "ready" && !turns.length && !pending && (
              <div className={styles.starters} aria-label="Prompt starters">
                {starters.map(({ label, prompt: example }) =>
                  <button type="button" key={label} onClick={() => { setPrompt(example); input.current?.focus(); }}>{label}</button>)}
              </div>
            )}
            <div role="log" aria-label="Assistant replies" className={styles.log}>
              {turns.map(({ prompt: question, answer }, index) => (
                <div className={styles.turn} key={index}>
                  <p className={styles.question}><small>You</small>{question}</p>
                  <p className={styles.answer}><small>Chat Assistant</small>{answer}</p>
                </div>
              ))}
              {pending && <p role="status" className={styles.state}>Writing a reply…</p>}
            </div>
          </div>
          {availability === "ready" && <form className={styles.form} onSubmit={ask}>
            {error && <p className={styles.error} role="alert">{error}</p>}
            <div className={styles.inputRow}>
              <textarea ref={input} aria-label="Prompt for Chat Assistant" placeholder="Ask Chat Assistant…"
                maxLength={2400} rows={2} value={prompt} readOnly={Boolean(pending)}
                onChange={(event) => setPrompt(event.target.value)} />
              <button type="submit" className={styles.send} disabled={!prompt.trim() || Boolean(pending)}
                aria-label="Send prompt"><ArrowUp size={22} aria-hidden="true" /></button>
            </div>
          </form>}
        </div>
      </dialog>
    </>
  );
}
