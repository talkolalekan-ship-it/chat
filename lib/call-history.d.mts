export type CallHistoryItem={id:number;partnerId:string;partnerName:string;kind:string;status:string;direction:string;createdAt:Date|string;answeredAt:Date|string|null;endedAt:Date|string|null};
export function historyLabel(call:CallHistoryItem):{kind:string;who:string;status:string};
export function answeredDuration(call:CallHistoryItem):string|null;
export function mergeCallTimeline<T extends {id:number;createdAt:string|Date}>(messages:T[],calls:CallHistoryItem[]):Array<{type:"message";value:T}|{type:"call";value:CallHistoryItem}>;
