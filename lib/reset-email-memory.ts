// A convenience only: recovery must also work without Web Storage.
// Never put this address or the reset code in a URL, localStorage, or logs.
const key="chat-reset-email";
type ResetStorage=Pick<Storage,"getItem"|"setItem"|"removeItem">;
type GetStorage=()=>ResetStorage;
const session=()=>window.sessionStorage;
export const normalizeResetEmail=(email:string)=>email.trim().toLowerCase();
export function recallResetEmail(getStorage:GetStorage=session){
 try{return normalizeResetEmail(getStorage().getItem(key)||"")}catch{return ""}
}
export function rememberResetEmail(email:string,getStorage:GetStorage=session){
 try{getStorage().setItem(key,normalizeResetEmail(email))}catch{/* Enter the account email directly on the code page. */}
}
export function clearResetEmail(getStorage:GetStorage=session){
 try{getStorage().removeItem(key)}catch{/* Successful password updates must not look like failures. */}
}
