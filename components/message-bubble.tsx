"use client";
import {Ellipsis} from "lucide-react";
import {useEffect,useRef,type ReactNode,type PointerEvent,type MouseEvent} from "react";
import {shouldCancelHold} from "@/lib/message-interactions";
function interactive(target:EventTarget|null){return target instanceof Element&&!!target.closest("button,a,input,textarea,select,audio,video")}
export default function MessageBubble({id,fromMe,deleted,onOpen,children}:{id:number;fromMe:boolean;deleted?:boolean;onOpen:()=>void;children:ReactNode}){
 const press=useRef<{id:number;x:number;y:number;timer:ReturnType<typeof setTimeout>}|null>(null);
 const cancel=()=>{if(press.current){clearTimeout(press.current.timer);press.current=null}};
 useEffect(()=>cancel,[]);
 function down(e:PointerEvent<HTMLDivElement>){
  if(deleted||e.pointerType==="mouse"||!e.isPrimary||interactive(e.target))return;
  cancel();const point={id:e.pointerId,x:e.clientX,y:e.clientY,timer:setTimeout(()=>{press.current=null;onOpen()},450)};
  press.current=point;
 }
 function move(e:PointerEvent<HTMLDivElement>){if(press.current?.id===e.pointerId&&shouldCancelHold(press.current,{x:e.clientX,y:e.clientY}))cancel()}
 function context(e:MouseEvent<HTMLDivElement>){if(deleted||interactive(e.target))return;e.preventDefault();cancel();onOpen()}
 return <div data-message-id={id} className={"bubble long-press-bubble "+(fromMe?"mine":"")} onPointerDown={down} onPointerMove={move} onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel} onContextMenu={context}>
  {children}{!deleted?<button className="message-more" type="button" aria-label="Message options" aria-haspopup="dialog" title="Message options (or long-press)" onClick={onOpen}><Ellipsis size={18}/></button>:null}
 </div>
}
