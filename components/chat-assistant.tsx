"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDownToLine, ArrowUp, ImagePlus, MessageCircle, Sparkles, Square, X, Plus, Trash2 } from "lucide-react";
import styles from "./chat-assistant.module.css";

const starters = [
  { label: "Draft a reply", prompt: "Help me write a friendly, concise reply to: " },
  { label: "Say it better", prompt: "Help me make this clearer without changing what I mean: " },
  { label: "Translate", prompt: "Translate this into English: " },
];
type Turn = { prompt: string; answer: string; image?: string; extension?: string; generatedImage?: true };
type Thread = {id:string;turns:Turn[]};
type Summary = {id:string;title:string|null};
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
  const [threads,setThreads]=useState<Summary[]>([]);
  const [threadId,setThreadId]=useState("");
  const [consent,setConsent]=useState(false);
  const [loading,setLoading]=useState(false);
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

  async function refreshThreads(){
    const r=await fetch("/api/assistant/threads",{cache:"no-store"});
    if(!r.ok)throw new Error("Saved chats could not be loaded.");
    const data=await r.json() as {threads:Summary[]};
    setThreads(data.threads);
    return data.threads;
  }
  async function manage(action:"create"|"delete"){
    if(loading||pending||active.current)return;
    if(action==="delete"&&(!threadId||!window.confirm("Delete this assistant chat from Chat73? Provider-retained copies and downloaded images are not erased.")))return;
    setLoading(true);setError("");
    try{
      const r=await fetch("/api/assistant/threads",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,id:threadId})});
      const data=await r.json();
      if(!r.ok)throw new Error(data.error||"Could not update chat.");
      if(action==="create") {setThreadId(data.thread.id);setTurns([]);setThreads(old=>[{id:data.thread.id,title:null},...old]);}
      else {setThreads(old=>old.filter(t=>t.id!==threadId));setThreadId("");setTurns([]);}
      setPrompt("");
    }catch(e){setError(e instanceof Error?e.message:"Could not update chat.")}
    finally{setLoading(false)}
  }
  async function loadThread(id:string){
    if(!id){setThreadId("");setTurns([]);return;}
    const r=await fetch("/api/assistant/threads?id="+encodeURIComponent(id),{cache:"no-store"});
    if(!r.ok)throw new Error("Could not load this assistant chat.");
    const {thread}=await r.json() as {thread:Thread};setThreadId(thread.id);setTurns(thread.turns);
  }
  async function choose(id:string){
    if(loading||pending)return;
    setLoading(true);setError("");setPrompt("");
    try{await loadThread(id)}catch(e){setError(e instanceof Error?e.message:"Could not load chat.")}
    finally{setLoading(false)}
  }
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
      const saved=await refreshThreads().catch(()=>null);
      setAvailability(data.enabled ? "ready" : "off");
      if(saved){const chosen=saved.find(t=>t.id===threadId)||saved[0];await loadThread(chosen?.id||"");}
      else if(data.enabled){setAvailability("error");setError("Saved chats are unavailable. No prompt was sent.");}
    } catch {
      setAvailability("error");
    }
  }

  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitted = prompt.trim();
    if (!submitted || !threadId || !consent || loading || availability !== "ready" || active.current || turns.length>=20 || (mode === "image" && !allowImages)) return;
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setPartial("");
    setPending(submitted);
    let completedTurn:Turn|undefined;
    let saved=true;
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, prompt: submitted, threadId, consent:true }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({})) as { error?: unknown };
        throw new Error(typeof data.error === "string" ? data.error : "Couldn’t complete this request.");
      }
      if (mode === "image") {
        const result = await response.json() as { image?: unknown; extension?: unknown; saved?: unknown };
        if (typeof result.image !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(result.image) ||
            typeof result.extension !== "string" || !["jpg", "png", "webp"].includes(result.extension)) {
          throw new Error("No usable image was returned.");
        }
        const { image, extension } = result as { image: string; extension: string };
        completedTurn={prompt:submitted,answer:"",image,extension,generatedImage:true};saved=result.saved===true;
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
              const next = JSON.parse(line) as { done?: boolean; delta?: unknown; error?: unknown; saved?: boolean };
              if (typeof next.error === "string") throw new Error(next.error);
              if (typeof next.delta === "string") answer += next.delta;
              if (next.done === true) { complete = true; saved=next.saved===true; }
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
        completedTurn={prompt:submitted,answer};
      }
      if(completedTurn){
        const turn=completedTurn;
        setTurns(previous=>[...previous,turn]);
        if(saved)setThreads(old=>old.map(t=>t.id===threadId?{...t,title:t.title||turn.prompt.slice(0,65)}:t));
        else {setError("Reply received but not saved. Another tab may have updated this chat. Download or copy your result before reopening.");setAvailability("error");}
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
      <button type="button" className={launcherClassName ?? `person ${styles.inboxRow}`} onClick={() => void open()}
        aria-label="Open Chat73 Assistant" title="Chat73 Assistant">
        <span className={styles.mark}><Sparkles size={20} aria-hidden="true" /></span><span className="person-copy"><b>Chat73 Assistant</b><small>AI chat · Powered by Grok</small></span>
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
          <div className={styles.threadBar}>
            <label>Saved AI chats <select value={threadId} onChange={e=>choose(e.target.value)} disabled={loading||Boolean(pending)} aria-label="Choose saved assistant chat"><option value="">Choose a chat</option>{threads.map((t,i)=><option key={t.id} value={t.id}>{t.title||"New chat "+(i+1)}</option>)}</select></label>
            <button type="button" onClick={()=>void manage("create")} disabled={loading||Boolean(pending)||availability!=="ready"||threads.length>=10}><Plus size={16}/>New chat</button>
            <button type="button" onClick={()=>void manage("delete")} disabled={loading||Boolean(pending)||!threadId} aria-label="Delete selected AI chat"><Trash2 size={16}/>Delete</button>
          </div>
          <div className={styles.body} ref={transcript}>
            <p className={styles.privacy}>Grok receives your prompt and up to three recent text exchanges from this AI chat only. It cannot see private messages or contacts. Grok may retain API content for up to 30 days. Chat73 saves AI text until you delete its chat (10 chats, 20 exchanges each); generated images stay in this window until you download them, and only their prompts are saved. AI can make mistakes. Don’t include sensitive information.</p>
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
                  <p className={styles.answer}><small>Assistant</small>{turn.generatedImage?"Image generated earlier. Image files are available only if downloaded during generation.":turn.answer}</p>}
              </div>
            ))}
            {pending && <div className={styles.turn}>
              <p className={styles.question}><small>You</small>{pending}</p>
              <p className={styles.answer}><small>Assistant</small>
                {mode === "image" ? "Creating your image…" : partial || "Thinking…"}</p>
            </div>}
          </div>
          <form className={styles.form} onSubmit={ask}>
            <label className={styles.consent}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={Boolean(pending)}/> I agree to send prompts to Grok under the disclosure above.</label>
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
                <button type="submit" className={styles.send} disabled={availability !== "ready" || !prompt.trim() || !threadId || !consent || loading || turns.length>=20}
                  aria-label={mode === "image" ? "Generate image" : "Send prompt"}><ArrowUp size={21} aria-hidden="true" /></button>}
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
