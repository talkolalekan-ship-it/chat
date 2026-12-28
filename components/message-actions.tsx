"use client";
import {Copy,Forward,Reply,Pencil,Trash2,X,Check} from "lucide-react";
import {isVoiceFilename} from "@/lib/message-interactions";
import {stickerId} from "@/lib/sticker-pack";
import {useEffect,useRef,useState} from "react";
type Choice="reply"|"copy"|"forward"|"edit"|"delete"|"like";
type Props={message:{id:number;body:string;fromMe:boolean;attachmentName?:string|null};onClose:()=>void;onAction:(choice:Choice,value?:string)=>Promise<boolean>|boolean};
const EMOJI=["👍","❤️","😂","😮","😢","🙏"];
export default function MessageActions({message,onClose,onAction}:Props){
 const voiceOnly=isVoiceFilename(message.body,message.attachmentName);const isSticker=!!stickerId(message.body);
 const [mode,setMode]=useState<"menu"|"edit"|"delete">("menu"),[draft,setDraft]=useState(message.body),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const panel=useRef<HTMLDivElement>(null),priorFocus=useRef<HTMLElement|null>(null);
 useEffect(()=>{priorFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;panel.current?.querySelector<HTMLElement>("button")?.focus();return()=>{priorFocus.current?.focus()}},[]);
 useEffect(()=>{if(mode==="edit")panel.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus()},[mode]);
 async function apply(choice:Choice,value?:string){setBusy(true);setError("");try{if(await onAction(choice,value))onClose();else setError("Couldn’t complete this action. Try again.")}catch{setError("Couldn’t complete this action. Try again.")}finally{setBusy(false)}}
 return <div className="message-action-scrim" onClick={()=>{if(!busy)onClose()}}><div ref={panel} className="message-action-sheet" role="dialog" aria-modal="true" aria-label="Message options" onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==="Escape"&&!busy){e.preventDefault();onClose()}if(e.key==="Tab"){const items=Array.from(panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled),textarea:not(:disabled)")??[]);const first=items[0],last=items[items.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}}}>
 <header><div><span>MESSAGE</span><h3>{mode==="edit"?"Edit message":mode==="delete"?"Delete message":"Message options"}</h3></div><button type="button" className="sheet-close" aria-label="Close options" onClick={onClose} disabled={busy}><X size={20}/></button></header>
 {mode==="menu"?<>
 <p className="message-action-preview">{isSticker?"Sticker":voiceOnly?"Voice message":message.body||message.attachmentName||"Shared attachment"}</p>
 <div className="message-emoji-row" aria-label="Reactions">{EMOJI.map(emoji=><button key={emoji} type="button" aria-label={"React "+emoji} onClick={()=>void apply("like",emoji)} disabled={busy}>{emoji}</button>)}</div>
 <div className="message-action-list"><button type="button" disabled={busy} onClick={()=>void apply("reply")}><Reply/>Reply</button><button type="button" disabled={busy} onClick={()=>void apply("forward")}><Forward/>Forward</button>{message.body.trim()&&!voiceOnly&&!isSticker?<button type="button" disabled={busy} onClick={()=>void apply("copy")}><Copy/>Copy</button>:null}{message.fromMe?<>{!voiceOnly&&!isSticker?<button type="button" disabled={busy} onClick={()=>setMode("edit")}><Pencil/>Edit</button>:null}<button type="button" className="danger" disabled={busy} onClick={()=>setMode("delete")}><Trash2/>Delete for everyone</button></>:null}</div>
 </>:mode==="edit"?<form onSubmit={e=>{e.preventDefault();if(draft.trim())void apply("edit",draft.trim())}}><label className="message-edit-label">Message<textarea value={draft} onChange={e=>setDraft(e.target.value)} maxLength={4000} rows={4} disabled={busy}/></label><div className="message-sheet-footer"><button type="button" disabled={busy} onClick={()=>setMode("menu")}>Back</button><button type="submit" className="primary" disabled={busy||!draft.trim()}><Check size={18}/>Save</button></div></form>:<><p>Remove this message for everyone in Chat73? Copies already saved or downloaded cannot be recalled.</p><div className="message-sheet-footer"><button type="button" disabled={busy} onClick={()=>setMode("menu")}>Cancel</button><button type="button" className="danger" disabled={busy} onClick={()=>void apply("delete")}><Trash2 size={18}/>Delete</button></div></>}
 {error?<p role="alert" className="message-sheet-error">{error}</p>:null}</div></div>
}
