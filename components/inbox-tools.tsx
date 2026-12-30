"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {Ellipsis,UsersRound,Radio,CheckCheck,Download,Settings,LogOut,X,Search,Camera,Send} from "lucide-react";
import styles from "./inbox-tools.module.css";
import {attachmentFilePolicy,PHOTO_ACCEPT} from "@/lib/attachment-policy";
export function InboxMenu({onNewGroup,onBroadcast,onMarkRead,onSignOut,canMarkRead}:{onNewGroup:()=>void;onBroadcast:()=>void;onMarkRead:()=>void;onSignOut:()=>void;canMarkRead:boolean}){
 const menu=useRef<HTMLDetailsElement>(null);
 const close=()=>{if(menu.current)menu.current.open=false};
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(e.target instanceof Node&&!menu.current?.contains(e.target))close()};document.addEventListener("pointerdown",outside);return()=>document.removeEventListener("pointerdown",outside)},[]);
 const action=(fn:()=>void)=>{close();fn()};
 return <details ref={menu} className={styles.mainMenu} onKeyDown={e=>{if(e.key==="Escape"){close();menu.current?.querySelector("summary")?.focus()}}}><summary className="icon-btn" aria-label="More options" title="More options"><Ellipsis size={20}/></summary><div className={styles.menuPanel}>
  <button type="button" onClick={()=>action(onNewGroup)}><UsersRound/>New group</button><button type="button" onClick={()=>action(onBroadcast)}><Radio/>New broadcast</button><button type="button" disabled={!canMarkRead} onClick={()=>action(onMarkRead)}><CheckCheck/>Mark all direct chats read</button>
  <a href="/install" onClick={close}><Download/>Install Chat73</a><a href="/settings" onClick={close}><Settings/>Settings</a><button type="button" onClick={()=>action(onSignOut)}><LogOut/>Sign out</button>
 </div></details>
}
type BroadcastPerson={id:string;name:string;image:string|null};
export function BroadcastDialog({people,disabled,onClose,onQueue}:{people:BroadcastPerson[];disabled:boolean;onClose:()=>void;onQueue:(ids:string[],body:string)=>{queued:string[];error?:string}}){
 const dialog=useRef<HTMLDialogElement>(null);
 const [query,setQuery]=useState(""),[body,setBody]=useState(""),[selected,setSelected]=useState<string[]>([]),[error,setError]=useState("");
 useEffect(()=>{dialog.current?.showModal();return()=>dialog.current?.close()},[]);
 const filtered=people.filter(p=>p.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 function submit(e:FormEvent){e.preventDefault();if(disabled||!selected.length||!body.trim())return;
  if(!window.confirm(`Queue this text separately to ${selected.length} selected chat${selected.length===1?"":"s"}?`))return;
  const result=onQueue(selected,body);const sent=new Set(result.queued);if(result.queued.length===selected.length){onClose();return}setSelected(ids=>ids.filter(id=>!sent.has(id)));setError(result.error||"Some messages couldn't be queued. Review remaining recipients.");
 }
 return <dialog ref={dialog} className={styles.dialog} aria-labelledby="broadcast-title" onCancel={onClose}><form onSubmit={submit}><header><h2 id="broadcast-title">New broadcast</h2><button type="button" aria-label="Close broadcast" onClick={onClose}><X/></button></header>
  <p>Send the same text separately to up to 10 people from your chats. They won't see the other recipients.</p><label className={styles.search}><Search size={17}/><input aria-label="Search your chats" placeholder="Search your chats" value={query} onChange={e=>setQuery(e.target.value)}/></label><section className={styles.recipients} aria-label="Choose recipients">{filtered.length?filtered.map(p=><label key={p.id}><input type="checkbox" checked={selected.includes(p.id)} disabled={!selected.includes(p.id)&&selected.length>=10} onChange={e=>setSelected(v=>e.target.checked?[...v,p.id]:v.filter(id=>id!==p.id))}/>{p.image?<img src={p.image} alt=""/>:<span className={styles.initial}>{p.name.slice(0,1).toUpperCase()}</span>}<span>{p.name}</span></label>):<p>No matching chats.</p>}</section>
  <label>Message<textarea rows={3} maxLength={4000} value={body} onChange={e=>setBody(e.target.value)} required/></label>{error?<p role="alert">{error}</p>:null}<button className={styles.confirm} type="submit" disabled={disabled||!selected.length||!body.trim()}><Send size={17}/> Queue to {selected.length} {selected.length===1?"chat":"chats"}</button>
 </form></dialog>
}
export function CameraAttachment({disabled,onSend}:{disabled:boolean;onSend:(file:File)=>Promise<boolean>}){
 const dialog=useRef<HTMLDialogElement>(null),fileInput=useRef<HTMLInputElement>(null);
 const [photo,setPhoto]=useState<{file:File;url:string}|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(""),[loadedUrl,setLoadedUrl]=useState("");
 useEffect(()=>{if(photo)dialog.current?.showModal();return()=>{if(photo)URL.revokeObjectURL(photo.url)}},[photo]);
 const discard=()=>{if(busy)return;dialog.current?.close();setPhoto(null);setError("");setLoadedUrl("")};
 async function send(){if(!photo||busy||disabled||loadedUrl!==photo.url||!photo.url)return;setBusy(true);let ok=false;try{ok=await onSend(photo.file)}catch{}finally{setBusy(false)}
  if(ok){dialog.current?.close();setPhoto(null);setError("")}else setError("Could not send the photo. Try again or discard it.");
 }
 return <><button type="button" className={styles.camera} title="Take a photo or choose an image" aria-label="Take a photo" disabled={disabled||busy} onClick={()=>fileInput.current?.click()}><Camera size={20}/></button><input ref={fileInput} hidden type="file" accept={PHOTO_ACCEPT} capture="environment" aria-label="Camera photo" disabled={disabled||busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setLoadedUrl("");const policy=attachmentFilePolicy(file.type,file.name,file.size);if(!policy||policy.resourceType!=="image"){setError("Choose a JPEG, PNG, WebP or GIF under 25 MB. Other formats may need conversion on your phone.");setPhoto({file,url:""});return}setError("");setPhoto({file,url:URL.createObjectURL(file)})}}/>{photo?<dialog ref={dialog} className={styles.dialog} aria-labelledby="photo-title" onCancel={e=>{e.preventDefault();discard()}}><div><header><h2 id="photo-title">Photo preview</h2><button type="button" aria-label="Discard photo" onClick={discard} disabled={busy}><X/></button></header>{photo.url?<img key={photo.url} className={styles.preview} src={photo.url} alt="Photo to send" onLoad={()=>setLoadedUrl(photo.url)} onError={()=>{setLoadedUrl("");setError("This photo could not be previewed. Discard it and choose a compatible JPEG or PNG.")}}/>:null}{error?<p role="alert">{error}</p>:null}<button type="button" className={styles.confirm} disabled={busy||disabled||!photo.url||loadedUrl!==photo.url} onClick={()=>void send()}><Send size={17}/>{busy?"Sending…":"Send photo"}</button><button type="button" className={styles.discard} onClick={discard} disabled={busy}>Discard</button></div></dialog>:null}</>
}
