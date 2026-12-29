export const MAX_BROADCAST_RECIPIENTS=10;
export function broadcastPlan(ids:unknown,body:unknown,allowedIds:ReadonlySet<string>,pendingCount:number){
 if(!Array.isArray(ids)||!ids.length||ids.length>MAX_BROADCAST_RECIPIENTS||typeof body!=="string"||!body.trim()||body.trim().length>4000)return null;
 const unique=[...new Set(ids)];
 if(unique.some(id=>typeof id!=="string"||!allowedIds.has(id))||pendingCount+unique.length>200)return null;
 return {ids:unique as string[],body:body.trim()};
}
