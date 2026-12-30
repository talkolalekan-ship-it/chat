export const businessLabels={new:"New enquiry","follow-up":"Follow up",waiting:"Waiting for customer",resolved:"Resolved"} as const;
export type BusinessLabel=keyof typeof businessLabels;
export type BusinessProfile={enabled:boolean;name:string;category:string;description:string;hours:string};
export type QuickReply={title:string;text:string};
export type BusinessSettings=BusinessProfile&{replies:QuickReply[]};
export const defaultBusiness:BusinessSettings={enabled:false,name:"",category:"",description:"",hours:"",replies:[]};
function short(value:unknown,max:number):string|null{return typeof value==="string"&&value.trim().length<=max?value.trim():null}
export function validateBusinessProfile(input:unknown):BusinessProfile|null{
 if(!input||typeof input!=="object")return null;
 const x=input as Record<string,unknown>;
 const name=short(x.name,80),category=short(x.category,60),description=short(x.description,500),hours=short(x.hours,120);
 if(typeof x.enabled!=="boolean"||name===null||category===null||description===null||hours===null||x.enabled&&!name)return null;
 return {enabled:x.enabled,name,category,description,hours};
}
export function validateReplies(input:unknown):QuickReply[]|null{
 if(!Array.isArray(input)||input.length>20)return null;
 const replies:QuickReply[]=[];const names=new Set<string>();
 for(const row of input){
  if(!row||typeof row!=="object")return null;
  const title=short(row.title,60),text=short(row.text,1500);
  if(!title||!text||names.has(title.toLowerCase()))return null;
  names.add(title.toLowerCase());replies.push({title,text});
 }
 return replies;
}
export function validBusinessLabel(input:unknown):input is BusinessLabel{return typeof input==="string"&&Object.prototype.hasOwnProperty.call(businessLabels,input)}
// Symmetric blocking checks; only existing contacts or direct-chat peers can be labelled.
// Shared business profiles are additionally restricted to people the owner has contacted/saved.
const unblocked=`NOT EXISTS(SELECT 1 FROM blocked_users b WHERE (b."blockerId"=$1 AND b."blockedId"=$2) OR (b."blockerId"=$2 AND b."blockedId"=$1))`;
const direct=`EXISTS(SELECT 1 FROM messages m WHERE m."groupId" IS NULL AND ((m."senderId"=$1 AND m."recipientId"=$2) OR (m."senderId"=$2 AND m."recipientId"=$1)))`;
const ownedContact=`EXISTS(SELECT 1 FROM contacts c WHERE c."userId"=$1 AND c."contactUserId"=$2)`;
const eligible=`$1<>$2 AND ${unblocked} AND (${direct} OR ${ownedContact})`;
export const labelQuery=`SELECT label FROM chat_business_labels WHERE "userId"=$1 AND "partnerId"=$2 AND ${eligible}`;
export const saveLabelQuery=`INSERT INTO chat_business_labels ("userId","partnerId",label) SELECT $1,$2,$3 WHERE ${eligible} ON CONFLICT ("userId","partnerId") DO UPDATE SET label=EXCLUDED.label RETURNING label`;
export const clearLabelQuery=`DELETE FROM chat_business_labels WHERE "userId"=$1 AND "partnerId"=$2`;
export const sharedBusinessQuery=`SELECT name,category,description,hours FROM chat_business_settings WHERE "userId"=$2 AND enabled=true AND $1<>$2 AND ${unblocked} AND (EXISTS(SELECT 1 FROM messages m WHERE m."groupId" IS NULL AND m."senderId"=$2 AND m."recipientId"=$1) OR EXISTS(SELECT 1 FROM contacts c WHERE c."userId"=$2 AND c."contactUserId"=$1))`;
export const listLabelsQuery=`SELECT l."partnerId" AS id,u.name,l.label FROM chat_business_labels l JOIN "user" u ON u.id=l."partnerId" WHERE l."userId"=$1 AND NOT EXISTS(SELECT 1 FROM blocked_users b WHERE (b."blockerId"=$1 AND b."blockedId"=u.id) OR (b."blockerId"=u.id AND b."blockedId"=$1)) ORDER BY u.name,u.id LIMIT 200`;
