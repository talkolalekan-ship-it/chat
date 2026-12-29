"use client";
import {ArrowDownLeft,ArrowUpRight,PhoneMissed,Phone,Video} from "lucide-react";
import {answeredDuration,historyLabel,type CallHistoryItem} from "@/lib/call-history.mjs";
import styles from "./call-history-card.module.css";
export default function CallHistoryCard({item,onCallback,disabled=false}:{item:CallHistoryItem;onCallback:()=>void;disabled?:boolean}){
 const {kind,who,status}=historyLabel(item),duration=answeredDuration(item);
 const missed=item.status==="missed"||item.status==="rejected";
 const active=item.status==="ringing"||item.status==="accepted";
 return <div className={styles.card} data-call-id={item.id}>
  <span aria-hidden="true" className={missed?styles.missed:styles.direction}>{missed?<PhoneMissed size={19}/>:item.direction==="outgoing"?<ArrowUpRight size={19}/>:<ArrowDownLeft size={19}/>}</span>
  <div className={styles.copy}><strong>{who} {kind.toLowerCase()}</strong><small>{status}{duration!==null?" · Answered for "+duration:""}</small><time dateTime={new Date(item.createdAt).toISOString()}>{new Date(item.createdAt).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}</time></div>
  <button type="button" disabled={active||disabled} onClick={onCallback} className={styles.callback} aria-label={"Call back "+item.partnerName+" ("+kind.toLowerCase()+")"} title={active?"Call in progress":"Call back"}>{item.kind==="video"?<Video size={19} aria-hidden="true"/>:<Phone size={19} aria-hidden="true"/>}<span>Call back</span></button>
 </div>
}
