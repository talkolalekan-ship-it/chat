// Only the notification recipient's signed-in session can resolve a message.
export function notificationInput(value:unknown){
 if(!value||typeof value!=="object")return null;
 const {accountId,messageId,action}=value as Record<string,unknown>;
 if(typeof accountId!=="string"||!accountId||accountId.length>256||typeof messageId!=="number"||!Number.isInteger(messageId)||messageId<1||messageId>2147483647||!["reply","read","mute"].includes(String(action)))return null;
 return {accountId,messageId,action:action as "reply"|"read"|"mute"};
}
export function notificationMessageTag(tag:unknown){
 if(typeof tag!=="string")return null;
 const match=/^chat-(message|group)-(\d+)$/.exec(tag);
 if(!match)return null;
 const id=Number(match[2]);return Number.isSafeInteger(id)&&id>0&&id<=2147483647?{id,group:match[1]==="group"}:null;
}
