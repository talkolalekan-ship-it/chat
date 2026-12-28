export type ConversationMemory<D,G>={direct:D[];group:G[];historyComplete:boolean};
export function rememberConversation<D,G>(cache:Map<string,ConversationMemory<D,G>>,key:string,value:ConversationMemory<D,G>){
 if(!key)return;
 cache.delete(key);cache.set(key,{direct:value.direct.slice(-160),group:value.group.slice(-160),historyComplete:value.historyComplete&&value.direct.length<=160&&value.group.length<=160});
 while(cache.size>12){const oldest=cache.keys().next().value;if(oldest===undefined)break;cache.delete(oldest)}
}
