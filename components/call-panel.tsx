"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { History, Phone, Video } from "lucide-react";
import { getIncomingCalls, getCallSignals, getCallHistory, getCallIceServers, sendCallSignal, startCall, updateCallStatus } from "@/app/actions/chat";
type Incoming={id:number;callerId:string;callerName:string;kind:"audio"|"video";createdAt:Date};
type CallRecord={id:number;partnerName:string;kind:string;status:string;direction:string;createdAt:Date};
type Props={partnerId?:string;partnerName?:string;partnerOnline?:boolean};
export default function CallPanel({partnerId,partnerName,partnerOnline=false}:Props){
 const [incoming,setIncoming]=useState<Incoming|null>(null);
 const [callId,setCallId]=useState<number|null>(null);
 const [kind,setKind]=useState<"audio"|"video">("audio");
 const [state,setState]=useState<"idle"|"ringing"|"connecting"|"active"|"ended">("idle");
 const [connectedAt,setConnectedAt]=useState<number|null>(null);const [elapsed,setElapsed]=useState(0);
 const [muted,setMuted]=useState(false);const [cameraOff,setCameraOff]=useState(false);
 const [remoteStream,setRemoteStream]=useState<MediaStream|null>(null);
 const [localStream,setLocalStream]=useState<MediaStream|null>(null);
 const [error,setError]=useState("");const [showHistory,setShowHistory]=useState(false);const [history,setHistory]=useState<CallRecord[]>([]);
 const pcRef=useRef<RTCPeerConnection|null>(null);const localRef=useRef<MediaStream|null>(null);const pollingRef=useRef(false);
 const remoteRef=useRef<MediaStream|null>(null);const lastSignal=useRef(0);const pendingIce=useRef<RTCIceCandidateInit[]>([]);
 const ringtoneAudio=useRef<HTMLAudioElement|null>(null);
 const ringtoneTimer=useRef<ReturnType<typeof setInterval>|null>(null);
 const stopRingtone=useCallback(()=>{if(ringtoneTimer.current)clearInterval(ringtoneTimer.current);ringtoneTimer.current=null;if(ringtoneAudio.current){ringtoneAudio.current.pause();ringtoneAudio.current=null}},[]);
 const playRingtone=useCallback(()=>{stopRingtone();const selected=localStorage.getItem("chat-ringtone")||"classic";const custom=localStorage.getItem("chat-custom-ringtone");if(selected==="custom"&&custom){const audio=new Audio(custom);audio.loop=true;ringtoneAudio.current=audio;void audio.play().catch(()=>{});return}try{const ctx=new AudioContext();const pattern=selected==="soft"?[523,659]:selected==="digital"?[880,660,880]:[660,880,660];const play=()=>pattern.forEach((freq,i)=>{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.frequency.value=freq;osc.connect(gain);gain.connect(ctx.destination);gain.gain.setValueAtTime(.0001,ctx.currentTime+i*.24);gain.gain.exponentialRampToValueAtTime(.1,ctx.currentTime+i*.24+.03);gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+i*.24+.19);osc.start(ctx.currentTime+i*.24);osc.stop(ctx.currentTime+i*.24+.2)});play();ringtoneTimer.current=setInterval(play,2200)}catch{}},[stopRingtone]);
 const remoteVideo=useRef<HTMLVideoElement|null>(null);const localVideo=useRef<HTMLVideoElement|null>(null);const remoteAudio=useRef<HTMLAudioElement|null>(null);
 useEffect(()=>{if(incoming&&state==="idle")playRingtone();else stopRingtone();return()=>stopRingtone()},[incoming,state,playRingtone,stopRingtone]);
 useEffect(()=>{if(state==="active"){setConnectedAt(value=>value??Date.now())}else if(state==="idle"){setConnectedAt(null);setElapsed(0)}},[state]);
 useEffect(()=>{if(connectedAt===null)return;const tick=()=>setElapsed(Math.floor((Date.now()-connectedAt)/1000));tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer)},[connectedAt]);
 const formatElapsed=(seconds:number)=>`${String(Math.floor(seconds/60)).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;
 const refreshIncoming=useCallback(async()=>{try{const list=await getIncomingCalls() as Incoming[];if(list.length&&!callId)setIncoming(list[0])}catch{}},[callId]);
 const cleanup=useCallback(()=>{pcRef.current?.close();pcRef.current=null;localRef.current?.getTracks().forEach(t=>t.stop());localRef.current=null;remoteRef.current=null;setLocalStream(null);setRemoteStream(null);setCallId(null);setIncoming(null);setState("idle");setConnectedAt(null);setElapsed(0);lastSignal.current=0;pendingIce.current=[]},[]);
 useEffect(()=>{refreshIncoming();const stream=new EventSource("/api/events");const incomingHandler=()=>refreshIncoming();const callHandler=()=>{if(callId)void pollSignals(callId)};stream.addEventListener("incoming-call",incomingHandler);stream.addEventListener("call",callHandler);return()=>{stream.close()}},[refreshIncoming,callId]);
 useEffect(()=>{if(!callId)return;const timer=setInterval(()=>pollSignals(callId),1400);return()=>clearInterval(timer)},[callId]);
 useEffect(()=>{if(localVideo.current&&localStream)localVideo.current.srcObject=localStream;if(remoteVideo.current&&remoteStream)remoteVideo.current.srcObject=remoteStream;if(remoteAudio.current&&remoteStream)remoteAudio.current.srcObject=remoteStream},[localStream,remoteStream,kind]);
 async function createPeer(id:number,mediaKind:"audio"|"video"){
  const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:mediaKind==="video"});
  localRef.current=stream;setLocalStream(stream);
  const pc=new RTCPeerConnection({iceServers:await getCallIceServers()});
  pcRef.current=pc;
  stream.getTracks().forEach(track=>pc.addTrack(track,stream));
  pc.ontrack=event=>{const remote=event.streams[0];if(remote){remoteRef.current=remote;setRemoteStream(remote);setState("active")}};
  pc.onicecandidate=event=>{if(event.candidate)void sendCallSignal({callId:id,kind:"ice",payload:JSON.stringify(event.candidate.toJSON())})};
  pc.onconnectionstatechange=()=>{if(pc.connectionState==="connected")setState("active");if(pc.connectionState==="failed"||pc.connectionState==="disconnected")setError("Connection interrupted. Check your network or try again.")};
  return pc;
 }
 async function pollSignals(id:number){
  if(pollingRef.current||!pcRef.current)return;
  pollingRef.current=true;
  try{
   const list=await getCallSignals(id,lastSignal.current) as {id:number;kind:string;payload:string}[];
   for(const signal of list){
    const pc=pcRef.current;
    if(!pc)break;
    lastSignal.current=Math.max(lastSignal.current,signal.id);
    if(signal.kind==="status"){const data=JSON.parse(signal.payload);if(data.status==="rejected"||data.status==="ended"){setState("ended");cleanup()}continue}
    const data=JSON.parse(signal.payload);
    if(signal.kind==="offer"){
     if(pc.signalingState!=="stable")continue;
     await pc.setRemoteDescription(new RTCSessionDescription(data));
     const answer=await pc.createAnswer();
     await pc.setLocalDescription(answer);
     await sendCallSignal({callId:id,kind:"answer",payload:JSON.stringify(pc.localDescription)});
     for(const candidate of pendingIce.current)await pc.addIceCandidate(new RTCIceCandidate(candidate));
     pendingIce.current=[];
    }else if(signal.kind==="answer"){
     if(pc.signalingState!=="have-local-offer")continue;
     await pc.setRemoteDescription(new RTCSessionDescription(data));
     for(const candidate of pendingIce.current)await pc.addIceCandidate(new RTCIceCandidate(candidate));
     pendingIce.current=[];
    }else if(signal.kind==="ice"){
     if(pc.remoteDescription)await pc.addIceCandidate(new RTCIceCandidate(data));
     else pendingIce.current.push(data);
    }
   }
  }catch{setError("Could not process call signaling.")}
  finally{pollingRef.current=false}
 }
 async function openHistory(){setShowHistory(!showHistory);if(!showHistory){try{setHistory(await getCallHistory() as CallRecord[])}catch{setError("Could not load call history.")}}}
 async function call(kindChoice:"audio"|"video"){
  if(!partnerId)return;setError("");setKind(kindChoice);setState("connecting");
  try{const created=await startCall(partnerId,kindChoice);if(!created.ok||!created.callId)throw new Error(created.error||"Could not start call.");setCallId(created.callId);lastSignal.current=0;const pc=await createPeer(created.callId,kindChoice);const offer=await pc.createOffer();await pc.setLocalDescription(offer);await sendCallSignal({callId:created.callId,kind:"offer",payload:JSON.stringify(pc.localDescription)});setState("ringing")}
  catch(err){setError(err instanceof Error?err.message:"Could not start call.");cleanup()}
 }
 async function accept(){
  if(!incoming)return;setError("");setKind(incoming.kind);setCallId(incoming.id);lastSignal.current=0;setState("connecting");
  try{await updateCallStatus(incoming.id,"accepted");await createPeer(incoming.id,incoming.kind);setIncoming(null)}
  catch(err){setError(err instanceof Error?err.message:"Could not accept call.");await updateCallStatus(incoming.id,"rejected");cleanup()}
 }
 async function reject(){stopRingtone();if(!incoming)return;await updateCallStatus(incoming.id,"rejected");setIncoming(null)}
 async function end(){stopRingtone();if(callId)await updateCallStatus(callId,"ended");cleanup()}
 function toggleMute(){const next=!muted;localRef.current?.getAudioTracks().forEach(t=>t.enabled=!next);setMuted(next)}
 function toggleCamera(){const next=!cameraOff;localRef.current?.getVideoTracks().forEach(t=>t.enabled=!next);setCameraOff(next)}
 return <><div className="call-start-buttons" aria-label="Conversation call controls"><button className="call-history-button" onClick={openHistory} title="Call history" aria-label="Call history"><History size={18}/></button>{partnerId?<><button className="voice-call-button" onClick={()=>call("audio")} disabled={state!=="idle"} title={"Voice call "+(partnerName||"contact")} aria-label="Start voice call"><Phone size={19}/></button><button className="video-call-button" onClick={()=>call("video")} disabled={state!=="idle"} title={"Video call "+(partnerName||"contact")} aria-label="Start video call"><Video size={19}/></button></>:null}</div>
 {incoming?<div className="call-overlay"><div className="call-card"><div className="call-orb">☎</div><h2>Incoming {incoming.kind} call</h2><p>{incoming.callerName} is calling you.</p><div className="call-actions"><button onClick={reject} className="reject-call">Decline</button><button onClick={accept} className="accept-call">Answer</button></div></div></div>:null}
 {callId!==null?<div className="call-overlay"><div className="call-card call-active"><button className="call-close" onClick={end}>×</button><h2>{kind==="video"?"Video call":"Voice call"}</h2><p>{state==="ringing"?(partnerOnline?"Ringing…":"Calling…"):state==="connecting"?"Connecting…":state==="active"?"Connected · "+formatElapsed(elapsed):state}</p>{kind==="video"?<div className="video-stage">{remoteStream?<video ref={remoteVideo} autoPlay playsInline/>:<div className="video-placeholder">Waiting for the other person…</div>}{localStream?<video className="local-preview" ref={localVideo} autoPlay muted playsInline/>:null}</div>:<audio ref={remoteAudio} autoPlay/>}<div className="call-actions"><button onClick={toggleMute}>{muted?"Unmute":"Mute"}</button>{kind==="video"?<button onClick={toggleCamera}>{cameraOff?"Camera on":"Camera off"}</button>:null}<button className="reject-call" onClick={end}>End call</button></div>{error?<small className="error">{error}</small>:null}<small className="call-note">Calls use peer-to-peer WebRTC. Network restrictions may require a TURN relay for reliable connections.</small></div></div>:null}
 {showHistory?<div className="call-overlay"><div className="call-card history-card"><button className="call-close" onClick={()=>setShowHistory(false)}>×</button><h2>Recent calls</h2>{history.length?history.map(item=><div className="history-row" key={item.id}><span>{item.direction==="outgoing"?"↗":"↙"}</span><div><b>{item.partnerName}</b><small>{item.kind} · {item.status}</small></div><time>{new Date(item.createdAt).toLocaleString()}</time></div>):<p>No calls yet.</p>}</div></div>:null}{error&&callId===null&&!incoming?<div className="call-error" role="alert">{error}<button onClick={()=>setError("")}>×</button></div>:null}</>;
}
