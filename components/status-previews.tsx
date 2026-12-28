"use client";
import {useEffect,useRef,useState} from "react";
import {Image,Play,Video,X} from "lucide-react";
import {statusFallbackMediaUrl} from "@/lib/status-media";
import {statusPreviewUrl,statusVisualKind,statusPlaybackPercent} from "@/lib/status-preview";
import styles from "./status-previews.module.css";

type StatusVisual={name:string;text?:string|null;mediaUrl?:string|null;mediaType?:string|null;createdAt:string;own?:boolean};

export function StatusPreview({status}:{status:StatusVisual}){
 const kind=statusVisualKind(status.mediaType,status.mediaUrl);
 const original=status.mediaUrl??"";
 const preview=kind==="text"?null:statusPreviewUrl(original,kind);
 return <PreviewImage key={`${kind}:${original}`} kind={kind} initial={preview??(kind==="image"?original:null)} original={original} name={status.name}/>;
}

function PreviewImage({kind,initial,original,name}:{kind:"image"|"video"|"text";initial:string|null;original:string;name:string}){
 const [source,setSource]=useState(initial);
 function failed(){setSource(current=>kind==="image"&&current!==original?original:null)}
 return <span className={`${styles.preview} ${kind==="text"?styles.textPreview:""}`} aria-hidden="true">
   {source?<img src={source} onError={failed} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer"/>:
     kind==="image"?<Image size={23}/>:kind==="video"?<Video size={23}/>:<span className={styles.initial}>{name.trim().slice(0,1).toUpperCase()||"?"}</span>}
   {kind==="video"?<span className={styles.playBadge}><Play size={14} fill="currentColor"/></span>:null}
 </span>;
}

export function StatusViewer({status,onClose}:{status:StatusVisual;onClose:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const kind=statusVisualKind(status.mediaType,status.mediaUrl);
 useEffect(()=>{const dialog=ref.current;if(dialog&&!dialog.open)dialog.showModal();return()=>{if(dialog?.open)dialog.close()}},[]);
 return <dialog ref={ref} className={styles.viewer} aria-label={`Status by ${status.own?"you":status.name}`} onCancel={e=>{e.preventDefault();onClose()}}>
  <header className={styles.header}>
   <span><strong>{status.own?"My status":status.name}</strong><small>{new Date(status.createdAt).toLocaleString()}</small></span>
   <button type="button" autoFocus onClick={onClose} aria-label="Close status"><X size={24}/></button>
  </header>
  <div className={styles.stage}>
   {kind==="text"?<p className={styles.textStatus}>{status.text||"Status unavailable"}</p>:
    <ViewerMedia key={status.mediaUrl} kind={kind} url={status.mediaUrl!}/>}
  </div>
  {kind!=="text"&&status.text?<div className={styles.caption}>{status.text}</div>:null}
 </dialog>;
}

function ViewerMedia({url,kind}:{url:string;kind:"image"|"video"}){
 const [source,setSource]=useState(url);
 const [failed,setFailed]=useState(false);
 const [progress,setProgress]=useState(0);
 function error(){const next=source===url?statusFallbackMediaUrl(url,kind):null;if(next){setSource(next);setProgress(0)}else setFailed(true)}
 if(failed)return <p role="status">This {kind==="video"?"video":"photo"} couldn’t load. Close and try again.</p>;
 if(kind==="image")return <img className={styles.media} src={source} alt="Status photo" onError={error} referrerPolicy="no-referrer"/>;
 return <div className={styles.videoStage}>
  <progress className={styles.progress} aria-label="Video playback progress" max={100} value={progress}/>
  <video className={styles.media} key={source} src={source} controls playsInline autoPlay preload="metadata" onError={error}
   onTimeUpdate={e=>setProgress(statusPlaybackPercent(e.currentTarget.currentTime,e.currentTarget.duration))}
   onLoadedMetadata={e=>setProgress(statusPlaybackPercent(e.currentTarget.currentTime,e.currentTarget.duration))}
   onEnded={()=>setProgress(100)}/>
 </div>;
}
