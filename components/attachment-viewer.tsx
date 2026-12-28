"use client";
import {useEffect,useRef,useState} from "react";
import {FileText,Download,ExternalLink,Play,Maximize2,X} from "lucide-react";
import AudioMessage from "./audio-message";
import {attachmentUrl,attachmentKind,readTextPreview} from "@/lib/attachment-preview.mjs";
import styles from "./attachment-viewer.module.css";

type Props={url:string;mimeType?:string|null;name?:string|null};

export default function AttachmentViewer({url,mimeType,name}:Props){
  const safe=attachmentUrl(url),kind=attachmentKind(mimeType),label=name?.trim()||"Shared attachment";
  const [open,setOpen]=useState(false);
  const [failed,setFailed]=useState(false);
  const trigger=useRef<HTMLButtonElement>(null);
  if(!safe)return <span className={styles.unavailable}>Attachment unavailable</span>;
  const close=()=>{setOpen(false);requestAnimationFrame(()=>trigger.current?.focus())};
  return <div className={styles.attachment}>
   {kind==="audio"?<><AudioMessage url={safe}/><button type="button" className={styles.audioExpand} ref={trigger} onClick={()=>setOpen(true)} aria-label="Open audio preview"><Maximize2 size={15}/> Preview audio</button></>:kind==="image"&&!failed?<button type="button" ref={trigger} className={styles.picture} onClick={()=>setOpen(true)} aria-label={"Open "+label}><img src={safe} alt={label} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/><span className={styles.expand}><Maximize2 size={16}/></span></button>:<button type="button" ref={trigger} className={styles.card} aria-label={"Open "+label} onClick={()=>setOpen(true)}><span className={styles.icon}>{kind==="video"?<Play size={24}/>:<FileText size={24}/>}</span><span><b>{label}</b><small>{kind==="video"?"Play video":kind==="pdf"?"Open PDF":kind==="text"?"Preview text":kind==="image"?"Open image":"Open file"}</small></span><ExternalLink size={18}/></button>}
   {open?<AttachmentDialog key={safe} url={safe} kind={kind} name={label} onClose={close}/>:null}
  </div>
}

function AttachmentDialog({url,kind,name,onClose}:{url:string;kind:string;name:string;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const [failed,setFailed]=useState(false),[preview,setPreview]=useState<string|null>(null);
 useEffect(()=>{const node=ref.current;node?.showModal();return()=>{node?.close()}},[]);
 useEffect(()=>{if(kind!=="text")return;const controller=new AbortController();let stale=false;const timeout=setTimeout(()=>controller.abort(),12000);void fetch(url,{signal:controller.signal,credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"}).then(response=>readTextPreview(response)).then(value=>{if(!stale)setPreview(value)}).catch(()=>{if(!stale)setFailed(true)}).finally(()=>clearTimeout(timeout));return()=>{stale=true;controller.abort();clearTimeout(timeout)}},[kind,url]);
 return <dialog ref={ref} className={styles.dialog} aria-label="Attachment preview" onPointerDown={e=>e.stopPropagation()} onPointerMove={e=>e.stopPropagation()} onContextMenu={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();onClose()}} onClick={e=>{if(e.target===e.currentTarget)onClose()}}><div className={styles.sheet}>
   <header className={styles.header}><strong title={name}>{kind==="audio"?"Audio":name}</strong><button type="button" aria-label="Close attachment" onClick={onClose} autoFocus><X size={22}/></button></header>
   <div className={styles.stage}>
   {failed?<p role="status">This file could not be previewed here. Open it in your browser or download it below.</p>:kind==="image"?<img src={url} alt={name} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:kind==="video"?<video src={url} controls playsInline preload="metadata" onError={()=>setFailed(true)}/>:kind==="audio"?<AudioMessage url={url}/>:kind==="pdf"?<><iframe title="PDF preview" src={url} sandbox="" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/><small>PDF previews depend on your browser. If blank, use Open in browser.</small></>:kind==="text"?preview===null?<p role="status">Loading text preview…</p>:<pre className={styles.textPreview}>{preview||"This text file is empty."}</pre>:<p>Open this file using your device’s supported apps. In-app preview is not available for this format.</p>}
   </div>
   <footer className={styles.footer}><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={17}/> Open in browser</a><a href={url} download={name} target="_blank" rel="noopener noreferrer"><Download size={17}/> Download / save</a></footer>
  </div></dialog>
}
