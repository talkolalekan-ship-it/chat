"use client";

import { useEffect, useRef, useState } from "react";
import { publishMediaStatus, publishStatus } from "@/app/actions/chat";
import { STATUS_MAX_BYTES, statusFallbackMediaUrl, statusMediaMime } from "@/lib/status-media";
import styles from "./status-composer.module.css";

export type StatusMode = "text" | "media";
export type PublishedStatus = Extract<Awaited<ReturnType<typeof publishStatus>>, {ok: true}>["status"];
type Props = {
  initialMode: StatusMode;
  onClose: () => void;
  onPosted: (status: PublishedStatus) => void;
  upload: (file: File, mimeType: string) => Promise<string>;
};

export default function StatusComposer({initialMode,onClose,onPosted,upload}:Props) {
  const dialog=useRef<HTMLDialogElement>(null);
  const inFlight=useRef(false);
  const [mode,setMode]=useState(initialMode);
  const [text,setText]=useState("");
  const [audience,setAudience]=useState<"contacts"|"everyone">("contacts");
  const [file,setFile]=useState<File|null>(null);
  const [uploaded,setUploaded]=useState<{file:File;url:string}|null>(null);
  const [progress,setProgress]=useState("");
  const [error,setError]=useState("");

  useEffect(()=>{dialog.current?.showModal()},[]);

  async function post(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(inFlight.current)return;
    setError("");
    const mime=file?statusMediaMime(file.type,file.name):null;
    if(mode==="media"&&(!file||!mime)){
      setError("Choose a supported photo or video.");
      return;
    }
    if(mode==="media"&&file&&(file.size<1||file.size>STATUS_MAX_BYTES)){
      setError("Choose a file that is 25 MB or smaller.");
      return;
    }
    inFlight.current=true;
    try{
      if(mode==="text"){
        setProgress("Posting status…");
        const result=await publishStatus(text,audience);
        if(!result.ok)throw new Error(result.error);
        onPosted(result.status);
      }else if(file&&mime){
        setProgress(uploaded?.file===file?"Posting status…":"Uploading media…");
        const url=uploaded?.file===file?uploaded.url:await upload(file,mime);
        setUploaded({file,url});
        setProgress("Posting status…");
        const result=await publishMediaStatus({url,mimeType:mime,name:file.name,size:file.size,privacy:audience});
        if(!result.ok)throw new Error(result.error);
        onPosted(result.status);
      }
    }catch(problem){
      setError(problem instanceof Error?problem.message:"Status couldn’t be posted. Try again.");
    }finally{
      setProgress("");
      inFlight.current=false;
    }
  }

  return <dialog ref={dialog} className={styles.dialog} onCancel={e=>{e.preventDefault();if(!inFlight.current)onClose()}} aria-labelledby="status-compose-title">
    <form onSubmit={post} className={styles.panel}>
      <header><h2 id="status-compose-title">New status</h2><p>Your post leaves the Updates feed after 24 hours.</p></header>
      <div className={styles.modes} role="group" aria-label="Status type">
        <button type="button" disabled={!!progress} aria-pressed={mode==="text"} onClick={()=>{setMode("text");setError("")}}>Text</button>
        <button type="button" disabled={!!progress} aria-pressed={mode==="media"} onClick={()=>{setMode("media");setError("")}}>Photo or video</button>
      </div>
      {mode==="text"?<label>Status text<textarea required maxLength={500} value={text} onChange={e=>setText(e.target.value)} placeholder="What’s new?" rows={4} disabled={!!progress}/><small>{text.length}/500</small></label>:
      <label>Photo or video<input type="file" accept="image/*,video/*,.heic,.heif,.mov,.m4v,.3gp" onChange={e=>{setFile(e.target.files?.[0]??null);setUploaded(null);setError("")}} disabled={!!progress}/><small>{file?file.name:"Up to 25 MB"}</small></label>}
      <label>Who can see this in Updates?<select disabled={!!progress} value={audience} onChange={e=>setAudience(e.target.value==="everyone"?"everyone":"contacts")}><option value="contacts">My contacts</option><option value="everyone">Everyone on Chat</option></select></label>
      {mode==="media"?<p>Anyone with the file link may still be able to open it after the post leaves Updates. Only share media you’re comfortable with others seeing.</p>:null}
      {error?<p role="alert" className={styles.error}>{error}</p>:null}
      {progress?<p role="status">{progress}</p>:null}
      <div className={styles.actions}>
        <button type="button" disabled={!!progress} onClick={onClose}>Cancel</button>
        <button type="submit" disabled={!!progress||(mode==="text"?!text.trim():!file)}>Post status</button>
      </div>
    </form>
  </dialog>
}

export function StatusMediaPlayer({url,kind}:{url:string;kind:"image"|"video"}){
  const [fallback,setFallback]=useState<string|null>(null);
  const [failed,setFailed]=useState(false);
  function onError(){
    const next=fallback?null:statusFallbackMediaUrl(url,kind);
    if(next)setFallback(next);
    else setFailed(true);
  }
  if(failed)return <p role="status">This {kind==="video"?"video":"photo"} couldn’t load on this device.</p>;
  return kind==="video"?
    <video key={fallback??url} src={fallback??url} controls playsInline preload="metadata" onError={onError}/>:
    <img src={fallback??url} alt="Status update" onError={onError}/>;
}
