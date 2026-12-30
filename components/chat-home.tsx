"use client";
import {chatViewportSize} from "@/lib/chat-viewport";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MessageCircle, CircleDot, Phone, Users, UsersRound, Plus, Search, Settings, UserRound, Video, Image as ImageIcon, X, Sun, Moon, Bell, PhoneCall, ArrowDownLeft, ArrowUpRight, PhoneMissed, ArrowLeft, Ellipsis, Mic, Paperclip, Send, LogOut, Smile, Clock3 } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import {usePeerActivity,type ActivityKind} from "@/lib/use-peer-activity";
import {useTextOutbox} from "@/lib/use-text-outbox";
import type {TextIntent} from "@/lib/text-outbox";
import {rememberConversation, type ConversationMemory} from "@/lib/conversation-memory";
import { deletedPlaceholder, reconcileMessage, currentSearch } from "@/lib/message-reliability";
import VoiceNoteComposer from "@/components/voice-note-composer";
import MessageBubble from "@/components/message-bubble";
import AttachmentViewer from "@/components/attachment-viewer";
import {StickerPicker,StickerArtwork} from "@/components/sticker-pack";
import {stickerId,stickerMessage,type StickerId} from "@/lib/sticker-pack";
import {ATTACHMENT_ACCEPT,attachmentFilePolicy,MAX_ATTACHMENT_BYTES} from "@/lib/attachment-policy";
import {isVoiceFilename} from "@/lib/message-interactions";
import MessageActions from "@/components/message-actions";
import PhoneNumberInput from "@/components/phone-number-input";
import ContactProfileControl from "@/components/contact-profile-control";
import {ConversationBusinessTools} from "@/components/business-tools";
import {getFavoriteContactIds} from "@/app/actions/contact-profile";
import ContactPicker from "@/components/contact-picker";
import {InboxMenu,BroadcastDialog,CameraAttachment} from "@/components/inbox-tools";
import {markAllDirectChatsRead} from "@/app/actions/inbox-menu";
import {broadcastPlan} from "@/lib/inbox-menu";
import {StatusPreview,StatusViewer} from "@/components/status-previews";
import { useDeviceNotifications, clearDeviceNotifications } from "@/lib/device-notifications";
import { chatView, cancelRefresh, runRefresh, type RefreshFlight } from "@/lib/chat-view-client";
import ChatAssistant from "@/components/chat-assistant";
import CallPanel, { type CallPanelHandle } from "@/components/call-panel";
import { addContact,addContactById,createGroup,sendMessage,sendGroupMessage,sendAttachment,getStatuses,editMessage,deleteMessage,toggleReaction,searchUsers,blockUser,reportUser,updateProfile,updateProfilePhoto,manageGroupMember,forwardMessage,heartbeat,searchMessages,getCallHistory } from "@/app/actions/chat";
import StatusComposer, { type PublishedStatus, type StatusMode } from "@/components/status-composer";
const PICKER_EMOJI = ["😀","😂","❤️","👍","🔥","🙏","🎉","👋","😊","😍","👏","🤔","🙌","😅","😢","👀","💚","✨","💯","✅"];
type Person={id:string;name:string;image:string|null;lastBody:string|null;lastAt:Date|null;unreadCount?:number};
type SearchPerson={id:string;name:string;image:string|null};
type MessageSearchResult={id:number;body:string;createdAt:Date;senderId:string};
type Group={id:number;name:string;description:string|null;createdAt:Date;role?:string};
type Message={id:number;body:string;replyToId?:number|null;fromMe:boolean;createdAt:string;read:boolean;edited?:boolean;deleted?:boolean;revision?:string|null;attachmentUrl?:string|null;attachmentType?:string|null;attachmentName?:string|null;reactions?:{emoji:string;userId:string}[]};
type GroupMessage={id:number;body:string;replyToId?:number|null;fromMe:boolean;senderName:string;createdAt:string;attachmentUrl?:string|null;attachmentType?:string|null;attachmentName?:string|null;edited?:boolean;deleted?:boolean;revision?:string|null;reactions?:{emoji:string;userId:string}[]};
type Status={id:number;userId:string;name:string;text:string|null;mediaUrl?:string|null;mediaType?:string|null;own:boolean;createdAt:string;expiresAt:string};
import CallHistoryCard from "@/components/call-history-card";
import {mergeCallTimeline,answeredDuration,historyLabel,type CallHistoryItem} from "@/lib/call-history.mjs";
export default function ChatHome({me}:{me:{id:string;name:string;email:string}}){
 const [dashboard,setDashboard]=useState<"chats"|"updates"|"calls"|"contacts"|"communities">("chats");const [notificationDashboard,setNotificationDashboard]=useState(false);const [showQuickAdd,setShowQuickAdd]=useState(false);const [chatFilter,setChatFilter]=useState<"all"|"unread"|"groups"|"favorites">("all");const [callHistory,setCallHistory]=useState<CallHistoryItem[]>([]);
 const [broadcastOpen,setBroadcastOpen]=useState(false);const [markingAll,setMarkingAll]=useState(false);
 const [threadCallHistory,setThreadCallHistory]=useState<{partnerId:string;items:CallHistoryItem[]}|null>(null);
 const [businessPartner,setBusinessPartner]=useState<string|null>(null);
 const [loadingInbox,setLoadingInbox]=useState(true);const [inboxError,setInboxError]=useState(false);
 const inboxFlight=useRef<RefreshFlight|null>(null);const threadFlight=useRef<RefreshFlight|null>(null);
 const [chats,setChats]=useState<Person[]>([]);const [presence,setPresence]=useState<{online:boolean;lastSeen:string|null}>({online:false,lastSeen:null});const [peerActivity,setPeerActivity]=useState<ActivityKind|null>(null);const [groups,setGroups]=useState<Group[]>([]);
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
 const [emojiOpen,setEmojiOpen]=useState(false);const [stickerOpen,setStickerOpen]=useState(false);
 const composerInput=useRef<HTMLTextAreaElement>(null);
 const workspaceRef=useRef<HTMLElement>(null);
 const [showSafety,setShowSafety]=useState(false);
 const [messageMenu,setMessageMenu]=useState<number|null>(null);
 const [picker,setPicker]=useState<{mode:"forward";messageId:number}|{mode:"create"}|{mode:"members";groupId:number}|null>(null);
 const [loadingHistory,setLoadingHistory]=useState(false);
 const [historyComplete,setHistoryComplete]=useState(false);
 const [loadingThread,setLoadingThread]=useState(false);
 const [threadError,setThreadError]=useState(false);
 const [showOutbox,setShowOutbox]=useState(false);
 const conversationMemory=useRef(new Map<string,ConversationMemory<Message,GroupMessage>>());
 const draftMemory=useRef(new Map<string,{text:string;reply:{id:number;body:string}|null}>());
 const restoredCache=useRef(false);
 const threadKey=active?"direct:"+active.id:activeGroup?"group:"+activeGroup.id:"";
 useEffect(()=>{
  const node=workspaceRef.current,viewport=window.visualViewport;
  if(!node||!viewport)return;
  let frame=0;
  function measure(){
   if(!node)return;
   const size=chatViewportSize(viewport);
   if(size){node.style.setProperty("--chat-viewport-height",`${size.height}px`);node.style.setProperty("--chat-viewport-top",`${size.top}px`)}
   else{node.style.removeProperty("--chat-viewport-height");node.style.removeProperty("--chat-viewport-top")}
  }
  function update(){cancelAnimationFrame(frame);frame=requestAnimationFrame(measure)}
  viewport.addEventListener("resize",update);viewport.addEventListener("scroll",update);window.addEventListener("resize",update);measure();
  return()=>{cancelAnimationFrame(frame);viewport.removeEventListener("resize",update);viewport.removeEventListener("scroll",update);window.removeEventListener("resize",update);node.style.removeProperty("--chat-viewport-height");node.style.removeProperty("--chat-viewport-top")};
 },[]);
 useLayoutEffect(()=>{
  const field=composerInput.current;if(!field)return;
  field.style.height="0px";field.style.height=`${Math.min(112,Math.max(46,field.scrollHeight+2))}px`;
 },[draft,threadKey]);
 const selectedThread=useRef("");
 const threadSelection=useRef(0);
 const refreshDispatch=useRef<()=>Promise<boolean>>(async()=>false);
 const messageViewport=useRef<HTMLDivElement|null>(null);
 const viewportState=useRef<{mode:"bottom"|"preserve";height?:number;top?:number}|null>(null);
 const timeFmt=useMemo(()=>new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit"}),[]);
 const shortTime=(value:Date|string)=>timeFmt.format(new Date(value));
 const activeMessages=active?messages:groupMessages;
 const directCalls=active&&threadCallHistory?.partnerId===active.id?threadCallHistory.items:[];
 const directTimeline=mergeCallTimeline(messages,directCalls);
 const selectedMessage=activeMessages.find(m=>m.id===messageMenu&&!m.deleted);
 const unreadTotal=chats.reduce((sum,chat)=>sum+(chat.unreadCount??0),0);
 const loadedMessages=useRef<(Message|GroupMessage)[]>([]);const receiptInFlight=useRef(new Set<number>());
 useLayoutEffect(()=>{loadedMessages.current=activeMessages},[activeMessages]);
 const refreshChats=useCallback(()=>{if(!navigator.onLine){setLoadingInbox(false);return Promise.resolve(false)}return runRefresh(inboxFlight,me.id,
  controller=>chatView<{chats:Person[];groups:Group[]}>(me.id,{view:"inbox"},controller),
  next=>{setChats(next.chats);setGroups(next.groups);setActiveGroup(previous=>previous?next.groups.find(group=>group.id===previous.id)??null:null);setInboxError(false)},
  ()=>setInboxError(true),()=>setLoadingInbox(false)
 )},[me.id]);
 const partnerId=active?.id;
 const groupId=activeGroup?.id;
 const refreshMessages=useCallback(async()=>{
  if(!threadKey||selectedThread.current!==threadKey)return false;
  if(!navigator.onLine){setLoadingThread(false);return false}
  const onError=()=>setThreadError(true);
  const onSettled=()=>setLoadingThread(false);
  if(partnerId)return runRefresh(threadFlight,threadKey,
   controller=>chatView<Message[]>(me.id,{view:"direct",partnerId,visible:document.visibilityState==="visible"},controller),
   next=>{const clear=restoredCache.current;restoredCache.current=false;setMessages(previous=>next.length?mergeRecent(clear?[]:previous,next):[]);setThreadError(false)},onError,onSettled);
  if(groupId!==undefined)return runRefresh(threadFlight,threadKey,
   controller=>chatView<GroupMessage[]>(me.id,{view:"group",groupId},controller),
   next=>{const clear=restoredCache.current;restoredCache.current=false;setGroupMessages(previous=>next.length?mergeRecent(clear?[]:previous,next):[]);setThreadError(false)},onError,onSettled);
  return false;
 },[me.id,threadKey,partnerId,groupId]);
 const sendQueuedText=useCallback(async(item:TextIntent)=>{
  if(item.accountId!==me.id)return {ok:false,error:"Sign in again."} as const;
  if(item.threadKey.startsWith("direct:"))return sendMessage(item.threadKey.slice(7),item.body,item.replyToId??undefined,me.id,item.intentId);
  if(item.threadKey.startsWith("group:"))return sendGroupMessage(Number(item.threadKey.slice(6)),item.body,item.replyToId??undefined,me.id,item.intentId);
  return {ok:false,error:"Conversation unavailable."} as const;
 },[me.id]);
 const confirmedQueuedText=useCallback((item:TextIntent,saved:{id:number;createdAt:string;duplicate?:boolean})=>{
  if(item.accountId!==me.id)return;
  if(selectedThread.current===item.threadKey){
   if(!saved.duplicate){const sent={id:saved.id,body:item.body,createdAt:saved.createdAt,fromMe:true,replyToId:item.replyToId??null};viewportState.current={mode:"bottom"};
    if(item.threadKey.startsWith("direct:"))setMessages(previous=>previous.some(m=>m.id===sent.id)?previous:mergeRecent(previous,[{...sent,read:false}]));
    else setGroupMessages(previous=>previous.some(m=>m.id===sent.id)?previous:mergeRecent(previous,[{...sent,senderName:me.name}]));}
   void refreshDispatch.current();
  }
  void refreshChats();
 },[me.id,me.name,refreshChats]);
 const outbox=useTextOutbox(me.id,sendQueuedText,confirmedQueuedText);
 const pendingForThread=outbox.items.filter(item=>item.threadKey===threadKey);
 const removeQueued=(item:TextIntent)=>{if(item.attempted&&!window.confirm("This message may already have been accepted. Removing it from the queue will not recall a sent message. Continue?"))return;outbox.cancel(item.intentId)};
 const queueLabel=(item:TextIntent)=>item.status==="sending"?"Sending…":item.status==="queued"?(outbox.online?"Queued":"Waiting for connection"):item.status==="uncertain"?"Not confirmed — safe to retry":"Couldn’t send";
 useEffect(()=>{if(!outbox.items.length||outbox.durable)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue=""};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn)},[outbox.items.length,outbox.durable]);
 function mergeRecent<T extends {id:number;deleted?:boolean;revision?:string|null;read?:boolean}>(previous:T[],fresh:T[]):T[]{
  if(fresh.length===0)return previous;
  const viewport=messageViewport.current;
  if(viewport&&viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight<120&&!viewportState.current)viewportState.current={mode:"bottom"};
  const old=new Map(previous.map(item=>[item.id,item]));const ids=new Set(fresh.map(item=>item.id));
  return [...previous.filter(item=>!ids.has(item.id)),...fresh.map(item=>reconcileMessage(old.get(item.id),item))].sort((a,b)=>a.id-b.id);
 }
 async function loadHistory(){
  const earliest=activeMessages[0]?.id;
  if(!earliest||loadingHistory||historyComplete||!navigator.onLine)return;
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
 useEffect(()=>{
  if(!partnerId)return;
  let cancelled=false,busy=false;
  const refresh=async()=>{if(cancelled||busy||!navigator.onLine||document.visibilityState!=="visible")return;busy=true;try{const items=await getCallHistory(partnerId);if(!cancelled)setThreadCallHistory({partnerId,items})}catch{}finally{busy=false}};
  void refresh();const timer=setInterval(refresh,8000);
  events?.addEventListener("call",refresh);events?.addEventListener("incoming-call",refresh);events?.addEventListener("ready",refresh);window.addEventListener("online",refresh);window.addEventListener("chat-call-history-changed",refresh);document.addEventListener("visibilitychange",refresh);
  return()=>{cancelled=true;clearInterval(timer);events?.removeEventListener("call",refresh);events?.removeEventListener("incoming-call",refresh);events?.removeEventListener("ready",refresh);window.removeEventListener("online",refresh);window.removeEventListener("chat-call-history-changed",refresh);document.removeEventListener("visibilitychange",refresh)};
 },[partnerId,events]);
 const query=searchTerm.trim().toLowerCase();
 const [favoriteIds,setFavoriteIds]=useState<string[]>([]);
 async function refreshFavorites(){try{setFavoriteIds(await getFavoriteContactIds(me.id))}catch{}}
 useEffect(()=>{let alive=true;getFavoriteContactIds(me.id).then(ids=>{if(alive)setFavoriteIds(ids)}).catch(()=>{});return()=>{alive=false}},[me.id]);
 const visibleChats=chats.filter(person=>(chatFilter!=="favorites"||favoriteIds.includes(person.id))&&(chatFilter!=="unread"||!!person.unreadCount)&&(!query||person.name.toLowerCase().includes(query)));
 const visibleGroups=groups.filter(group=>!query||group.name.toLowerCase().includes(query));
 useEffect(()=>{void refreshChats();const saved=localStorage.getItem("chat-theme");if(saved==="dark"||saved==="light")setTheme(saved)},[refreshChats]);
 useEffect(()=>{if(dashboard==="calls")void refreshCallHistory();if(dashboard==="updates")void refreshStatuses()},[dashboard,refreshCallHistory,refreshStatuses]);
 useEffect(()=>{
  if(dashboard!=="calls")return;
  const refresh=()=>{if(navigator.onLine&&document.visibilityState==="visible")void refreshCallHistory()};
  events?.addEventListener("call",refresh);events?.addEventListener("incoming-call",refresh);window.addEventListener("chat-call-history-changed",refresh);
  const timer=setInterval(refresh,8000);
  return()=>{clearInterval(timer);events?.removeEventListener("call",refresh);events?.removeEventListener("incoming-call",refresh);window.removeEventListener("chat-call-history-changed",refresh)};
 },[dashboard,events,refreshCallHistory]);

 useEffect(()=>{
  const update=()=>{if(navigator.onLine&&document.visibilityState==="visible")void heartbeat().catch(()=>{})};
  update();const timer=setInterval(update,25000);
  document.addEventListener("visibilitychange",update);
  return()=>{clearInterval(timer);document.removeEventListener("visibilitychange",update)};
 },[]);
 useEffect(()=>{
  if(!partnerId)return;
  let cancelled=false;let busy=false;let controller:AbortController|undefined;let expiry:ReturnType<typeof setTimeout>|undefined;
  const check=async()=>{
   if(cancelled||busy||!navigator.onLine||document.visibilityState!=="visible")return;
   busy=true;controller=new AbortController();const started=Date.now();
   try{
    const value=await chatView<{online:boolean;lastSeen:string|null;activity:ActivityKind|null;activityExpiresInMs:number}>(me.id,{view:"peer",partnerId},controller);
    if(!cancelled&&navigator.onLine){setPresence({online:value.online,lastSeen:value.lastSeen});clearTimeout(expiry);const remaining=Math.max(0,Math.min(6000,value.activityExpiresInMs)-(Date.now()-started));setPeerActivity(remaining>0?value.activity:null);if(value.activity&&remaining>0)expiry=setTimeout(()=>setPeerActivity(null),remaining);}
   }catch{}finally{busy=false}
  };
  void check();const timer=setInterval(check,2500);
  document.addEventListener("visibilitychange",check);
  const offline=()=>{clearTimeout(expiry);setPeerActivity(null);setPresence({online:false,lastSeen:null});};
  window.addEventListener("offline",offline);window.addEventListener("online",check);
  return()=>{cancelled=true;controller?.abort();clearTimeout(expiry);clearInterval(timer);document.removeEventListener("visibilitychange",check);window.removeEventListener("online",check);window.removeEventListener("offline",offline)};
 },[partnerId,me.id]);
 // Read receipts are acknowledgments of actually visible incoming messages,
 // not a side effect of loading the conversation or its entire unread history.
 useEffect(()=>{
  if(!partnerId||!threadKey)return;
  const selection=threadSelection.current;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const viewport=messageViewport.current;if(!viewport)return;
  const flush=async()=>{
   if(restoredCache.current||!navigator.onLine||document.visibilityState!=="visible"||selectedThread.current!==threadKey||threadSelection.current!==selection||(notificationDashboard&&window.matchMedia("(max-width:720px)").matches))return;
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
 },[me.id,partnerId,threadKey,messages,refreshChats,notificationDashboard,outbox.online]);
 // Reconcile edited/deleted rows from older pages in bounded batches, without
 // repeatedly loading entire conversations or invalidating the fast latest page.
 useEffect(()=>{
  if(!threadKey)return;
  const selection=threadSelection.current;let cursor=0,busy=false,controller:AbortController|undefined;
  const check=async()=>{
   if(busy||!navigator.onLine||document.visibilityState!=="visible"||selectedThread.current!==threadKey||threadSelection.current!==selection)return;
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
 const {noteTyping,noteRecording}=usePeerActivity(me.id,partnerId,threadKey);
 useEffect(()=>{refreshDispatch.current=refreshMessages;void refreshMessages()},[refreshMessages]);
 useEffect(()=>()=>{cancelRefresh(threadFlight);cancelRefresh(inboxFlight);selectedThread.current="";threadSelection.current++;conversationMemory.current.clear();draftMemory.current.clear()},[]);
 useLayoutEffect(()=>{
  const viewport=messageViewport.current;
  const intent=viewportState.current;
  if(!viewport||!intent)return;
  if(intent.mode==="preserve")viewport.scrollTop=(intent.top??0)+viewport.scrollHeight-(intent.height??0);
  else viewport.scrollTop=viewport.scrollHeight;
  viewportState.current=null;
 },[messages,groupMessages,outbox.items,threadKey]);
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
 function send(e:FormEvent){
  e.preventDefault();const text=draft.trim();
  if(!threadKey||selectedThread.current!==threadKey||!text)return;
  try{if(!outbox.enqueue({threadKey,body:text,replyToId:replyTo?.id})){setNotice("The message queue is not ready or is full. Try again without losing your draft.");return}}catch{setNotice("Could not queue your message. Your draft is still here.");return}
  draftMemory.current.delete(threadKey);noteTyping(threadKey,false);setDraft("");setReplyTo(null);viewportState.current={mode:"bottom"};
 }
 async function uploadToCloud(file:File,mimeType=file.type,attachment=false){if(file.size>MAX_ATTACHMENT_BYTES||file.size<1)throw new Error("Choose a nonempty file under 25 MB.");const signed=await fetch("/api/uploads/signature",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(attachment?{mimeType,purpose:"attachment",name:file.name,size:file.size}:{mimeType})});const config=await signed.json();if(!signed.ok)throw new Error(config.error||"Media storage is unavailable.");const data=new FormData();data.append("file",file);data.append("api_key",config.apiKey);data.append("timestamp",String(config.timestamp));data.append("folder",config.folder);data.append("signature",config.signature);if(config.allowedFormats)data.append("allowed_formats",config.allowedFormats);const uploaded=await fetch(`https://api.cloudinary.com/v1_1/${config.cloudName}/${config.resourceType}/upload`,{method:"POST",body:data});const result=await uploaded.json();if(!uploaded.ok)throw new Error(result.error?.message||"Upload failed.");if(typeof result.secure_url!=="string")throw new Error("Media storage didn’t return an upload URL. Try again.");return result.secure_url}
 async function sendRecordedVoice(file:File,scopeKey:string){
  if(!navigator.onLine)throw Error("Connect to the internet to send this voice note. Your preview is still here.");
  const selection=threadSelection.current;
  if(scopeKey!==threadKey||selectedThread.current!==scopeKey)throw Error("Conversation changed. Start a new recording.");
  const mime=file.type.split(";")[0];
  setUploading(true);
  try{
   const url=await uploadToCloud(file,mime,true);
   if(selectedThread.current!==scopeKey||threadSelection.current!==selection)throw Error("Conversation changed. Recording was not sent.");
   const result=await sendAttachment({accountId:me.id,recipientId:partnerId,groupId,url,mimeType:mime,name:file.name,size:file.size});
   if(!result.ok)throw Error(result.error||"Could not send voice note.");
   if(selectedThread.current===scopeKey&&threadSelection.current===selection){void refreshMessages();setNotice("Voice note sent.")}
   void refreshChats();
  }finally{setUploading(false)}
 }
 async function sendChosenAttachment(file:File){if(!active&&!activeGroup){setNotice("Open a conversation first.");return false}if(!outbox.online||uploading)return false;const recipientId=active?.id,groupId=activeGroup?.id;setUploading(true);try{const policy=attachmentFilePolicy(file.type,file.name,file.size);if(!policy)throw new Error("Choose a supported photo, video, audio, PDF, Office document, TXT or CSV under 25 MB.");const url=await uploadToCloud(file,policy.mimeType,true);const r=await sendAttachment({accountId:me.id,recipientId,groupId,url,mimeType:policy.mimeType,name:file.name,size:file.size});if(!r.ok)throw new Error(r.error||"Could not send attachment.");await refreshMessages();await refreshChats();setNotice("Attachment sent.");return true}catch(err){setNotice(err instanceof Error?err.message:"Upload failed.");return false}finally{setUploading(false)}}
 async function handleAttachment(e:React.ChangeEvent<HTMLInputElement>){const file=e.target.files?.[0];e.target.value="";if(file)await sendChosenAttachment(file)}
 async function signOutFromMenu(){if(outbox.items.length&&!window.confirm("Sign out and clear pending texts on this device? Messages already accepted by the server are not recalled."))return;await outbox.clearForSignOut();conversationMemory.current.clear();draftMemory.current.clear();try{await clearDeviceNotifications(me.id)}catch{}await authClient.signOut({fetchOptions:{onSuccess:()=>{window.location.href="/sign-in"}}})}
 async function markAllRead(){if(markingAll||!outbox.online||!unreadTotal)return;if(!window.confirm("Mark all received messages in your direct chats as read? This sends read receipts."))return;setMarkingAll(true);try{const result=await markAllDirectChatsRead(me.id);if(!result.ok)throw Error(result.error);await refreshChats();await refreshMessages();setNotice("All direct chats marked as read.")}catch(err){setNotice(err instanceof Error?err.message:"Could not mark chats as read.")}finally{setMarkingAll(false)}}
 function queueBroadcast(ids:string[],body:string){const queued:string[]=[];const plan=broadcastPlan(ids,body,new Set(chats.map(p=>p.id)),outbox.items.length);if(!outbox.ready||!plan)return {queued,error:"Check recipients, text or queue capacity."};for(const id of plan.ids){if(outbox.enqueue({threadKey:"direct:"+id,body:plan.body}))queued.push(id)}if(queued.length)setNotice("Broadcast queued to "+queued.length+" "+(queued.length===1?"chat":"chats")+". Check the queue for delivery status.");return {queued,error:queued.length!==ids.length?"Some messages couldn't be queued. Check recipients or queue capacity.":undefined}}


 function manageActiveGroup(){if(!outbox.online){setNotice("Connect to manage group members.");return}if(activeGroup?.role==="admin")setPicker({mode:"members",groupId:activeGroup.id});else setNotice("Only group administrators can add members.")}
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
 function newGroup(){if(!outbox.online){setNotice("Connect to create a group.");return}setPicker({mode:"create"})}
 function newStatus(mode:StatusMode){openDashboard("updates");setStatusNotice("");setStatusComposer(mode)}
 function onStatusPosted(status:PublishedStatus){statusRequest.current++;setStatusFeedError(false);setStatuses(previous=>[status,...previous.filter(item=>item.id!==status.id)]);setStatusComposer(null);setStatusNotice("Status posted for 24 hours.")}

 function startReply(m:{id:number;body:string}){setReplyTo({id:m.id,body:stickerId(m.body)?"Sticker":isVoiceFilename(m.body)?"Voice message":m.body})}
 async function copyMessage(body:string){try{await navigator.clipboard.writeText(body);setNotice("Message copied.")}catch{setNotice("Couldn’t copy automatically. Select the message text and copy it.")}}
 async function messageAction(m:Message|GroupMessage,action:"reply"|"copy"|"forward"|"edit"|"delete"|"like",value?:string):Promise<boolean>{
  const selection=threadSelection.current,key=threadKey;
  const stillCurrent=()=>selectedThread.current===key&&threadSelection.current===selection;
  if(!stillCurrent()||m.deleted)return false;
  try{
   if(action==="reply"){startReply(m);composerInput.current?.focus();return true}
   if(action==="copy"){await copyMessage(m.body);return true}
   if(action==="forward"){setPicker({mode:"forward",messageId:m.id});return true}
   if(action==="edit"){
    if(!m.fromMe||!value?.trim())return false;
    const result=await editMessage(m.id,value);if(!result.ok){if(stillCurrent())setNotice(result.error);return false}
    if(stillCurrent()){const apply=<T extends Message|GroupMessage>(rows:T[])=>rows.map(item=>item.id===m.id?reconcileMessage(item,{...item,body:result.body,edited:true,revision:result.revision}):item);setMessages(apply);setGroupMessages(apply);clearSearch()}
   }else if(action==="delete"){
    if(!m.fromMe)return false;
    const result=await deleteMessage(m.id);if(!result.ok){if(stillCurrent())setNotice(result.error);return false}
    if(stillCurrent()){const apply=<T extends Message|GroupMessage>(rows:T[])=>rows.map(item=>item.id===m.id?deletedPlaceholder({...item,deleted:true,revision:result.revision}):item);setMessages(apply);setGroupMessages(apply);setReplyTo(current=>current?.id===m.id?null:current);clearSearch()}
   }else{
    const emoji=value||"❤️";const result=await toggleReaction(m.id,emoji);if(!result.ok){if(stillCurrent())setNotice(result.error||"Could not react");return false}
    if(stillCurrent()){
     const apply=<T extends Message|GroupMessage>(rows:T[])=>rows.map(item=>{
      if(item.id!==m.id||item.deleted)return item;
      const old=item.reactions??[];const existing=old.some(r=>r.userId===me.id&&r.emoji===emoji);
      return {...item,reactions:existing?old.filter(r=>r.userId!==me.id||r.emoji!==emoji):[...old,{userId:me.id,emoji}]}
     });setMessages(apply);setGroupMessages(apply);
    }
   }
   if(stillCurrent())void refreshMessages();void refreshChats();return true;
  }catch{if(stillCurrent())setNotice("Couldn’t update this message. Try again.");return false}
 }
 function selectThread(next:string){
  if(selectedThread.current===next)return false;
  const prior=selectedThread.current;
  if(prior&&prior===threadKey){rememberConversation(conversationMemory.current,prior,{direct:messages,group:groupMessages,historyComplete});if(draft.trim()||replyTo)draftMemory.current.set(prior,{text:draft,reply:replyTo});else draftMemory.current.delete(prior)}
  selectedThread.current=next;threadSelection.current++;
  cancelRefresh(threadFlight);receiptInFlight.current.clear();searchOpen.current=false;clearSearch();setMessageMenu(null);setPicker(null);
  const cached=next&&!navigator.onLine?conversationMemory.current.get(next):undefined;restoredCache.current=!!cached;
  setMessages(cached?.direct??[]);setGroupMessages(cached?.group??[]);const savedDraft=draftMemory.current.get(next);setDraft(savedDraft?.text??"");setReplyTo(savedDraft?.reply??null);
  setShowMessageSearch(false);setShowSafety(false);setEmojiOpen(false);setStickerOpen(false);
  setPresence({online:false,lastSeen:null});setPeerActivity(null);
  setHistoryComplete(cached?.historyComplete??false);setLoadingHistory(false);setThreadError(false);setLoadingThread(!!next&&navigator.onLine);
  viewportState.current={mode:"bottom"};return true;
 }
 function sendSticker(id:StickerId){if(!threadKey||selectedThread.current!==threadKey)return;try{if(outbox.enqueue({threadKey,body:stickerMessage(id),replyToId:replyTo?.id})){setStickerOpen(false);setReplyTo(null);viewportState.current={mode:"bottom"}}else setNotice("Queue is full or not ready.")}catch{setNotice("Could not queue sticker. Try again.")}}
 function insertEmoji(emoji:string){
  const field=composerInput.current;if(!field)return;
  const start=field.selectionStart??draft.length,end=field.selectionEnd??start;
  const value=draft.slice(0,start)+emoji+draft.slice(end);if(value.length>4000)return;
  setDraft(value);noteTyping(threadKey,!!value.trim());setEmojiOpen(false);requestAnimationFrame(()=>{if(document.activeElement!==field)field.focus();field.setSelectionRange(start+emoji.length,start+emoji.length)});
 }
 function closeConversation(){setBusinessPartner(null);setNotificationDashboard(false);selectThread("");setActive(null);setActiveGroup(null)}
 function openPerson(p:Person){setBusinessPartner(null);setNotificationDashboard(false);if(selectThread("direct:"+p.id)){setActive(p);setActiveGroup(null)}}
 function openGroup(g:Group){setBusinessPartner(null);setNotificationDashboard(false);if(selectThread("group:"+g.id)){setActive(null);setActiveGroup(g)}}
 function openDashboard(view:typeof dashboard){setDashboard(view);setSearchTerm("");setShowQuickAdd(false);closeConversation()}
 const notificationRouteRef=useRef<(value:string)=>void>(()=>{});
 const notificationOpenRef=useRef({openPerson,openGroup});notificationOpenRef.current={openPerson,openGroup};
 notificationRouteRef.current=(value:string)=>{
  const url=new URL(value,location.origin);if(url.origin!==location.origin)return;
  const view=url.searchParams.get("notifications");if(view!=="chats"&&view!=="calls")return;
  setDashboard(view);setNotificationDashboard(true);
  const info=new URLSearchParams(url.hash.slice(1));const accountId=info.get("notifyAccount"),messageId=Number(info.get("notifyMessage"));
  if(accountId===me.id&&info.get("notifyFailed")==="1"){setNotice("Notification action could not be completed. Open the chat to try again.");return}
  if(view!=="chats"||accountId!==me.id||!Number.isInteger(messageId)||messageId<1||messageId>2147483647)return;
  const selection=threadSelection.current;
  void fetch("/api/push/action",{method:"POST",credentials:"same-origin",headers:{"Content-Type":"application/json"},body:JSON.stringify({accountId,messageId,action:"reply"})}).then(async response=>{
   if(!response.ok)throw Error("Conversation unavailable");const result=await response.json() as {person?:Person;group?:Group};
   if(threadSelection.current!==selection)return;
   if(result.person)notificationOpenRef.current.openPerson(result.person);else if(result.group)notificationOpenRef.current.openGroup(result.group);else return;
   if(info.get("notifyReply")==="1")requestAnimationFrame(()=>composerInput.current?.focus());
  }).catch(()=>setNotice("Could not open that notification. Select the conversation from Chats."));
 };
 useEffect(()=>{
  const url=new URL(location.href);if(url.searchParams.has("notifications")){notificationRouteRef.current(url.href);url.searchParams.delete("notifications");if(new URLSearchParams(url.hash.slice(1)).has("notifyAccount"))url.hash="";history.replaceState(history.state,"",url.pathname+url.search+url.hash)}
  const onRoute=(event:MessageEvent)=>{
   if(event.data?.type==="chat73-notification-route"&&typeof event.data.route==="string")notificationRouteRef.current(event.data.route);
   else if(event.data?.accountId===me.id&&event.data.type==="chat73-notification-updated")void refreshChats();
   else if(event.data?.accountId===me.id&&event.data.type==="chat73-notification-error")setNotice("Notification action could not be completed. Open the chat to try again.");
  };
  navigator.serviceWorker?.addEventListener("message",onRoute);return()=>navigator.serviceWorker?.removeEventListener("message",onRoute);
 },[me.id,refreshChats]);
 return <main ref={workspaceRef} className={"shell "+(theme==="dark"?"theme-dark":"")+" dashboard-shell chat-workspace"+(notificationDashboard?" notification-dashboard":"")}>
 <aside className="sidebar">
  <header className="side-head dashboard-head">
   <div className="workspace-brand"><span className="workspace-mark" aria-hidden="true"><MessageCircle size={21}/></span><div><div className="brand">Chat<span>73</span></div><small>{me.name}</small></div></div>
   <div className="head-actions">
    <button className="icon-btn" onClick={()=>{const next=theme==="light"?"dark":"light";setTheme(next);localStorage.setItem("chat-theme",next)}} title="Toggle colour theme" aria-label="Toggle theme">{theme==="light"?<Moon size={18}/>:<Sun size={18}/>}</button>
    <button className="icon-btn" onClick={enableNotifications} disabled={pushBusy} aria-pressed={pushEnabled} title={pushEnabled?"Disable notifications on this device":"Enable notifications on this device"} aria-label={pushEnabled?"Disable notifications on this device":"Enable notifications on this device"}><Bell size={18} color={pushEnabled?"#16a34a":undefined}/></button>
    <InboxMenu onNewGroup={newGroup} onBroadcast={()=>setBroadcastOpen(true)} onMarkRead={()=>void markAllRead()} onSignOut={()=>void signOutFromMenu()} canMarkRead={outbox.online&&!markingAll&&unreadTotal>0}/>
   </div>
  </header>
  <div className="dashboard-nav" role="navigation" aria-label="Main dashboard">
   <button data-tab-icon="chat" className={dashboard==="chats"?"active":""} aria-current={dashboard==="chats"?"page":undefined} onClick={()=>openDashboard("chats")}><MessageCircle/><span>Chats</span>{unreadTotal>0?<i className="nav-unread" aria-label={`${unreadTotal} unread messages`}>{unreadTotal>99?"99+":unreadTotal}</i>:null}</button>
   <button data-tab-icon="status" className={dashboard==="updates"?"active":""} aria-current={dashboard==="updates"?"page":undefined} onClick={()=>openDashboard("updates")}><CircleDot aria-hidden="true"/><span>Status</span></button>
   <button data-tab-icon="voice" className={dashboard==="calls"?"active":""} aria-current={dashboard==="calls"?"page":undefined} onClick={()=>openDashboard("calls")}><Phone/><span>Calls</span></button>
   <button data-tab-icon="contacts" className={dashboard==="contacts"?"active":""} aria-current={dashboard==="contacts"?"page":undefined} onClick={()=>openDashboard("contacts")}><Users/><span>Contacts</span></button>
   <button data-tab-icon="groups" className={dashboard==="communities"?"active":""} aria-current={dashboard==="communities"?"page":undefined} onClick={()=>openDashboard("communities")}><UsersRound/><span>Communities</span></button>
  </div>
  <div className="dashboard-content">
  {!outbox.online?<div className="offline-banner" role="status"><b>Offline</b><span>Read conversations opened in this session and queue texts.</span></div>:null}
  <button className="outbox-toggle" type="button" aria-expanded={showOutbox} onClick={()=>setShowOutbox(v=>!v)}><span>Offline queue</span><b>{outbox.items.length}</b></button>
  {showOutbox?<div className="outbox-panel"><label className="outbox-preference"><input type="checkbox" checked={outbox.durable} disabled={!outbox.ready} onChange={e=>{if(!e.target.checked&&!window.confirm("Turn off on-device storage and clear saved pending messages in all tabs? Sent messages stay sent."))return;void outbox.setDurable(e.target.checked)}}/><span>Save pending texts on this device</span></label><small>{outbox.durable?"Pending text is stored in this browser until sent or cleared. Turning this off clears saved pending texts in all tabs. Use only on a personal device.":"Keep this app open to retain pending texts. Enable storage only on your personal device."}</small>{outbox.storageError?<p role="alert">{outbox.storageError}</p>:null}{!outbox.items.length?<p>No pending messages.</p>:outbox.items.map(item=><div className="outbox-row" key={item.intentId}><b>{item.threadKey.startsWith("direct:")?chats.find(p=>"direct:"+p.id===item.threadKey)?.name||"Direct chat":groups.find(g=>"group:"+g.id===item.threadKey)?.name||"Group chat"}</b><p>{stickerId(item.body)?"Sticker":item.body.slice(0,160)}</p><small className="queue-status">{item.status==="queued"||item.status==="sending"?<Clock3 size={12} aria-hidden="true"/>:null}{queueLabel(item)}</small>{item.error?<small>{item.error}</small>:null}<div>{item.status==="failed"||item.status==="uncertain"?<button type="button" onClick={()=>outbox.retry(item.intentId)}>Retry</button>:null}{item.status!=="sending"?<button type="button" onClick={()=>removeQueued(item)}>Remove</button>:null}</div></div>)}</div>:null}{notificationDashboard&&(active||activeGroup)?<button type="button" className="resume-thread" onClick={()=>setNotificationDashboard(false)}>← Return to conversation</button>:null}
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
    {chatFilter==="all"?<ChatAssistant key={me.id}/>:null}
    <form className="dashboard-search" onSubmit={e=>{e.preventDefault();setDashboard("contacts");void runSearch(e as unknown as FormEvent)}}><Search/><input aria-label="Find chats or people" placeholder="Find a chat or search for someone" value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}/></form>
    <div className="filter-pills"><button type="button" className={chatFilter==="all"?"selected":""} onClick={()=>setChatFilter("all")}>All chats</button><button type="button" className={chatFilter==="unread"?"selected":""} onClick={()=>setChatFilter("unread")}>Unread</button><button type="button" className={chatFilter==="groups"?"selected":""} onClick={()=>setChatFilter("groups")}>Groups</button><button type="button" className={chatFilter==="favorites"?"selected":""} onClick={()=>{setChatFilter("favorites");void refreshFavorites()}}>Favorites</button></div>
    <div className="section-label conversation-list-label"><span>{chatFilter==="groups"?"GROUPS":chatFilter==="unread"?"UNREAD CONVERSATIONS":chatFilter==="favorites"?"FAVORITES":"CONVERSATIONS"}</span><span>{chatFilter==="groups"?visibleGroups.length:visibleChats.length}</span></div>
    <div className="people dashboard-people" aria-busy={loadingInbox}>{loadingInbox?<p className="empty" role="status">Loading conversations…</p>:inboxError?<p className="empty" role="status">Couldn’t refresh conversations. <button type="button" onClick={()=>void refreshChats()}>Try again</button></p>:null}{chatFilter==="groups"?visibleGroups.map(g=><button key={g.id} className="person" onClick={()=>openGroup(g)}><span className="avatar group-avatar"><UsersRound/></span><span className="person-copy"><b>{g.name}</b><small>{g.description||"Group conversation"}</small></span></button>):visibleChats.map(p=><button key={p.id} className={"person "+(active?.id===p.id?"selected":"")} onClick={()=>openPerson(p)}>{p.image?<img className="avatar avatar-image" src={p.image} alt=""/>:<span className="avatar">{p.name.slice(0,1).toUpperCase()}</span>}<span className="person-copy"><b>{p.name}</b><small>{p.lastBody?(stickerId(p.lastBody)?"Sticker":isVoiceFilename(p.lastBody)?"Voice message":p.lastBody):"Start a conversation"}</small></span><span className="person-meta">{p.lastAt?<time dateTime={new Date(p.lastAt).toISOString()}>{new Date(p.lastAt).toDateString()===new Date().toDateString()?shortTime(p.lastAt):new Date(p.lastAt).toLocaleDateString(undefined,{month:"short",day:"numeric"})}</time>:null}{p.unreadCount?<i className="unread-count" aria-label={p.unreadCount+" unread messages"}>{p.unreadCount}</i>:null}</span></button>)}{!loadingInbox&&!inboxError&&chatFilter==="groups"&&!visibleGroups.length?<p className="empty">No groups yet. Use + to create one.</p>:!loadingInbox&&!inboxError&&chatFilter!=="groups"&&!visibleChats.length?<div className="inbox-empty"><span className="inbox-empty-icon"><MessageCircle size={21}/></span><b>{chatFilter==="unread"?"All caught up":"Your inbox starts here"}</b><p>{chatFilter==="unread"?"No unread conversations.":chatFilter==="favorites"?"Open a contact profile to add a favorite.":"Find someone and send your first message."}</p>{chatFilter==="all"?<button type="button" onClick={()=>openDashboard("contacts")}>Find people <ArrowUpRight size={14}/></button>:null}</div>:null}</div>
   </>:null}
   {dashboard==="updates"?<>
    <div className="feature-card update-card"><div className="feature-icon blue"><CircleDot/></div><div><b>Share a moment</b><small>Share text, photos or videos in Updates for 24 hours.</small></div><button data-action-icon="status" onClick={()=>newStatus("text")}><MessageCircle size={16} aria-hidden="true"/> Text</button><button data-action-icon="status" onClick={()=>newStatus("media")} aria-label="Add photo or video" title="Add photo or video"><ImageIcon aria-hidden="true"/></button></div>
    {statusNotice?<p className="empty" role="status">{statusNotice}</p>:null}
    {statusFeedError?<p className="empty" role="status">Couldn’t load updates. <button type="button" onClick={()=>void refreshStatuses()}>Try again</button></p>:null}
    <div className="section-label">RECENT UPDATES · 24 HOURS</div>
    <div className="people dashboard-people">{statuses.map(s=><button key={s.id} className="person update-person" onClick={()=>setViewingStatus(s)}><StatusPreview status={s}/><span className="person-copy"><b>{s.own?"My status":s.name}</b><small>{s.text||(s.mediaUrl?(s.mediaType?.startsWith("video")?"Video status":"Photo status"):"Text status")}</small></span><small className="update-time">{new Date(s.createdAt).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</small></button>)}{!statuses.length&&!statusFeedError&&<p className="empty">No updates yet. Be the first to share one.</p>}</div>
   </>:null}
   {dashboard==="calls"?<>
    <div className="feature-card call-card-intro"><div className="feature-icon red"><PhoneCall/></div><div><b>Stay connected</b><small>Voice and video calls with your contacts.</small></div></div>
    <div className="section-label">RECENT CALLS</div>
    <div className="call-history-list">{callHistory.map(item=><div className="call-history-item" key={item.id}><span className={"call-direction "+(item.status==="missed"||item.status==="rejected"?"missed":"")}>{item.status==="missed"||item.status==="rejected"?<PhoneMissed size={18}/>:item.direction==="outgoing"?<ArrowUpRight size={18}/>:<ArrowDownLeft size={18}/>}</span><div className="call-history-copy"><b>{item.partnerName}</b><small>{historyLabel(item).kind} · {historyLabel(item).status} · {new Date(item.createdAt).toLocaleString()}{answeredDuration(item)!==null?" · Answered for "+answeredDuration(item):""}</small></div><button data-action-icon={item.kind==="video"?"video":"voice"} title={(item.kind==="video"?"Video call ":"Voice call ")+item.partnerName} aria-label={(item.kind==="video"?"Video call ":"Voice call ")+item.partnerName} onClick={()=>callActions.current?.start({id:item.partnerId,name:item.partnerName},item.kind==="video"?"video":"audio")}>{item.kind==="video"?<Video size={17} aria-hidden="true"/>:<Phone size={17} aria-hidden="true"/>}</button></div>)}{!callHistory.length?<p className="empty">Your recent calls will appear here.</p>:null}</div>
    <div className="section-label">START A CALL</div>
    {chats.map(p=><div className="person call-person" key={p.id}>{p.image?<img className="avatar avatar-image" src={p.image} alt=""/>:<span className="avatar">{p.name.slice(0,1).toUpperCase()}</span>}<span className="person-copy"><b>{p.name}</b><small>Choose a call type</small></span><button data-action-icon="voice" title={"Voice call "+p.name} aria-label={"Voice call "+p.name} onClick={()=>callActions.current?.start(p,"audio")}><Phone size={17}/></button><button data-action-icon="video" title={"Video call "+p.name} aria-label={"Video call "+p.name} onClick={()=>callActions.current?.start(p,"video")}><Video size={17}/></button></div>)}
   </>:null}
   {dashboard==="contacts"?<>
    <form className="dashboard-search" onSubmit={runSearch}><Search/><input placeholder="Find people by name or phone" value={searchTerm} onChange={e=>setSearchTerm(e.target.value)}/><button aria-label="Search people"><Search size={17}/></button></form>
    <form className="add contact-add" onSubmit={add}><PhoneNumberInput value={phone} onChange={setPhone} label="Find contact by phone" allowLegacy/><button aria-label="Add contact"><Plus/></button></form>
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
 <section className="conversation">{active||activeGroup?<><header className="chat-head"><button className="mobile-back" type="button" onClick={closeConversation} aria-label="Back to conversations"><ArrowLeft size={21}/></button>{active?.image?<img className="avatar avatar-image" src={active.image} alt=""/>:<span className="avatar">{(active?.name||activeGroup?.name||"#").slice(0,1).toUpperCase()}</span>}<div className="chat-title">{active?<ContactProfileControl key={active.id} accountId={me.id} partnerId={active.id} name={active.name} image={active.image} onAdded={()=>{void refreshChats()}} onPreference={()=>void refreshFavorites()} onBlock={()=>void safetyAction("block")}/>:<b>{activeGroup?.name}</b>}<small role="status" className={active&&(peerActivity||presence.online)?"live-presence":undefined}>{active?(peerActivity?<span className="peer-activity">{peerActivity==="recording"?<Mic size={12} aria-hidden="true"/>:null}{peerActivity==="recording"?"Recording voice message":"Typing"}<span className="activity-dots" aria-hidden="true"><i/><i/><i/></span></span>:presence.online?"Online":presence.lastSeen?"Last seen "+new Date(presence.lastSeen).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):"Offline"):"Group conversation"}</small></div>{active?<div ref={setCallHeaderTarget} className="conversation-call-slot"/>:activeGroup?.role==="admin"?<button type="button" className="group-add-members" aria-label="Add group members" title="Add group members" onClick={manageActiveGroup} disabled={!outbox.online}><Users size={17}/><Plus size={13}/><span>Add members</span></button>:null}
 <button type="button" className="thread-action" aria-label="Search messages" aria-expanded={showMessageSearch} onClick={toggleSearch}><Search size={19}/></button>
 <div className="thread-menu-wrap"><button type="button" className="thread-action" aria-label="Conversation options" aria-expanded={showSafety} onClick={()=>setShowSafety(!showSafety)}><Ellipsis size={22}/></button>{showSafety?<div className="thread-menu" onKeyDown={e=>{if(e.key==="Escape")setShowSafety(false)}}>{activeGroup?<button disabled={activeGroup.role!=="admin"||!outbox.online} onClick={()=>{setShowSafety(false);manageActiveGroup()}}>Manage members</button>:<><button type="button" onClick={()=>{setShowSafety(false);setBusinessPartner(active?.id??null)}}>Business tools</button><button onClick={()=>{setShowSafety(false);void safetyAction("report")}}>Report contact</button><button onClick={()=>{setShowSafety(false);void safetyAction("block")}}>Block contact</button></>}</div>:null}</div></header>
 {!outbox.online?<div className="offline-banner thread-offline" role="status"><span>Offline • Texts will send when you reconnect.</span><button type="button" onClick={()=>{setDashboard("chats");setShowOutbox(true);setNotificationDashboard(true)}}>Queue ({outbox.items.length})</button></div>:null}
 {showMessageSearch?<form className="message-search" onSubmit={runMessageSearch}><input autoFocus aria-label="Search this conversation" placeholder="Search this conversation" value={messageSearch} onChange={e=>{searchSequence.current++;setMessageSearch(e.target.value);setMessageResults([]);setSearchBusy(false);setSearchPerformed(false)}} minLength={2}/><button disabled={searchBusy}>{searchBusy?"Searching…":"Search"}</button><button type="button" onClick={clearSearch}>Clear</button></form>:null}{showMessageSearch&&searchPerformed&&!messageResults.length?<p role="status" className="empty">No matching messages.</p>:null}{showMessageSearch&&messageResults.length?<div className="message-search-results">{messageResults.map(result=><button key={result.id} onClick={()=>setNotice("Message from "+new Date(result.createdAt).toLocaleString()+": "+(stickerId(result.body)?"Sticker":isVoiceFilename(result.body)?"Voice message":result.body))}><b>{stickerId(result.body)?"Sticker":isVoiceFilename(result.body)?"Voice message":result.body}</b><small>{new Date(result.createdAt).toLocaleString()}</small></button>)}</div>:null}<div className="messages" ref={messageViewport} role="region" aria-label="Conversation messages" aria-busy={loadingThread}>{activeMessages.length>=80&&!historyComplete?<button type="button" className="history-more" onClick={loadHistory} disabled={loadingHistory||!outbox.online}>{loadingHistory?"Loading…":"Load earlier messages"}</button>:null}{active?directTimeline.map(entry=>entry.type==="call"?<CallHistoryCard key={"call-"+entry.value.id} item={entry.value} disabled={!outbox.online} onCallback={()=>callActions.current?.start({id:entry.value.partnerId,name:entry.value.partnerName},entry.value.kind==="video"?"video":"audio")}/>:((m)=><MessageBubble key={m.id} id={m.id} fromMe={m.fromMe} deleted={m.deleted} onOpen={()=>setMessageMenu(m.id)}>{!m.deleted&&m.attachmentUrl?<AttachmentViewer url={m.attachmentUrl} mimeType={m.attachmentType} name={m.attachmentName}/>:null}{!m.deleted&&m.replyToId?<small className="reply-reference">Reply to #{m.replyToId}</small>:null}{!m.deleted&&stickerId(m.body)?<StickerArtwork id={stickerId(m.body)!}/>:!(m.attachmentType?.startsWith("audio/")&&isVoiceFilename(m.body,m.attachmentName))&&!(m.attachmentUrl&&m.body===m.attachmentName)?m.body:null}{m.edited&&!m.deleted?<em className="edited-tag"> edited</em>:null}<small>{shortTime(m.createdAt)}{m.fromMe?<span className={"message-ticks "+(m.read?"seen":"")} aria-label={m.read?"Read":"Sent"} title={m.read?"Read":"Accepted by server"}>{m.read?"✓✓":"✓"}</span>:null}</small>{!m.deleted&&m.reactions?.length?<div className="reaction-row">{m.reactions.map((r,i)=><span key={i}>{r.emoji}</span>)}</div>:null}</MessageBubble>)(entry.value)):groupMessages.map(m=><MessageBubble key={m.id} id={m.id} fromMe={m.fromMe} deleted={m.deleted} onOpen={()=>setMessageMenu(m.id)}><small className="sender-label">{m.fromMe?"You":m.senderName}</small>{!m.deleted&&m.attachmentUrl?<AttachmentViewer url={m.attachmentUrl} mimeType={m.attachmentType} name={m.attachmentName}/>:null}{!m.deleted&&stickerId(m.body)?<StickerArtwork id={stickerId(m.body)!}/>:!(m.attachmentType?.startsWith("audio/")&&isVoiceFilename(m.body,m.attachmentName))&&!(m.attachmentUrl&&m.body===m.attachmentName)?m.body:null}{m.edited&&!m.deleted?<em className="edited-tag"> edited</em>:null}<small>{shortTime(m.createdAt)}</small>{!m.deleted&&m.reactions?.length?<div className="reaction-row">{m.reactions.map((r,i)=><span key={i}>{r.emoji}</span>)}</div>:null}</MessageBubble>)}{threadError&&activeMessages.length>0?<button type="button" className="history-more" onClick={()=>void refreshMessages()}>Couldn’t refresh messages. Try again.</button>:null}{!activeMessages.length&&!directCalls.length?<div className="empty-center" role="status">{loadingThread?"Opening conversation…":threadError?<button className="history-more" type="button" onClick={()=>void refreshMessages()}>Couldn’t load messages. Try again.</button>:!outbox.online?"No loaded messages yet. Reconnect to load this chat.":"Say hello to start the conversation."}</div>:null}{pendingForThread.map(item=><div className="bubble mine pending queued-message" key={item.intentId}>{stickerId(item.body)?<StickerArtwork id={stickerId(item.body)!} size={108}/>:item.body}<small className="queue-status">{item.status==="queued"||item.status==="sending"?<Clock3 size={12} aria-hidden="true"/>:null}{queueLabel(item)}</small>{item.error?<small role="status">{item.error}</small>:null}<div className="queued-actions">{item.status==="failed"||item.status==="uncertain"?<button type="button" onClick={()=>outbox.retry(item.intentId)}>Retry</button>:null}{item.status!=="sending"?<button type="button" onClick={()=>removeQueued(item)}>Remove</button>:null}</div></div>)}</div>
 <form className="composer" onSubmit={send}>{replyTo?<div className="reply-preview"><span>Replying to message #{replyTo.id}: {replyTo.body.slice(0,70)}</span><button type="button" onClick={()=>setReplyTo(null)}>×</button></div>:null}<div className="composer-tools" role="group" aria-label="Message tools"><label className="attach-button" title="Attach photo, video, audio or document"><Paperclip size={20}/><input aria-label="Attach a file" type="file" accept={ATTACHMENT_ACCEPT} onChange={handleAttachment} disabled={!outbox.online||uploading} hidden/></label><CameraAttachment key={"camera:"+threadKey} disabled={!outbox.online||uploading} onSend={sendChosenAttachment}/><VoiceNoteComposer key={threadKey} scopeKey={threadKey} disabled={uploading} onSend={sendRecordedVoice} onRecordingChange={noteRecording}/><div className="emoji-control" onKeyDown={e=>{if(e.key==="Escape"){setEmojiOpen(false);composerInput.current?.focus()}}} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setEmojiOpen(false)}}><button type="button" className="emoji-trigger" aria-label="Add emoji" aria-expanded={emojiOpen} onClick={()=>{setStickerOpen(false);setEmojiOpen(v=>!v)}}><Smile size={20}/></button>{emojiOpen?<div className="emoji-popover" role="group" aria-label="Emoji picker"><strong>Quick emoji</strong><div>{PICKER_EMOJI.map(emoji=><button key={emoji} type="button" onClick={()=>insertEmoji(emoji)}>{emoji}</button>)}</div></div>:null}</div><div className="sticker-control" onKeyDown={e=>{if(e.key==="Escape")setStickerOpen(false)}}><button type="button" className="sticker-trigger" aria-label="Open stickers" title="Stickers" aria-expanded={stickerOpen} onClick={()=>{setEmojiOpen(false);setStickerOpen(v=>!v)}}><ImageIcon size={18}/></button>{stickerOpen?<div className="sticker-popover"><StickerPicker onSelect={sendSticker}/></div>:null}</div></div><textarea rows={1} className="composer-message" ref={composerInput} value={draft} onChange={e=>{setDraft(e.target.value);noteTyping(threadKey,!!e.target.value.trim())}} onBlur={()=>noteTyping(threadKey,false)} aria-label="Message" placeholder="Type a message" maxLength={4000} enterKeyHint="enter" onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia("(pointer:fine)").matches){e.preventDefault();e.currentTarget.form?.requestSubmit()}}}/><button disabled={!draft.trim()||uploading||!outbox.ready} aria-label="Send message" title="Send message">{uploading?<span className="upload-pulse">…</span>:<Send size={19}/>}</button></form></>:<div className="welcome"><div className="welcome-orbit" aria-hidden="true"><i/><i/><i/><div className="welcome-icon"><MessageCircle size={35}/><span><Phone size={16}/></span></div></div><p className="welcome-kicker">CHAT73 FOR WEB</p><h1>Stay in <em>touch.</em></h1><p>Keep a conversation going or reach out to someone new.</p><div className="welcome-actions"><button className="welcome-cta" type="button" onClick={()=>openDashboard("contacts")}><Plus size={18}/> New chat</button><button type="button" className="welcome-secondary" data-action-icon="voice" onClick={()=>openDashboard("calls")}><Phone size={16}/> Calls</button></div></div>}{notice&&<button className="notice" onClick={()=>setNotice("")}>{notice} ×</button>}</section>{businessPartner&&active?.id===businessPartner?<ConversationBusinessTools key={businessPartner} accountId={me.id} partnerId={businessPartner} onClose={()=>setBusinessPartner(null)} onInsert={text=>{if(selectedThread.current!==threadKey||active?.id!==businessPartner)return;const next=draft?draft+"\n"+text:text;if(next.length>4000){setNotice("Your draft is too long for this reply.");return}setDraft(next);noteTyping(threadKey,!!next.trim());setBusinessPartner(null);requestAnimationFrame(()=>composerInput.current?.focus())}}/>:null}{broadcastOpen?<BroadcastDialog people={chats} disabled={!outbox.ready} onClose={()=>setBroadcastOpen(false)} onQueue={queueBroadcast}/>:null}<CallPanel partnerId={active?.id} partnerName={active?.name} partnerOnline={presence.online} headerTarget={callHeaderTarget} actionsRef={callActions} events={events}/>{statusComposer?<StatusComposer initialMode={statusComposer} onClose={()=>setStatusComposer(null)} upload={uploadToCloud} onPosted={onStatusPosted}/>:null}{viewingStatus?<StatusViewer key={viewingStatus.id} status={viewingStatus} onClose={()=>setViewingStatus(null)}/>:null}{selectedMessage?<MessageActions key={selectedMessage.id} message={selectedMessage} onClose={()=>setMessageMenu(null)} onAction={(choice,value)=>messageAction(selectedMessage,choice,value)}/>:null}{picker?<ContactPicker key={picker.mode+("messageId" in picker?picker.messageId:"groupId" in picker?picker.groupId:"")} accountId={me.id} {...picker} onClose={()=>setPicker(null)} onComplete={()=>{if(picker.mode==="create")setDashboard("communities");setPicker(null);void refreshChats();void refreshMessages();setNotice(picker.mode==="forward"?"Message forwarded.":picker.mode==="create"?"Group created.":"Group updated.")}}/>:null}</main>
}
