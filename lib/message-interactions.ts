export function shouldCancelHold(start:{x:number;y:number},current:{x:number;y:number}){return Math.hypot(current.x-start.x,current.y-start.y)>10}
export function audioClock(value:number){const s=Math.max(0,Math.floor(Number.isFinite(value)?value:0));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")}
export function isVoiceFilename(body:string,name?:string|null){return /^voice[-_ ]note\.(webm|m4a|ogg|mp3|wav|aac)$/i.test(body.trim())&&(!name||body===name)}
