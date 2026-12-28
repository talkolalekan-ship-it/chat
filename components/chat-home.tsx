"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MessageCircle, CircleDot, Phone, Users, UsersRound, Plus, Search, Settings, UserRound, Video, Image as ImageIcon, X, Sun, Moon, Bell, PhoneCall, ArrowDownLeft, ArrowUpRight, PhoneMissed, ArrowLeft, Ellipsis, Mic, Paperclip, Send, LogOut, Smile } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { deletedPlaceholder, reconcileMessage, currentSearch } from "@/lib/message-reliability";
import VoiceNoteComposer from "@/components/voice-note-composer";
import { useDeviceNotifications, clearDeviceNotifications } from "@/lib/device-notifications";
import { chatView, cancelRefresh, runRefresh, type RefreshFlight } from "@/lib/chat-view-client";
import ChatAssistant from "@/components/chat-assistant";
import CallPanel, { type CallPanelHandle } from "@/components/call-panel";
import { addContact,addContactById,createGroup,sendMessage,sendGroupMessage,sendAttachment,getStatuses,editMessage,deleteMessage,toggleReaction,searchUsers,blockUser,reportUser,updateProfile,updateProfilePhoto,manageGroupMember,forwardMessage,heartbeat,setTypingStatus,searchMessages,getCallHistory } from "@/app/actions/chat";
import StatusComposer, { StatusMediaPlayer, type PublishedStatus, type StatusMode } from "@/components/status-composer";
const PICKER_EMOJI = ["😀","😂","❤️","👍","🔥","🙏","🎉","👋","😊","😍","👏","🤔","🙌","😅","😢","👀","💚","✨","💯","✅"];
type Person={id:string;name:string;image:string|null;lastBody:string|null;lastAt:Date|null;unreadCount?:number};
type SearchPerson={id:string;name:string;image:string|null};
type MessageSearchResult={id:number;body:string;createdAt:Date;senderId:string};
type Group={id:number;name:string;description:string|null;createdAt:Date};
type Message={id:number;body:string;replyToId?:number|null;fromMe:boolean;createdAt:string;read:boolean;edited?:boolean;deleted?:boolean;revision?:string|null;attachmentUrl?:string|null;attachmentType?:string|null;attachmentName?:string|null;reactions?:{emoji:string;userId:string}[]};
type GroupMessage={id:number;body:string;replyToId?:number|null;fromMe:boolean;senderName:string;createdAt:string;attachmentUrl?:string|null;attachmentType?:string|null;attachmentName?:string|null;edited?:boolean;deleted?:boolean;revision?:string|null;reactions?:{emoji:string;userId:string}[]};
type Status={id:number;userId:string;name:string;text:string|null;mediaUrl?:string|null;mediaType?:string|null;own:boolean;createdAt:string;expiresAt:string};
type CallHistoryItem={id:number;partnerId:string;partnerName:string;kind:string;status:string;direction:string;createdAt:Date};
export default function ChatHome({me}:{me:{id:string;name:string;email:string}}){
 const [dashboard,setDashboard]=useState<"chats"|"updates"|"calls"|"contacts"|"communities">("chats");const [notificationDashboard,setNotificationDashboard]=useState(false);const [showQuickAdd,setShowQuickAdd]=useState(false);const [chatFilter,setChatFilter]=useState<"all"|"unread"|"groups">("all");const [callHistory,setCallHistory]=useState<CallHistoryItem[]>([]);
 const [loadingInbox,setLoadingInbox]=useState(true);const [inboxError,setInboxError]=useState(false);
 const inboxFlight=useRef<RefreshFlight|null>(null);const threadFlight=useRef<RefreshFlight|null>(null);
 const [chats,setChats]=useState<Person[]>([]);const [presence,setPresence]=useState<{online:boolean;lastSeen:string|null}>({online:false,lastSeen:null});const [typing,setTyping]=useState(false);const [groups,setGroups]=useState<Group[]>([]);
 const [active,setActive]=useState<Person|null>(null);const [activeGroup,setActiveGroup]=useState<Group|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);const [groupMessages,setGroupMessages]=useState<GroupMessage[]>([]);
 const [statuses,setStatuses]=useState<Status[]>([]);
 const [statusComposer,setStatusComposer]=useState<StatusMode|null>(null);
 const [statusNotice,setStatusNotice]=useState("");
 const [statusFeedError,setStatusFeedError]=useState(false);
 const statusRequest=useRef(0);
 const [draft,setDraft]=useState("");const [replyTo,setReplyTo]=useState<{id:number;body:string}|null>(null);const [phone,setPhone]=useState("");const [notice,setNotice]=useState("");const [uploading,setUploading]=useState(false);const [viewingStatus,setViewingStatus]=useState<Status|null>(null);const [theme,setTheme]=useState<"light"|"dark">("light");const [searchTerm,setSearchTerm]=useState("");const [searchResults,setSearchResults]=useState<SearchPerson[]>([]);const [messageSearch,setMessageSearch]=useState("");const [messageResults,setMessageResults]=useState<MessageSearchResult[]>([]);
 const [callHeaderTarget,setCallHeaderTarget]=useState<HTMLDivElement|null>(null);
 const callActions=useRef<CallPanelHandle|null>(null);
 const [events,setEvents]=useState<EventSource|null>(null);
 const [showMessageSearch,setShowMessageSearch]=useState(false);
 const searchOpen=useRef(false);const searchSequence=useRef(0);const [searchBusy,setSearchBusy]=useState(false);const [searchPerformed,setSearchPerformed]=useState(false);
 const {enabled:pushEnabled,busy:pushBusy,toggle:enableNotifications}=useDeviceNotifications(me.id,setNotice);
 const [emojiOpen,setEmojiOpen]=useState(false);
 const composerInput=useRef<HTMLInputElement>(null);
 const [showSafety,setShowSafety]=useState(false);
 const [loadingHistory,setLoadingHistory]=useState(false);
 const [historyComplete,setHistoryComplete]=useState(false);
 const [loadingThread,setLoadingThread]=useState(false);
 const [threadError,setThreadError]=useState(false);
 const [pending,setPending]=useState<{key:string;body:string}|null>(null);
 const sending=useRef(false);
 const threadKey=active?"direct:"+active.id:activeGroup?"group:"+activeGroup.id:"";
 const selectedThread=useRef("");
 const threadSelection=useRef(0);
 const refreshDispatch=useRef<()=>Promise<boolean>>(async()=>false);
 const messageViewport=useRef<HTMLDivElement|null>(null);
 const viewportState=useRef<{mode:"bottom"|"preserve";height?:number;top?:number}|null>(null);
 const timeFmt=useMemo(()=>new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit"}),[]);
 const shortTime=(value:Date|string)=>timeFmt.format(new Date(value));
 const activeMessages=active?messages:groupMessages;
 const unreadTotal=chats.reduce((sum,chat)=>sum+(chat.unreadCount??0),0);
 const loadedMessages=useRef<(Message|GroupMessage)[]>([]);const receiptInFlight=useRef(new Set<number>());
 useLayoutEffect(()=>{loadedMessages.current=activeMessages},[activeMessages]);
 const refreshChats=useCallback(()=>runRefresh(inboxFlight,me.id,
  controller=>chatView<{chats:Person[];groups:Group[]}>(me.id,{view:"inbox"},controller),
  next=>{setChats(next.chats);setGroups(next.groups);setInboxError(false)},
  ()=>setInboxError(true),()=>setLoadingInbox(false)
 ),[me.id]);
 const partnerId=active?.id;
 const groupId=activeGroup?.id;
 const refreshMessages=useCallback(async()=>{
  if(!threadKey||selectedThread.current!==threadKey)return false;
  const onError=()=>setThreadError(true);
  const onSettled=()=>setLoadingThread(false);
  if(partnerId)return runRefresh(threadFlight,threadKey,
   controller=>chatView<Message[]>(me.id,{view:"direct",partnerId,visible:document.visibilityState==="visible"},controller),
   next=>{setMessages(previous=>mergeRecent(previous,next));setThreadError(false)},onError,onSettled);
  if(groupId!==undefined)return runRefresh(threadFlight,threadKey,
   controller=>chatView<GroupMessage[]>(me.id,{view:"group",groupId},controller),
   next=>{setGroupMessages(previous=>mergeRecent(previous,next));setThreadError(false)},onError,onSettled);
  return false;
 },[me.id,threadKey,partnerId,groupId]);
 function mergeRecent<T extends {id:number;deleted?:boolean;revision?:string|null;read?:boolean}>(previous:T[],fresh:T[]):T[]{
  if(fresh.length===0)return previous;
  const viewport=messageViewport.current;
  if(viewport&&viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight<120&&!viewportState.current)viewportState.current={mode:"bottom"};
  const old=new Map(previous.map(item=>[item.id,item]));const ids=new Set(fresh.map(item=>item.id));
  return [...previous.filter(item=>!ids.has(item.id)),...fresh.map(item=>reconcileMessage(old.get(item.id),item))].sort((a,b)=>a.id-b.id);
 }
 async function loadHistory(){
  const earliest=activeMessages[0]?.id;
  if(!earliest||loadingHistory||historyComplete)return;
  const key=threadKey;const selection=threadSelection.current;setLoadingHistory(true);
  try{
   const viewport=messageViewport.current;
   if(partnerId){
    const earlier=await chatView<Message[]>(me.id,{view:"direct",partnerId,beforeId:earliest});
    if(selectedThread.current!==key||threadSelection.current!==selection)return;
    if(earlier.length){
     if(viewport)viewportState.current={mode:"preserve",height:viewport.scrollHeight,top:viewport.scrollTop};
     setMessages(previous=>mergeRecent(previous,earlier));
    }
    if(earlier.length<80)setHistoryComplete(true);
   }else if(groupId!==undefined){
    const earlier=await chatView<GroupMessage[]>(me.id,{view:"group",groupId,beforeId:earliest});
    if(selectedThread.current!==key||threadSelection.current!==selection)return;
    if(earlier.length){
     if(viewport)viewportState.current={mode:"preserve",height:viewport.scrollHeight,top:viewport.scrollTop};
     setGroupMessages(previous=>mergeRecent(previous,earlier));
    }
    if(earlier.length<80)setHistoryComplete(true);
   }
  }catch{if(selectedThread.current===key&&threadSelection.current===selection)setNotice("Couldn’t load earlier messages. Try again.")}
  finally{if(selectedThread.current===key&&threadSelection.current===selection)setLoadingHistory(false)}
 }
 const refreshStatuses=useCallback(async()=>{const request=++statusRequest.current;try{const next=await getStatuses() as Status[];if(request===statusRequest.current){setStatuses(next);setStatusFeedError(false)}}catch{if(request===statusRequest.current)setStatusFeedError(true)}},[]);
 const refreshCallHistory=useCallback(async()=>{try{setCallHistory(await getCallHistory() as CallHistoryItem[])}catch{}},[]);
 const query=searchTerm.trim().toLowerCase();
 const visibleChats=chats.filter(person=>(chatFilter!=="unread"||!!person.unreadCount)&&(!query||person.name.toLowerCase().includes(query)));
 const visibleGroups=groups.filter(group=>!query||group.name.toLowerCase().includes(query));
 useEffect(()=>{void refreshChats();const saved=localStorage.getItem("chat-theme");if(saved==="dark"||saved==="light")setTheme(saved)},[refreshChats]);
 useEffect(()=>{if(dashboard==="calls")void refreshCallHistory();if(dashboard==="updates")void refreshStatuses()},[dashboard,refreshCallHistory,refreshStatuses]);

 useEffect(()=>{
  const update=()=>{if(document.visibilityState==="visible")void heartbeat().catch(()=>{})};
  update();const timer=setInterval(update,25000);
  document.addEventListener("visibilitychange",update);
  return()=>{clearInterval(timer);document.removeEventListener("visibilitychange",update)};
 },[]);
 useEffect(()=>{
  if(!partnerId)return;
  let cancelled=false;let busy=false;let controller:AbortController|undefined;
  const check=async()=>{
   if(cancelled||busy||document.visibilityState!=="visible")return;
   busy=true;controller=new AbortController();
   try{
    const value=await chatView<{online:boolean;lastSeen:string|null;typing:boolean}>(me.id,{view:"peer",partnerId},controller);
    if(!cancelled){setPresence({online:value.online,lastSeen:value.lastSeen});setTyping(value.typing)}
   }catch{}finally{busy=false}
  };
  void check();const timer=setInterval(check,2500);
  document.addEventListener("visibilitychange",check);
  return()=>{cancelled=true;controller?.abort();clearInterval(timer);document.removeEventListener("visibilitychange",check)};
 },[partnerId,me.id]);
 // Read receipts are acknowledgments of actually visible incoming messages,
 // not a side effect of loading the conversation or its entire unread history.
 useEffect(()=>{
  if(!partnerId||!threadKey)return;
  const selection=threadSelection.current;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const viewport=messageViewport.current;if(!viewport)return;
  const flush=async()=>{
   if(document.visibilityState!=="visible"||selectedThread.current!==threadKey||threadSelection.current!==selection||(notificationDashboard&&window.matchMedia("(max-width:720px)").matches))return;
   const rect=viewport.getBoundingClientRect();
   const ids=messages.filter(m=>!m.fromMe&&!m.read&&!receiptInFlight.current.has(m.id)).filter(m=>{
    const node=viewport.querySelector<HTMLElement>('[data-message-id="'+m.id+'"]');if(!node)return false;
    const r=node.getBoundingClientRect();return Math.min(rect.bottom,r.bottom)-Math.max(rect.top,r.top)>=Math.min(20,r.height)&&r.height>0;
   }).slice(0,120).map(m=>m.id);
   if(!ids.length)return;
   ids.forEach(id=>receiptInFlight.current.add(id));
   const set=new Set(ids);
   try{
    await chatView<{ok:boolean}>(me.id,{view:"ack",partnerId,ids});
    if(selectedThread.current===threadKey&&threadSelection.current===selection){
     setMessages(previous=>previous.map(m=>set.has(m.id)?{...m,read:true}:m));void refreshChats();
    }
   }catch{}finally{if(threadSelection.current===selection)ids.forEach(id=>receiptInFlight.current.delete(id))}
  };
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>void flush(),250)};
  schedule();viewport.addEventListener("scroll",schedule,{passive:true});document.addEventListener("visibilitychange",schedule);
  return()=>{clearTimeout(timer);viewport.removeEventListener("scroll",schedule);document.removeEventListener("visibilitychange",schedule)};
 },[me.id,partnerId,threadKey,messages,refreshChats,notificationDashboard]);
 // Reconcile edited/deleted rows from older pages in bounded batches, without
 // repeatedly loading entire conversations or invalidating the fast latest page.
 useEffect(()=>{
  if(!threadKey)return;
  const selection=threadSelection.current;let cursor=0,busy=false,controller:AbortController|undefined;
  const check=async()=>{
   if(busy||document.visibilityState!=="visible"||selectedThread.current!==threadKey||threadSelection.current!==selection)return;
   const older=loadedMessages.current.slice(0,-80);if(!older.length)return;
   if(cursor>=older.length)cursor=0;
   const ids=older.slice(cursor,cursor+120).map(m=>m.id);cursor+=ids.length;
   busy=true;controller=new AbortController();
   try{
    if(partnerId){const next=await chatView<Message[]>(me.id,{view:"direct",partnerId,ids},controller);if(threadSelection.current===selection&&selectedThread.current===threadKey)setMessages(previous=>mergeRecent(previous,next))}
    else if(groupId!==undefined){const next=await chatView<GroupMessage[]>(me.id,{view:"group",groupId,ids},controller);if(threadSelection.current===selection&&selectedThread.current===threadKey)setGroupMessages(previous=>mergeRecent(previous,next))}
   }catch{}finally{busy=false}
  };
  const timer=setInterval(()=>void check(),15000);document.addEventListener("visibilitychange",check);window.addEventListener("online",check);
  return()=>{controller?.abort();clearInterval(timer);document.removeEventListener("visibilitychange",check);window.removeEventListener("online",check)};
 },[me.id,threadKey,partnerId,groupId]);
 const isDrafting=!!draft.trim();
 useEffect(()=>{
  if(!partnerId||!isDrafting)return;
  const update=()=>void setTypingStatus(partnerId,true).catch(()=>{});
  const delay=setTimeout(update,350);
  const timer=setInterval(update,3500);
  return()=>{clearTimeout(delay);clearInterval(timer);void setTypingStatus(partnerId,false).catch(()=>{})};
 },[partnerId,isDrafting]);
 useEffect(()=>{refreshDispatch.current=refreshMessages;void refreshMessages()},[refreshMessages]);
 useEffect(()=>()=>{cancelRefresh(threadFlight);cancelRefresh(inboxFlight);selectedThread.current="";threadSelection.current++},[]);
 useLayoutEffect(()=>{
  const viewport=messageViewport.current;
  const intent=viewportState.current;
  if(!viewport||!intent)return;
  if(intent.mode==="preserve")viewport.scrollTop=(intent.top??0)+viewport.scrollHeight-(intent.height??0);
  else viewport.scrollTop=viewport.scrollHeight;
  viewportState.current=null;
 },[messages,groupMessages,pending,threadKey]);
 useEffect(()=>{
  const source=new EventSource("/api/events");
  setEvents(source);
  const refresh=()=>{void refreshDispatch.current();void refreshChats()};
  let debounce:ReturnType<typeof setTimeout>|undefined;
  const onMessage=()=>{clearTimeout(debounce);debounce=setTimeout(refresh,110)};
  const onVisibility=()=>{if(document.visibilityState==="visible")refresh()};
  const onOnline=()=>{if(document.visibilityState==="visible")refresh()};
  source.addEventListener("message",onMessage);
  source.addEventListener("ready",refresh);
  document.addEventListener("visibilitychange",onVisibility);
  window.addEventListener("online",onOnline);
  const fallback=setInterval(()=>{if(document.visibilityState==="visible")refresh()},15000);
  return()=>{clearInterval(fallback);clearTimeout(debounce);source.close();document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("online",onOnline)};
 },[refreshChats]);
 async function send(e:FormEvent){
  e.preventDefault();
  const text=draft.trim();
  if(!threadKey||!text||sending.current)return;
  const key=threadKey;const reply=replyTo;
  sending.current=true;setDraft("");setReplyTo(null);
  viewportState.current={mode:"bottom"};setPending({key,body:text});
  let saved=false;
  try{
   const result=partnerId?await sendMessage(partnerId,text,reply?.id,me.id):await sendGroupMessage(groupId!,text,reply?.id,me.id);
   if(!result.ok)throw new Error(result.error||"Couldn’t send your message.");
   saved=true;
   // The server has committed this row. Display it immediately rather than
   // waiting for another round trip to load the conversation again.
   if(result.saved&&selectedThread.current===key){
    const sent={id:result.saved.id,body:text,createdAt:result.saved.createdAt,fromMe:true,replyToId:reply?.id??null};
    viewportState.current={mode:"bottom"};
    if(partnerId)setMessages(previous=>previous.some(m=>m.id===sent.id)?previous:mergeRecent(previous,[{...sent,read:false}]));
    else setGroupMessages(previous=>previous.some(m=>m.id===sent.id)?previous:mergeRecent(previous,[{...sent,senderName:me.name}]));
   }
   void refreshChats();
  }catch(error){
   if(selectedThread.current===key){
    setDraft(current=>current||text);setReplyTo(current=>current||reply);
   }
   setNotice(error instanceof Error?error.message:"Couldn’t send your message. Try again.");
  }finally{
   setPending(null);sending.current=false;
   if(saved&&selectedThread.current===key)void refreshDispatch.current();
  }
 }
 async function uploadToCloud(file:File,mimeType=file.type){if(file.size>25*1024*1024)throw new Error("Files must be 25 MB or smaller.");const signed=await fetch("/api/uploads/signature",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mimeType})});const config=await signed.json();if(!signed.ok)throw new Error(config.error||"Media storage is unavailable.");const data=new FormData();data.append("file",file);data.append("api_key",config.apiKey);data.append("timestamp",String(config.timestamp));data.append("folder",config.folder);data.append("signature",config.signature);const uploaded=await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/${config.resourceType}/upload`,{method:"POST",body:data});const result=await uploaded.json();if(!uploaded.ok)throw new Error(result.error?.message||"Upload failed.");if(typeof result.secure_url!=="string")throw new Error("Media storage didn’t return an upload URL. Try again.");return result.secure_url}
 async function sendRecordedVoice(file:File,scopeKey:string){
  const selection=threadSelection.current;
  if(scopeKey!==threadKey||selectedThread.current!==scopeKey)throw Error("Conversation changed. Start a new recording.");
  const mime=file.type.split(";")[0];
  setUploading(true);
  try{
   const url=await uploadToCloud(file,mime);
   if(selectedThread.current!==scopeKey||threadSelection.current!==selection)throw Error("Conversation changed. Recording was not sent.");
   const result=await sendAttachment({accountId:me.id,recipientId:partnerId,groupId,url,mimeType:mime,name:file.name,size:file.size});
   if(!result.ok)throw Error(result.error||"Could not send voice note.");
   if(selectedThread.current===scopeKey&&threadSelection.current===selection){void refreshMessages();setNotice("Voice note sent.")}
   void refreshChats();
  }finally{setUploading(false)}
 }
 async function handleAttachment(e:React.ChangeEvent<HTMLInputElement>){const file=e.target.files?.[0];e.target.value="";if(!file)return;if(!active&&!activeGroup){setNotice("Open a conversation first.");return}setUploading(true);try{const url=await uploadToCloud(file);const r=await sendAttachment({accountId:me.id,recipientId:active?.id,groupId:activeGroup?.id,url,mimeType:file.type.split(";")[0],name:file.name,size:file.size});if(!r.ok)throw new Error(r.error||"Could not send attachment.");await refreshMessages();await refreshChats();setNotice("Attachment sent.")}catch(err){setNotice(err instanceof Error?err.message:"Upload failed.")}finally{setUploading(false)}}

 async function manageActiveGroup(){if(!activeGroup)return;const email=window.prompt("Enter the registered email address of the group member");if(!email)return;const action=window.prompt("Choose: add, remove, admin, or member","add");if(!action||!["add","remove","admin","member"].includes(action))return;const r=await manageGroupMember({groupId:activeGroup.id,email,action:action as "add"|"remove"|"admin"|"member"});setNotice(r.ok?"Group updated.":r.error||"Could not update group.");}
 async function runMessageSearch(e:FormEvent){
  e.preventDefault();if(!searchOpen.current||messageSearch.trim().length<2)return;
  const started={thread:threadSelection.current,request:++searchSequence.current};setSearchBusy(true);setSearchPerformed(false);setMessageResults([]);
  try{const results=await searchMessages({query:messageSearch,partnerId:active?.id,groupId:activeGroup?.id});if(currentSearch(started,threadSelection.current,searchSequence.current,searchOpen.current)){setMessageResults(results as MessageSearchResult[]);setSearchPerformed(true)}}
  catch{if(currentSearch(started,threadSelection.current,searchSequence.current,searchOpen.current))setNotice("Couldn’t search messages. Try again.")}
  finally{if(currentSearch(started,threadSelection.current,searchSequence.current,searchOpen.current))setSearchBusy(false)}
 }
 function clearSearch(){searchSequence.current++;setMessageSearch("");setMessageResults([]);setSearchBusy(false);setSearchPerformed(false)}
 function toggleSearch(){const next=!searchOpen.current;searchOpen.current=next;setShowMessageSearch(next);clearSearch()}
 async function runSearch(e:FormEvent){e.preventDefault();const found=await searchUsers(searchTerm);setSearchResults(found as SearchPerson[])}
 async function addSearchResult(person:SearchPerson){const r=await addContactById(person.id);if(!r.ok)setNotice(r.error||"Could not add contact");else{setNotice("Contact added.");setSearchResults([]);setSearchTerm("");await refreshChats()}}
 async function handleProfilePhoto(e:React.ChangeEvent<HTMLInputElement>){const file=e.target.files?.[0];e.target.value="";if(!file)return;if(!file.type.startsWith("image/")){setNotice("Choose an image file.");return}setUploading(true);try{const url=await uploadToCloud(file);const result=await updateProfilePhoto(url);setNotice(result.ok?"Profile photo updated.":result.error||"Could not update profile photo.")}catch(err){setNotice(err instanceof Error?err.message:"Profile photo upload failed.")}finally{setUploading(false)}}
 async function editMyProfile(){const name=window.prompt("Your display name",me.name);if(name===null)return;const about=window.prompt("About you (up to 160 characters)","");if(about===null)return;const r=await updateProfile({name,about});setNotice(r.ok?"Profile updated.":r.error||"Could not update profile")}
 async function safetyAction(action:"block"|"report"){if(!active)return;if(action==="block"){if(!window.confirm("Block this contact? They will be removed from your contacts."))return;const r=await blockUser(active.id);if(!r.ok)setNotice(r.error||"Could not block user");else{setNotice("Contact blocked.");closeConversation();await refreshChats()}}else{const reason=window.prompt("Report reason: spam, harassment, impersonation, inappropriate content, or other");if(!reason)return;const details=window.prompt("Additional details (optional)","")||"";const r=await reportUser(active.id,reason.toLowerCase(),details);setNotice(r.ok?"Report submitted.":r.error||"Could not submit report")}}
 async function add(e:FormEvent){e.preventDefault();const r=await addContact(phone);if(!r.ok)setNotice(r.error||"Could not add contact");else{setPhone("");setNotice("Contact added.");await refreshChats()}}
 async function newGroup(){const name=window.prompt("Choose a group name");if(!name)return;const members=window.prompt("Enter members' registered email addresses, separated by commas");if(!members)return;const r=await createGroup(name,members.split(","));if(!r.ok){setNotice(r.error||"Could not create group");return}await refreshChats();setNotice("Group created.")}
 function newStatus(mode:StatusMode){openDashboard("updates");setStatusNotice("");setStatusComposer(mode)}
 function onStatusPosted(status:PublishedStatus){statusRequest.current++;setStatusFeedError(false);setStatuses(previous=>[status,...previous.filter(item=>item.id!==status.id)]);setStatusComposer(null);setStatusNotice("Status posted for 24 hours.")}

 function startReply(m:{id:number;body:string}){setReplyTo({id:m.id,body:m.body})}
 async function copyMessage(body:string){try{await navigator.clipboard.writeText(body);setNotice("Message copied.")}catch{setNotice("Couldn’t copy automatically. Select the message text and copy it.")}}
 async function forward(m:{id:number}){const email=window.prompt("Forward this message to a registered user email");if(!email)return;const r=await forwardMessage(m.id,email);setNotice(r.ok?"Message forwarded.":r.error||"Could not forward message.");await refreshChats()}
 async function messageAction(m:Message|GroupMessage,action:"edit"|"delete"|"like"){
  const selection=threadSelection.current,key=threadKey;
  const stillCurrent=()=>selectedThread.current===key&&threadSelection.current===selection;
  try{
   if(action==="edit"){
    const next=window.prompt("Edit your message",m.body);if(next===null)return;
    const result=await editMessage(m.id,next);if(!result.ok){if(stillCurrent())setNotice(result.error);return}
    if(stillCurrent()){const apply=<T extends Message|GroupMessage>(rows:T[])=>rows.map(item=>item.id===m.id?reconcileMessage(item,{...item,body:result.body,edited:true,revision:result.revision}):item);setMessages(apply);setGroupMessages(apply);clearSearch()}
   }else if(action==="delete"){
    if(!window.confirm("Delete this message for everyone in Chat73? Saved or downloaded copies cannot be recalled."))return;
    const result=await deleteMessage(m.id);if(!result.ok){if(stillCurrent())setNotice(result.error);return}
    if(stillCurrent()){const apply=<T extends Message|GroupMessage>(rows:T[])=>rows.map(item=>item.id===m.id?deletedPlaceholder({...item,deleted:true,revision:result.revision}):item);setMessages(apply);setGroupMessages(apply);setReplyTo(current=>current?.id===m.id?null:current);clearSearch()}
   }else{const result=await toggleReaction(m.id,"❤️");if(!result.ok&&stillCurrent())setNotice(result.error||"Could not react")}
   if(stillCurrent())void refreshMessages();void refreshChats();
  }catch{if(stillCurrent())setNotice("Couldn’t update this message. Try again.")}
 }
 function selectThread(next:string){
  if(selectedThread.current===next)return false;
  selectedThread.current=next;threadSelection.current++;
  cancelRefresh(threadFlight);receiptInFlight.current.clear();searchOpen.current=false;clearSearch();
  setMessages([]);setGroupMessages([]);setDraft("");setReplyTo(null);
  setShowMessageSearch(false);setShowSafety(false);setEmojiOpen(false);
  setPresence({online:false,lastSeen:null});setTyping(false);
  setHistoryComplete(false);setLoadingHistory(false);setThreadError(false);setLoadingThread(!!next);
  viewportState.current={mode:"bottom"};return true;
 }
 function insertEmoji(emoji:string){
  const field=composerInput.current;if(!field)return;
  const start=field.selectionStart??draft.length,end=field.selectionEnd??start;
  const value=draft.slice(0,start)+emoji+draft.slice(end);if(value.length>4000)return;
  setDraft(value);setEmojiOpen(false);requestAnimationFrame(()=>{if(document.activeElement!==field)field.focus();field.setSelectionRange(start+emoji.length,start+emoji.length)});
 }
 function closeConversation(){setNotificationDashboard(false);selectThread("");setActive(null);setActiveGroup(null)}
 function openPerson(p:Person){setNotificationDashboard(false);if(selectThread("direct:"+p.id)){setActive(p);setActiveGroup(null)}}
 function openGroup(g:Group){setNotificationDashboard(false);if(selectThread("group:"+g.id)){setActive(null);setActiveGroup(g)}}
 function openDashboard(view:typeof dashboard){setDashboard(view);setSearchTerm("");setShowQuickAdd(false);closeConversation()}
 useEffect(()=>{
  const route=(value:string)=>{const view=new URL(value,location.origin).searchParams.get("notifications");if(view==="calls"||view==="chats"){setDashboard(view);setNotificationDashboard(true)}};
  const url=new URL(location.href);if(url.searchParams.has("notifications")){route(url.href);url.searchParams.delete("notifications");history.replaceState(history.state,"",url.pathname+url.search+url.hash)};
  const onRoute=(event:MessageEvent)=>{if(event.data?.type==="chat73-notification-route"&&(event.data.route==="/?notifications=calls"||event.data.route==="/?notifications=chats"))route(event.data.route)};
  navigator.serviceWorker?.addEventListener("message",onRoute);return()=>navigator.serviceWorker?.removeEventListener("message",onRoute);
 },[]);
 return <main className={"shell "+(theme==="dark"?"theme-dark":"")+" dashboard-shell chat-workspace"+(notificationDashboard?" notification-dashboard":"")}>
 <aside className="sidebar">
  <header className="side-head dashboard-head">
   <div className="workspace-brand"><span className="workspace-mark" aria-hidden="true"><MessageCircle size={21}/></span><div><div className="brand">Chat<span>73</span></div><small>{me.name}</small></div></div>
   <div className="head-actions">
    <button className="icon-btn" onClick={()=>{const next=theme==="light"?"dark":"light";setTheme(next);localStorage.setItem("chat-theme",next)}} title="Toggle colour theme" aria-label="Toggle theme">{theme==="light"?<Moon size={18}/>:<Sun size={18}/>}</button>
    <button className="icon-btn" onClick={enableNotifications} disabled={pushBusy} aria-pressed={pushEnabled} title={pushEnabled?"Disable notifications on this device":"Enable notifications on this device"} aria-label={pushEnabled?"Disable notifications on this device":"Enable notifications on this device"}><Bell size={18} color={pushEnabled?"#16a34a":undefined}/></button>
    <button className="icon-btn" title="Settings" aria-label="Settings" onClick={()=>window.location.href="/settings"}><Settings size={18}/></button>
    <ChatAssistant launcherClassName="icon-btn ai-trigger"/>
    <button className="icon-btn" title="Sign out" aria-label="Sign out" onClick={async()=>{try{await clearDeviceNotifications(me.id)}catch{}await authClient.signOut({fetchOptions:{onSuccess:()=>{window.location.href="/sign-in"}}})}}><LogOut size={17}/></button>
   </div>
  </header>
  <div className="dashboard-nav" role="navigation" aria-label="Main dashboard">
   <button data-tab-icon="chat" className={dashboard==="chats"?"active":""} aria-current={dashboard==="chats"?"page":undefined} onClick={()=>openDashboard("chats")}><MessageCircle/><span>Chats</span>{unreadTotal>0?<i className="nav-unread" aria-label={`${unreadTotal} unread messages`}>{unreadTotal>99?"99+":unreadTotal}</i>:null}</button>
   <button data-tab-icon="status" className={dashboard==="updates"?"active":""} aria-current={dashboard==="updates"?"page":undefined} onClick={()=>openDashboard("updates")}><CircleDot aria-hidden="true"/><span>Status</span></button>
   <button data-tab-icon="voice" className={dashboard==="calls"?"active":""} aria-current={dashboard==="calls"?"page":undefined} onClick={()=>openDashboard("calls")}><Phone/><span>Calls</span></button>
   <button data-tab-icon="contacts" className={dashboard==="contacts"?"active":""} aria-current={dashboard==="contacts"?"page":undefined} onClick={()=>openDashboard("contacts")}><Users/><span>Contacts</span></button>
   <button data-tab-icon="groups" className={dashboard==="communities"?"active":""} aria-current={dashboard==="communities"?"page":undefined} onClick={()=>openDashboard("communities")}><UsersRound/><span>Communities</span></button>
  </div>
  <div className="dashboard-content">{notificationDashboard&&(active||activeGroup)?<button type="button" className="resume-thread" onClick={()=>setNotificationDashboard(false)}>← Return to conversation</button>:null}
   <div className="dashboard-title-row"><div><span className="eyebrow">YOUR INBOX</span><h2>{({chats:"Messages",updates:"Status",calls:"Calls",contacts:"People",communities:"Communities"} as const)[dashboard]}</h2></div>
    <div className="quick-add-wrap"><button className="quick-add" onClick={()=>setShowQuickAdd(v=>!v)} aria-label="Create new" title="Create new"><Plus size={20}/></button>
     {showQuickAdd?<div className="quick-add-menu">
      <button onClick={()=>{setDashboard("contacts");setShowQuickAdd(false)}}><MessageCircle/>New chat</button>
      <button onClick={()=>{setDashboard("contacts");setShowQuickAdd(false);setNotice("Search for a person, then choose Add contact.")}}><UserRound/>Add contact</button>
      <button onClick={()=>{setShowQuickAdd(false);newGroup();setDashboard("communities")}}><UsersRound/>Create group</button>
      <button onClick={()=>newStatus("text")}><CircleDot/>Text status</button>
      <button onClick={()=>newStatus("media")}><ImageIcon/>Photo / video status</button>
     </div>:null}
    </div>
   </div>
   {dashboard==="chats"?<>
    <form className="dashboard-search" onSubmit={e=>{e.preventDefault();setDashboard("contacts");void runSearch(e as unknown as FormEvent)}}><Search/><input aria-label="Find chats or people" placeholder="Find a chat or search for someone" value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}/></form>
    <div className="filter-pills"><button type="button" className={chatFilter==="all"?"selected":""} onClick={()=>setChatFilter("all")}>All chats</button><button type="button" className={chatFilter==="unread"?"selected":""} onClick={()=>setChatFilter("unread")}>Unread</button><button type="button" className={chatFilter==="groups"?"selected":""} onClick={()=>setChatFilter("groups")}>Groups</button></div>
    <div className="section-label conversation-list-label"><span>{chatFilter==="groups"?"GROUPS":chatFilter==="unread"?"UNREAD CONVERSATIONS":"CONVERSATIONS"}</span><span>{chatFilter==="groups"?visibleGroups.length:visibleChats.length}</span></div>
    <div className="people dashboard-people" aria-busy={loadingInbox}>{loadingInbox?<p className="empty" role="status">Loading conversations…</p>:inboxError?<p className="empty" role="status">Couldn’t refresh conversations. <button type="button" onClick={()=>void refreshChats()}>Try again</button></p>:null}{chatFilter==="groups"?visibleGroups.map(g=><button key={g.id} className="person" onClick={()=>openGroup(g)}><span className="avatar group-avatar"><UsersRound/></span><span className="person-copy"><b>{g.name}</b><small>{g.description||"Group conversation"}</small></span></button>):visibleChats.map(p=><button key={p.id} className={"person "+(active?.id===p.id?"selected":"")} onClick={()=>openPerson(p)}>{p.image?<img className="avatar avatar-image" src={p.image} alt=""/>:<span className="avatar">{p.name.slice(0,1).toUpperCase()}</span>}<span className="person-copy"><b>{p.name}</b><small>{p.lastBody||"Start a conversation"}</small></span><span className="person-meta">{p.lastAt?<time dateTime={new Date(p.lastAt).toISOString()}>{new Date(p.lastAt).toDateString()===new Date().toDateString()?shortTime(p.lastAt):new Date(p.lastAt).toLocaleDateString(undefined,{month:"short",day:"numeric"})}</time>:null}{p.unreadCount?<i className="unread-count" aria-label={p.unreadCount+" unread messages"}>{p.unreadCount}</i>:null}</span></button>)}{!loadingInbox&&!inboxError&&chatFilter==="groups"&&!visibleGroups.length?<p className="empty">No groups yet. Use + to create one.</p>:!loadingInbox&&!inboxError&&chatFilter!=="groups"&&!visibleChats.length?<div className="inbox-empty"><span className="inbox-empty-icon"><MessageCircle size={21}/></span><b>{chatFilter==="unread"?"All caught up":"Your inbox starts here"}</b><p>{chatFilter==="unread"?"No unread conversations.":"Find someone and send your first message."}</p>{chatFilter==="all"?<button type="button" onClick={()=>openDashboard("contacts")}>Find people <ArrowUpRight size={14}/></button>:null}</div>:null}</div>
   </>:null}
   {dashboard==="updates"?<>
    <div className="feature-card update-card"><div className="feature-icon blue"><CircleDot/></div><div><b>Share a moment</b><small>Share text, photos or videos in Updates for 24 hours.</small></div><button data-action-icon="status" onClick={()=>newStatus("text")}><MessageCircle size={16} aria-hidden="true"/> Text</button><button data-action-icon="status" onClick={()=>newStatus("media")} aria-label="Add photo or video" title="Add photo or video"><ImageIcon aria-hidden="true"/></button></div>
    {statusNotice?<p className="empty" role="status">{statusNotice}</p>:null}
    {statusFeedError?<p className="empty" role="status">Couldn’t load updates. <button type="button" onClick={()=>void refreshStatuses()}>Try again</button></p>:null}
    <div className="section-label">RECENT UPDATES · 24 HOURS</div>
    <div className="people dashboard-people">{statuses.map(s=><button key={s.id} className="person update-person" onClick={()=>setViewingStatus(s)}><span className="status-ring">{s.mediaUrl&&s.mediaType==="image"?<img className="status-thumb" src={s.mediaUrl} alt=""/>:s.name.slice(0,1).toUpperCase()}</span><span className="person-copy"><b>{s.own?"My status":s.name}</b><small>{s.text||"Photo or video update"}</small></span><small className="update-time">{new Date(s.createdAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</small></button>)}{!statuses.length&&!statusFeedError&&<p className="empty">No updates yet. Be the first to share one.</p>}</div>
   </>:null}
   {dashboard==="calls"?<>
    <div className="feature-card call-card-intro"><div className="feature-icon red"><PhoneCall/></div><div><b>Stay connected</b><small>Voice and video calls with your contacts.</small></div></div>
    <div className="section-label">RECENT CALLS</div>
    <div className="call-history-list">{callHistory.map(item=><div className="call-history-item" key={item.id}><span className={"call-direction "+(item.status==="missed"||item.status==="rejected"?"missed":"")}>{item.status==="missed"||item.status==="rejected"?<PhoneMissed size={18}/>:item.direction==="outgoing"?<ArrowUpRight size={18}/>:<ArrowDownLeft size={18}/>}</span><div className="call-history-copy"><b>{item.partnerName}</b><small>{item.kind==="video"?"Video call":"Voice call"} · {item.status} · {new Date(item.createdAt).toLocaleDateString()}</small></div><button data-action-icon={item.kind==="video"?"video":"voice"} title={(item.kind==="video"?"Video call ":"Voice call ")+item.partnerName} aria-label={(item.kind==="video"?"Video call ":"Voice call ")+item.partnerName} onClick={()=>callActions.current?.start({id:item.partnerId,name:item.partnerName},item.kind==="video"?"video":"audio")}>{item.kind==="video"?<Video size={17} aria-hidden="true"/>:<Phone size={17} aria-hidden="true"/>}</button></div>)}{!callHistory.length?<p className="empty">Your recent calls will appear here.</p>:null}</div>
    <div className="section-label">START A CALL</div>
    {chats.map(p=><div className="person call-person" key={p.id}>{p.image?<img className="avatar avatar-image" src={p.image} alt=""/>:<span className="avatar">{p.name.slice(0,1).toUpperCase()}</span>}<span className="person-copy"><b>{p.name}</b><small>Choose a call type</small></span><button data-action-icon="voice" title={"Voice call "+p.name} aria-label={"Voice call "+p.name} onClick={()=>callActions.current?.start(p,"audio")}><Phone size={17}/></button><button data-action-icon="video" title={"Video call "+p.name} aria-label={"Video call "+p.name} onClick={()=>callActions.current?.start(p,"video")}><Video size={17}/></button></div>)}
   </>:null}
   {dashboard==="contacts"?<>
    <form className="dashboard-search" onSubmit={runSearch}><Search/><input placeholder="Find people by name or phone" value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}/><button aria-label="Search people"><Search size={17}/></button></form>
    <form className="add contact-add" onSubmit={add}><input type="tel" placeholder="Add contact by phone (+234…)" value={phone} onChange={e=>setPhone(e.target.value)} required/><button aria-label="Add contact"><Plus/></button></form>
    <div className="section-label">PEOPLE ON CHAT</div>
    <div className="people dashboard-people">{searchResults.map(p=><div className="person search-person" key={p.id}><span className="avatar">{p.name.slice(0,1).toUpperCase()}</span><span className="person-copy"><b>{p.name}</b><small>Chat73 member</small></span><button onClick={()=>addSearchResult(p)} title="Add contact"><Plus/></button><button onClick={()=>{const person:Person={id:p.id,name:p.name,image:p.image,lastBody:null,lastAt:null};openPerson(person);setDashboard("chats")}} title="Start chat"><MessageCircle/></button></div>)}{!searchResults.length&&<p className="empty">Search for registered people to add them or start a conversation.</p>}</div>
   </>:null}
   {dashboard==="communities"?<>
    <div className="feature-card community-card"><div className="feature-icon orange"><UsersRound/></div><div><b>Bring people together</b><small>Create and manage your group conversations.</small></div><button onClick={newGroup}><Plus size={16}/> Create</button></div>
    <div className="section-label">YOUR GROUPS</div>
    <div className="people dashboard-people">{groups.map(g=><button key={g.id} className="person" onClick={()=>{openGroup(g);setDashboard("chats")}}><span className="avatar group-avatar"><UsersRound/></span><span className="person-copy"><b>{g.name}</b><small>{g.description||"Group conversation"}</small></span></button>)}{!groups.length&&<p className="empty">Your communities and groups will appear here.</p>}</div>
   </>:null}
   <p className="bibatech-credit dashboard-mobile-credit">Made with care by <strong>BibaTech</strong><span className="bibatech-tagline">Yope, you are stupid</span></p>
  </div>
  <footer className="dashboard-footer bibatech-credit"><span>Made with care by <strong>BibaTech</strong></span><span className="bibatech-tagline">Yope, you are stupid</span></footer>
 </aside>
 <section className="conversation">{active||activeGroup?<><header className="chat-head"><button className="mobile-back" type="button" onClick={closeConversation} aria-label="Back to conversations"><ArrowLeft size={21}/></button>{active?.image?<img className="avatar avatar-image" src={active.image} alt=""/>:<span className="avatar">{(active?.name||activeGroup?.name||"#").slice(0,1).toUpperCase()}</span>}<div className="chat-title"><b>{active?.name||activeGroup?.name}</b><small className={active&&(typing||presence.online)?"live-presence":undefined}>{active?(typing?"Typing…":presence.online?"Online":presence.lastSeen?"Last seen "+new Date(presence.lastSeen).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):"Offline"):"Group conversation"}</small></div>{active?<div ref={setCallHeaderTarget} className="conversation-call-slot"/>:null}
 <button type="button" className="thread-action" aria-label="Search messages" aria-expanded={showMessageSearch} onClick={toggleSearch}><Search size={19}/></button>
 <div className="thread-menu-wrap"><button type="button" className="thread-action" aria-label="Conversation options" aria-expanded={showSafety} onClick={()=>setShowSafety(!showSafety)}><Ellipsis size={22}/></button>{showSafety?<div className="thread-menu" onKeyDown={e=>{if(e.key==="Escape")setShowSafety(false)}}>{activeGroup?<button onClick={()=>{setShowSafety(false);void manageActiveGroup()}}>Manage members</button>:<><button onClick={()=>{setShowSafety(false);void safetyAction("report")}}>Report contact</button><button onClick={()=>{setShowSafety(false);void safetyAction("block")}}>Block contact</button></>}</div>:null}</div></header>
 {showMessageSearch?<form className="message-search" onSubmit={runMessageSearch}><input autoFocus aria-label="Search this conversation" placeholder="Search this conversation" value={messageSearch} onChange={e=>{searchSequence.current++;setMessageSearch(e.target.value);setMessageResults([]);setSearchBusy(false);setSearchPerformed(false)}} minLength={2}/><button disabled={searchBusy}>{searchBusy?"Searching…":"Search"}</button><button type="button" onClick={clearSearch}>Clear</button></form>:null}{showMessageSearch&&searchPerformed&&!messageResults.length?<p role="status" className="empty">No matching messages.</p>:null}{showMessageSearch&&messageResults.length?<div className="message-search-results">{messageResults.map(result=><button key={result.id} onClick={()=>setNotice("Message from "+new Date(result.createdAt).toLocaleString()+": "+result.body)}><b>{result.body}</b><small>{new Date(result.createdAt).toLocaleString()}</small></button>)}</div>:null}<div className="messages" ref={messageViewport} role="region" aria-label="Conversation messages" aria-busy={loadingThread}>{activeMessages.length>=80&&!historyComplete?<button type="button" className="history-more" onClick={loadHistory} disabled={loadingHistory}>{loadingHistory?"Loading…":"Load earlier messages"}</button>:null}{active?messages.map(m=><div key={m.id} data-message-id={m.id} className={"bubble "+(m.fromMe?"mine":"")}>{!m.deleted&&m.attachmentUrl&&m.attachmentType?.startsWith("image/")?<img className="chat-media" src={m.attachmentUrl} loading="lazy" decoding="async" alt={m.attachmentName||"Shared image"}/>:null}{!m.deleted&&m.attachmentUrl&&m.attachmentType?.startsWith("video/")?<video className="chat-media" src={m.attachmentUrl} preload="none" controls/>:null}{!m.deleted&&m.attachmentUrl&&m.attachmentType?.startsWith("audio/")?<audio className="chat-audio" src={m.attachmentUrl} preload="none" controls/>:null}{!m.deleted&&m.attachmentUrl&&!m.attachmentType?.startsWith("image/")&&!m.attachmentType?.startsWith("video/")&&!m.attachmentType?.startsWith("audio/")?<a className="file-link" href={m.attachmentUrl} target="_blank" rel="noreferrer" download>{m.attachmentName||"Download file"}</a>:null}{!m.deleted&&m.replyToId?<small className="reply-reference">Reply to #{m.replyToId}</small>:null}{m.body}{m.edited&&!m.deleted?<em className="edited-tag"> edited</em>:null}<small>{shortTime(m.createdAt)}{m.fromMe?<span className={"message-ticks "+(m.read?"seen":"")} aria-label={m.read?"Read":"Sent"} title={m.read?"Read":"Accepted by server"}>{m.read?"✓✓":"✓"}</span>:null}</small>{!m.deleted&&m.reactions?.length?<div className="reaction-row">{m.reactions.map((r,i)=><span key={i}>{r.emoji}</span>)}</div>:null}{!m.deleted?<div className="message-tools"><button type="button" onClick={()=>startReply(m)}>Reply</button>{m.body.trim()?<button type="button" onClick={()=>void copyMessage(m.body)} aria-label="Copy message">Copy</button>:null}<button type="button" onClick={()=>forward(m)}>Forward</button><button type="button" onClick={()=>messageAction(m,"like")} aria-label="React with heart">♥</button>{m.fromMe?<><button type="button" onClick={()=>messageAction(m,"edit")}>Edit</button><button type="button" onClick={()=>messageAction(m,"delete")}>Delete</button></>:null}</div>:null}</div>):groupMessages.map(m=><div key={m.id} data-message-id={m.id} className={"bubble "+(m.fromMe?"mine":"")}><small className="sender-label">{m.fromMe?"You":m.senderName}</small>{!m.deleted&&m.attachmentUrl&&m.attachmentType?.startsWith("image/")?<img className="chat-media" src={m.attachmentUrl} loading="lazy" decoding="async" alt={m.attachmentName||"Shared image"}/>:null}{!m.deleted&&m.attachmentUrl&&m.attachmentType?.startsWith("video/")?<video className="chat-media" src={m.attachmentUrl} preload="none" controls/>:null}{!m.deleted&&m.attachmentUrl&&m.attachmentType?.startsWith("audio/")?<audio className="chat-audio" src={m.attachmentUrl} preload="none" controls/>:null}{!m.deleted&&m.attachmentUrl&&!m.attachmentType?.startsWith("image/")&&!m.attachmentType?.startsWith("video/")&&!m.attachmentType?.startsWith("audio/")?<a className="file-link" href={m.attachmentUrl} target="_blank" rel="noreferrer" download>{m.attachmentName||"Download file"}</a>:null}{m.body}{m.edited&&!m.deleted?<em className="edited-tag"> edited</em>:null}<small>{shortTime(m.createdAt)}</small>{!m.deleted&&m.reactions?.length?<div className="reaction-row">{m.reactions.map((r,i)=><span key={i}>{r.emoji}</span>)}</div>:null}{!m.deleted?<div className="message-tools"><button type="button" onClick={()=>startReply(m)}>Reply</button>{m.body.trim()?<button type="button" onClick={()=>void copyMessage(m.body)} aria-label="Copy message">Copy</button>:null}<button type="button" onClick={()=>forward(m)}>Forward</button><button type="button" onClick={()=>messageAction(m,"like")} aria-label="React with heart">♥</button>{m.fromMe?<><button type="button" onClick={()=>messageAction(m,"edit")}>Edit</button><button type="button" onClick={()=>messageAction(m,"delete")}>Delete</button></>:null}</div>:null}</div>)}{threadError&&activeMessages.length>0?<button type="button" className="history-more" onClick={()=>void refreshMessages()}>Couldn’t refresh messages. Try again.</button>:null}{!activeMessages.length?<div className="empty-center" role="status">{loadingThread?"Opening conversation…":threadError?<button className="history-more" type="button" onClick={()=>void refreshMessages()}>Couldn’t load messages. Try again.</button>:"Say hello to start the conversation."}</div>:null}{pending?.key===threadKey?<div className="bubble mine pending">{pending.body}<small>Sending…</small></div>:null}</div>
 <form className="composer" onSubmit={send}>{replyTo?<div className="reply-preview"><span>Replying to message #{replyTo.id}: {replyTo.body.slice(0,70)}</span><button type="button" onClick={()=>setReplyTo(null)}>×</button></div>:null}<label className="attach-button" title="Attach photo, video, audio or document"><Paperclip size={20}/><input aria-label="Attach a file" type="file" accept="image/*,video/*,audio/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip" onChange={handleAttachment} hidden/></label><VoiceNoteComposer key={threadKey} scopeKey={threadKey} disabled={uploading||!!pending} onSend={sendRecordedVoice}/><div className="emoji-control" onKeyDown={e=>{if(e.key==="Escape"){setEmojiOpen(false);composerInput.current?.focus()}}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setEmojiOpen(false)}}><button type="button" className="emoji-trigger" aria-label="Add emoji" aria-expanded={emojiOpen} onClick={()=>setEmojiOpen(v=>!v)}><Smile size={20}/></button>{emojiOpen?<div className="emoji-popover" role="group" aria-label="Emoji picker"><strong>Quick emoji</strong><div>{PICKER_EMOJI.map(emoji=><button key={emoji} type="button" onClick={()=>insertEmoji(emoji)}>{emoji}</button>)}</div></div>:null}</div><input ref={composerInput} value={draft} onChange={e=>setDraft(e.target.value)} aria-label="Message" placeholder="Message" maxLength={4000}/><button disabled={!draft.trim()||uploading||!!pending} aria-label="Send message" title="Send message">{uploading?<span className="upload-pulse">…</span>:<Send size={19}/>}</button></form></>:<div className="welcome"><div className="welcome-orbit" aria-hidden="true"><i/><i/><i/><div className="welcome-icon"><MessageCircle size={35}/><span><Phone size={16}/></span></div></div><p className="welcome-kicker">CHAT73 FOR WEB</p><h1>Stay in <em>touch.</em></h1><p>Keep a conversation going or reach out to someone new.</p><div className="welcome-actions"><button className="welcome-cta" type="button" onClick={()=>openDashboard("contacts")}><Plus size={18}/> New chat</button><button type="button" className="welcome-secondary" data-action-icon="voice" onClick={()=>openDashboard("calls")}><Phone size={16}/> Calls</button></div></div>}{notice&&<button className="notice" onClick={()=>setNotice("")}>{notice} ×</button>}</section><CallPanel partnerId={active?.id} partnerName={active?.name} partnerOnline={presence.online} headerTarget={callHeaderTarget} actionsRef={callActions} events={events}/>{statusComposer?<StatusComposer initialMode={statusComposer} onClose={()=>setStatusComposer(null)} upload={uploadToCloud} onPosted={onStatusPosted}/>:null}{viewingStatus?<div className="status-viewer" role="dialog" aria-modal="true" aria-label="Status update"><button className="status-close" onClick={()=>setViewingStatus(null)} aria-label="Close status">×</button><div className="status-viewer-head">{viewingStatus.name} · {new Date(viewingStatus.createdAt).toLocaleString()}</div>{viewingStatus.mediaUrl&&(viewingStatus.mediaType==="image"||viewingStatus.mediaType?.startsWith("image/"))?<StatusMediaPlayer key={viewingStatus.id} url={viewingStatus.mediaUrl} kind="image"/>:null}{viewingStatus.mediaUrl&&(viewingStatus.mediaType==="video"||viewingStatus.mediaType?.startsWith("video/"))?<StatusMediaPlayer key={viewingStatus.id} url={viewingStatus.mediaUrl} kind="video"/>:null}{viewingStatus.text&&!viewingStatus.mediaUrl?<p>{viewingStatus.text}</p>:null}</div>:null}</main>
}
