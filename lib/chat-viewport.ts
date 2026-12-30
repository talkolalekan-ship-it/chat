export function chatViewportSize(viewport:{height:number;offsetTop:number;scale:number}|null){
 // A pinch zoom is intentional accessibility behavior. Never resize/pan the app
 // to fight the zoomed viewport. Only follow the unzoomed keyboard viewport.
 if(!viewport||!Number.isFinite(viewport.height)||viewport.height<=0||!Number.isFinite(viewport.offsetTop)||Math.abs(viewport.scale-1)>.02)return null;
 return {height:Math.round(viewport.height),top:Math.max(0,Math.round(viewport.offsetTop))};
}
