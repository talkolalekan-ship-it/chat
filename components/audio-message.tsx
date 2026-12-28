"use client";
import {useEffect,useRef,useState} from "react";
import {Play,Pause,Mic,RotateCcw} from "lucide-react";
import {audioClock} from "@/lib/message-interactions";
export default function AudioMessage({url}:{url:string}){
 const audio=useRef<HTMLAudioElement>(null);
 const [playing,setPlaying]=useState(false),[time,setTime]=useState(0),[duration,setDuration]=useState(0),[speed,setSpeed]=useState(1),[failed,setFailed]=useState(false),[loading,setLoading]=useState(false);
 useEffect(()=>()=>{audio.current?.pause()},[]);
 function update(){
  const node=audio.current;if(!node)return;
  setTime(Number.isFinite(node.currentTime)?node.currentTime:0);
  const d=Number.isFinite(node.duration)&&node.duration>0?node.duration:0;
  if(d)setDuration(d);
 }
 async function toggle(){const node=audio.current;if(!node)return;
  if(!node.paused){node.pause();return}
  try{setFailed(false);setLoading(true);if(node.error)node.load();await node.play()}catch{setFailed(true)}finally{setLoading(false)}
 }
 const rate=()=>{const next=speed===1?1.5:speed===1.5?2:1;setSpeed(next);if(audio.current)audio.current.playbackRate=next};
 return <div className="voice-message-player" aria-label="Voice message player">
  <audio ref={audio} src={url} preload="none" onTimeUpdate={update} onDurationChange={update} onLoadedMetadata={update} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onEnded={()=>{setPlaying(false);const n=audio.current;if(n&&Number.isFinite(n.currentTime)&&n.currentTime>0)setDuration(n.currentTime)}} onError={()=>{setFailed(true);setPlaying(false);setLoading(false)}}/>
  <button type="button" className="voice-play" onClick={()=>void toggle()} aria-label={failed?"Retry voice message":playing?"Pause voice message":"Play voice message"} disabled={loading}>{failed?<RotateCcw size={19}/>:playing?<Pause size={20} fill="currentColor"/>:<Play size={20} fill="currentColor"/>}</button>
  <div className="voice-track-wrap">
   <div className="voice-track-row"><input type="range" className="voice-track" aria-label="Voice message playback position" min={0} max={duration||1} step={0.1} value={duration?Math.min(time,duration):0} disabled={!duration} onChange={e=>{const t=Number(e.target.value);if(audio.current){audio.current.currentTime=t;setTime(t)}}}/><Mic size={14} aria-hidden="true"/></div>
   <div className="voice-playback-meta"><span>{loading?"Loading…":failed?"Audio unavailable":audioClock(time)+(duration?" / "+audioClock(duration):"")}</span><button type="button" className="voice-speed" onClick={rate} aria-label={"Playback speed "+speed+" times"}>{speed}×</button></div>
  </div>
 </div>
}
