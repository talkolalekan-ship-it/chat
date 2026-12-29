// History uses server call records; accepted means answered, not proof of a media connection.
export function historyLabel(call) {
 const kind=call.kind==="video"?"Video call":"Voice call";
 const who=call.direction==="outgoing"?"Outgoing":"Incoming";
 const status=call.status==="ringing"?"Calling":call.status==="accepted"?"Answered":call.status==="rejected"?"Declined":call.status==="missed"?"Missed":call.status==="ended"?(call.answeredAt?"Ended":"Not answered"):"Unknown";
 return {kind,who,status};
}
export function answeredDuration(call){
 if(!call.answeredAt||!call.endedAt)return null;
 const start=new Date(call.answeredAt).getTime(),end=new Date(call.endedAt).getTime();
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<start)return null;
 const seconds=Math.floor((end-start)/1000);
 return [Math.floor(seconds/60),seconds%60].map(n=>String(n).padStart(2,"0")).join(":");
}
export function mergeCallTimeline(messages,calls){
 return [...messages.map(value=>({type:"message",value})),...calls.map(value=>({type:"call",value}))].sort((a,b)=>new Date(a.value.createdAt).getTime()-new Date(b.value.createdAt).getTime()||a.type.localeCompare(b.type)||a.value.id-b.value.id);
}
