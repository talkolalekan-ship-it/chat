"use client";
import {useEffect,useRef,useState} from "react";
import {Mic,Pause,Play,Square,Trash2,Send,Lock} from "lucide-react";
import {VoiceRecorderController,initialVoiceState} from "@/lib/voice-recorder";
import styles from "./voice-note-composer.module.css";
type Props={scopeKey:string;disabled?:boolean;onSend:(file:File,scopeKey:string)=>Promise<void>;onRecordingChange?:(scopeKey:string,recording:boolean)=>void};
const time=(ms:number)=>{const seconds=Math.floor(ms/1000);return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0")};
export default function VoiceNoteComposer({scopeKey,disabled,onSend,onRecordingChange}:Props){
 const [state,setState]=useState(initialVoiceState);
 const [locked,setLocked]=useState(false);const [speed,setSpeed]=useState(1);
 const controller=useRef<VoiceRecorderController|null>(null);
 const pointer=useRef<{id:number;x:number;y:number;at:number;locked:boolean}|null>(null);
 const audio=useRef<HTMLAudioElement|null>(null);
 useEffect(()=>{const c=new VoiceRecorderController(setState);controller.current=c;setState(initialVoiceState);setLocked(false);return()=>{pointer.current=null;controller.current=null;c.dispose()}},[scopeKey]);
 useEffect(()=>{if(audio.current)audio.current.playbackRate=speed},[speed,state.url]);
 useEffect(()=>{if(state.phase==="idle"||state.phase==="preview")setLocked(false)},[state.phase]);
 useEffect(()=>{onRecordingChange?.(scopeKey,state.phase==="recording");return()=>onRecordingChange?.(scopeKey,false)},[scopeKey,state.phase,onRecordingChange]);
 const discard=()=>{pointer.current=null;controller.current?.discard();setLocked(false)};
 const recording=state.phase==="recording"||state.phase==="paused"||state.phase==="requesting";
 return <div className={styles.root}>
 {state.phase==="idle"||recording?<button type="button" className="voice-button" disabled={state.phase==="idle"&&disabled} aria-label={recording?"Recording voice message":"Record voice message"} title="Tap to record or hold, swipe left to cancel, up to lock"
 onPointerDown={e=>{if(e.button!==0||disabled||state.phase!=="idle"||!controller.current)return;pointer.current={id:e.pointerId,x:e.clientX,y:e.clientY,at:Date.now(),locked:false};e.currentTarget.setPointerCapture(e.pointerId);void controller.current.start()}}
 onPointerMove={e=>{const p=pointer.current;if(!p||p.id!==e.pointerId)return;if(e.clientX-p.x<-70){discard();return}if(e.clientY-p.y<-60){p.locked=true;setLocked(true)}}}
 onPointerUp={e=>{const p=pointer.current;if(!p||p.id!==e.pointerId)return;pointer.current=null;if(p.locked||Date.now()-p.at<250)setLocked(true);else controller.current?.stop()}}
 onPointerCancel={discard}
 onClick={e=>{if(e.detail===0){if(recording)controller.current?.stop();else{setLocked(true);void controller.current?.start()}}}}><Mic size={20}/></button>:null}
 {recording?<div className={styles.panel} role="group" aria-label="Voice recording"><span className={styles.time}>{time(state.elapsed)}</span><span className={styles.wave} aria-hidden="true">{state.levels.map((level,i)=><i key={i} style={{height:Math.max(3,Math.round(level*28))}}/>)}</span>{locked?<Lock size={14} aria-label="Hands-free recording"/>:null}<button type="button" aria-label="Discard voice recording" onClick={discard}><Trash2 size={18}/></button>{state.phase==="recording"||state.phase==="paused"?<><button type="button" aria-label={state.phase==="paused"?"Resume recording":"Pause recording"} onClick={()=>controller.current?.togglePause()}>{state.phase==="paused"?<Play size={18}/>:<Pause size={18}/>}</button><button type="button" className={styles.labeled} aria-label="Stop voice note and preview" onClick={()=>controller.current?.stop()}><Square size={16}/>Stop</button></>:<span role="status">Please wait…</span>}</div>:null}
 {state.phase==="preview"||state.phase==="sending"?<div className={styles.panel} role="group" aria-label="Preview voice note"><span className={styles.time}>{time(state.elapsed)}</span><span className={styles.wave} aria-hidden="true">{state.levels.map((level,i)=><i key={i} style={{height:Math.max(3,Math.round(level*28))}}/>)}</span><audio controls preload="metadata" src={state.url??undefined} ref={audio}/><button type="button" aria-label="Change playback speed" onClick={()=>setSpeed(v=>v===1?1.5:v===1.5?2:1)}>{speed}×</button><button type="button" aria-label="Discard recording" disabled={state.phase==="sending"} onClick={discard}><Trash2 size={18}/></button><button type="button" className={styles.send} aria-label="Send recorded voice message" disabled={disabled||state.phase==="sending"} onClick={()=>void controller.current?.send(file=>onSend(file,scopeKey))}>{state.phase==="sending"?"Sending…":<><Send size={16}/>Send</>}</button></div>:null}
 {state.error?<span className={styles.error} role="alert">{state.error}</span>:null}
 </div>;
}
