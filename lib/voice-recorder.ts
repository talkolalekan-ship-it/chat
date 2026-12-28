export type VoicePhase="idle"|"requesting"|"recording"|"paused"|"preview"|"sending";
export type VoiceState={phase:VoicePhase;file:File|null;url:string|null;error:string;elapsed:number;levels:number[]};
export const initialVoiceState:VoiceState={phase:"idle",file:null,url:null,error:"",elapsed:0,levels:[]};
export function voiceExtension(mime:string){switch(mime.split(";")[0].toLowerCase()){case "audio/mp4":return "m4a";case "audio/ogg":return "ogg";case "audio/wav":return "wav";case "audio/aac":return "aac";case "audio/mpeg":return "mp3";default:return "webm"}}
const MAX_BYTES=25*1024*1024;
const candidates=["audio/webm;codecs=opus","audio/mp4","audio/ogg;codecs=opus","audio/webm"];
// One controller is owned by one mounted conversation. Generation checks prevent
// pending permission requests, recorder callbacks and uploads reviving discarded drafts.
export class VoiceRecorderController{
 state:VoiceState={...initialVoiceState};private generation=0;private recorder:MediaRecorder|null=null;private stream:MediaStream|null=null;private chunks:Blob[]=[];private bytes=0;private timer:ReturnType<typeof setInterval>|null=null;private duration=0;private started=0;private audioContext:AudioContext|null=null;private analyser:AnalyserNode|null=null;private stopWhenReady=false;private disposed=false;
 constructor(private publish:(state:VoiceState)=>void){}
 private update(patch:Partial<VoiceState>){if(this.disposed)return;this.state={...this.state,...patch};this.publish(this.state)}
 private release(){if(this.timer!==null){clearInterval(this.timer);this.timer=null}this.stream?.getTracks().forEach(track=>track.stop());this.stream=null;this.analyser=null;if(this.audioContext){void this.audioContext.close().catch(()=>{});this.audioContext=null}}
 private reset(error=""){++this.generation;const recorder=this.recorder;this.recorder=null;if(recorder&&recorder.state!=="inactive"){try{recorder.stop()}catch{}}this.release();if(this.state.url)URL.revokeObjectURL(this.state.url);this.chunks=[];this.bytes=0;this.duration=0;this.started=0;this.stopWhenReady=false;this.update({...initialVoiceState,error})}
 discard(){if(this.state.phase==="sending")return;this.reset()}
 dispose(){this.disposed=true;this.reset()}
 async start(){
  if(this.state.phase!=="idle"||this.disposed)return;
  if(typeof navigator==="undefined"||!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined"){this.update({error:"Voice recording is not supported by this browser."});return}
  const generation=++this.generation;this.stopWhenReady=false;this.update({phase:"requesting",error:""});
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:true});
   if(generation!==this.generation||this.disposed){stream.getTracks().forEach(track=>track.stop());return}
   this.stream=stream;
   const mime=candidates.find(value=>typeof MediaRecorder.isTypeSupported==="function"&&MediaRecorder.isTypeSupported(value));
   const recorder=new MediaRecorder(stream,mime?{mimeType:mime}:undefined);this.recorder=recorder;
   this.chunks=[];this.bytes=0;this.duration=0;this.started=Date.now();
   recorder.ondataavailable=event=>{if(generation!==this.generation||!event.data.size)return;this.chunks.push(event.data);this.bytes+=event.data.size;if(this.bytes>MAX_BYTES)this.reset("Recording is too large. Please record a shorter note.")};
   recorder.onerror=()=>{if(generation===this.generation)this.reset("Recording was interrupted. Try again.")};
   recorder.onstop=()=>{
    if(generation!==this.generation)return;this.release();this.recorder=null;
    const type=recorder.mimeType||this.chunks.find(chunk=>chunk.type)?.type;
    if(!type||!this.bytes){this.reset("No audio was recorded. Try again.");return}
    if(!["audio/webm","audio/mp4","audio/ogg","audio/mpeg"].includes(type.split(";")[0].toLowerCase())){this.reset("This browser recorded an unsupported audio format. Try another supported browser.");return}
    const file=new File(this.chunks,"voice-note."+voiceExtension(type),{type});this.chunks=[];this.bytes=0;
    if(file.size>MAX_BYTES){this.reset("Recording exceeds the 25 MB limit.");return}
    this.update({phase:"preview",file,url:URL.createObjectURL(file),error:"",elapsed:this.duration});
   };
   try{const context=new AudioContext();this.audioContext=context;const analyser=context.createAnalyser();analyser.fftSize=128;context.createMediaStreamSource(stream).connect(analyser);this.analyser=analyser;void context.resume().catch(()=>{})}catch{}
   for(const track of stream.getTracks())track.onended=()=>{if(generation===this.generation&&this.state.phase!=="preview")this.reset("Microphone disconnected. Record again.")};
   recorder.start(250);this.update({phase:"recording",elapsed:0,levels:[]});
   this.timer=setInterval(()=>{
    if(generation!==this.generation||this.state.phase!=="recording")return;
    const elapsed=this.duration+Date.now()-this.started;
    const analyser=this.analyser;let levels=this.state.levels;
    if(analyser){const samples=new Uint8Array(analyser.fftSize);analyser.getByteTimeDomainData(samples);let max=0;for(const sample of samples)max=Math.max(max,Math.abs(sample-128)/128);levels=[...levels.slice(-23),max]}
    this.update({elapsed,levels});if(elapsed>=15*60*1000)this.stop();
   },150);
   if(this.stopWhenReady)this.stop();
  }catch{if(generation===this.generation)this.reset("Microphone access was denied or recording failed. Check your browser permissions.")}
 }
 stop(){
  if(this.state.phase==="requesting"){this.stopWhenReady=true;return}
  const recorder=this.recorder;if(!recorder||recorder.state==="inactive")return;
  if(this.state.phase==="recording")this.duration+=Date.now()-this.started;
  // The stop event produces a local preview only, never a network request.
  this.update({phase:"requesting",elapsed:this.duration});
  try{recorder.stop()}catch{this.reset("Could not stop recording. Try again.")}
 }
 togglePause(){
  const recorder=this.recorder;if(!recorder)return;
  try{if(this.state.phase==="recording"){recorder.pause();this.duration+=Date.now()-this.started;this.update({phase:"paused",elapsed:this.duration})}else if(this.state.phase==="paused"){recorder.resume();this.started=Date.now();this.update({phase:"recording"})}}catch{this.reset("Recording was interrupted. Try again.")}
 }
 async send(send:(file:File)=>Promise<void>){
  if(this.state.phase!=="preview"||!this.state.file)return;const generation=this.generation;const file=this.state.file;this.update({phase:"sending",error:""});
  try{await send(file);if(generation===this.generation)this.reset()}
  catch(error){if(generation===this.generation)this.update({phase:"preview",error:error instanceof Error?error.message:"Could not send voice note. Try again."})}
 }
}
