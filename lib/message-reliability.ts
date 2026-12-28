export function validMessageIds(ids:unknown):ids is number[]{
 return Array.isArray(ids)&&ids.length>0&&ids.length<=120&&ids.every(id=>Number.isInteger(id)&&id>0&&id<=2147483647);
}
type MessageShape={body:string;deleted?:boolean;edited?:boolean;attachmentUrl?:string|null;attachmentType?:string|null;attachmentName?:string|null;replyToId?:number|null;reactions?:unknown[]};
export function deletedPlaceholder<T extends MessageShape>(value:T):T{
 return value.deleted?{...value,body:"This message was deleted",edited:false,attachmentUrl:null,attachmentType:null,attachmentName:null,replyToId:null,reactions:[]}:value;
}
export function reconcileMessage<T extends {deleted?:boolean;revision?:string|null;read?:boolean}>(prior:T|undefined,next:T):T{
 if(!prior)return next;
 if(prior.deleted&&!next.deleted)return prior;
 if(prior.revision&&(!next.revision||prior.revision>next.revision)&&!next.deleted)return prior;
 return prior.read&&!next.read?{...next,read:true}:next;
}
export function currentSearch(start:{thread:number;request:number},thread:number,request:number,open:boolean){
 return open&&start.thread===thread&&start.request===request;
}
