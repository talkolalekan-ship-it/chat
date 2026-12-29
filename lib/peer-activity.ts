export type ActivityKind="typing"|"recording";
export const activityKind=(typedAt:number,recording:boolean,now:number,visible:boolean):ActivityKind|null=>
 !visible?null:recording?"recording":now-typedAt<4000?"typing":null;
export function receivedActivity(updatedAt:number|undefined,kind:string|null|undefined,now:number){
 const activityExpiresInMs=updatedAt===undefined?0:Math.max(0,Math.min(6000,6000-(now-updatedAt)));
 const activity:ActivityKind|null=activityExpiresInMs>0?(kind==="recording"?"recording":"typing"):null;
 return {activity,activityExpiresInMs,typing:activity==="typing"};
}
