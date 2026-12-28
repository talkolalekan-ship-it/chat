/** @typedef {"preparing"|"calling"|"ringing"|"connecting"|"active"|"reconnecting"} CallPhase */
/** @param {CallPhase} current @param {CallPhase} next */
export function canTransition(current,next) {
  if (current==="active"||current==="reconnecting") return next==="active"||next==="reconnecting";
  return !(current==="connecting"&&next==="ringing");
}
/** @param {RTCPeerConnectionState} state @param {boolean} established */
export function connectionAction(state,established) {
  if(state==="connected")return "connected";
  if(state==="failed"||state==="closed")return "failed";
  if(state==="disconnected"||(state==="connecting"&&established))return "recover";
  return "wait";
}
/** @param {number|null} establishedAt @param {number} now */
export function connectedTime(establishedAt,now) { return establishedAt??now; }
