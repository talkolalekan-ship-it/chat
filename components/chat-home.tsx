"use client";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { addContact,createGroup,getChats,getMessages,getGroups,getGroupMessages,sendMessage,sendGroupMessage,publishStatus,getStatuses } from "@/app/actions/chat";
type Person={id:string;name:string;image:string|null;lastBody:string|null;lastAt:Date|null};
type Group={id:number;name:string;description:string|null;createdAt:Date};
type Message={id:number;body:string;fromMe:boolean;createdAt:string;read:boolean};
type GroupMessage={id:number;body:string;fromMe:boolean;senderName:string;createdAt:string};
type Status={id:number;userId:string;name:string;text:string|null;own:boolean;createdAt:string;expiresAt:string};
export default function ChatHome({me}:{me:{id:string;name:string;email:string}}){
 const [chats,setChats]=useState<Person[]>([]);const [groups,setGroups]=useState<Group[]>([]);
 const [active,setActive]=useState<Person|null>(null);const [activeGroup,setActiveGroup]=useState<Group|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);const [groupMessages,setGroupMessages]=useState<GroupMessage[]>([]);
 const [statuses,setStatuses]=useState<Status[]>([]);
 const [draft,setDraft]=useState("");const [email,setEmail]=useState("");const [notice,setNotice]=useState("");
 const refreshChats=useCallback(async()=>{try{setChats(await getChats() as Person[]);setGroups(await getGroups() as Group[])}catch{}},[]);
 const refreshMessages=useCallback(async()=>{if(active){try{setMessages(await getMessages(active.id))}catch{}}else if(activeGroup){try{setGroupMessages(await getGroupMessages(activeGroup.id))}catch{}}},[active,activeGroup]);
 const refreshStatuses=useCallback(async()=>{try{setStatuses(await getStatuses() as Status[])}catch{}},[]);
 useEffect(()=>{refreshChats();refreshStatuses();},[refreshChats,refreshStatuses]);
 useEffect(()=>{refreshMessages();const stream=new EventSource("/api/events");const onMessage=()=>{refreshMessages();refreshChats()};stream.addEventListener("message",onMessage);const fallback=setInterval(()=>{refreshMessages();refreshChats();refreshStatuses()},20000);return()=>{stream.removeEventListener("message",onMessage);stream.close();clearInterval(fallback)}},[refreshMessages,refreshChats,refreshStatuses]);
 async function send(e:FormEvent){e.preventDefault();if((!active&&!activeGroup)||!draft.trim())return;const text=draft;setDraft("");const r=active?await sendMessage(active.id,text):await sendGroupMessage(activeGroup!.id,text);if(!r.ok){setNotice(r.error||"Message failed");setDraft(text)}else{await refreshMessages();await refreshChats()}}
 async function add(e:FormEvent){e.preventDefault();const r=await addContact(email);if(!r.ok)setNotice(r.error||"Could not add contact");else{setEmail("");setNotice("Contact added.");await refreshChats()}}
 async function newGroup(){const name=window.prompt("Choose a group name");if(!name)return;const members=window.prompt("Enter members' registered email addresses, separated by commas");if(!members)return;const r=await createGroup(name,members.split(","));if(!r.ok){setNotice(r.error||"Could not create group");return}await refreshChats();setNotice("Group created.")}
 async function newStatus(){const value=window.prompt("Write a status (up to 500 characters)");if(!value)return;const r=await publishStatus(value);if(!r.ok)setNotice(r.error||"Could not publish status");else{await refreshStatuses();setNotice("Status posted for 24 hours.")}}
 function openPerson(p:Person){setActive(p);setActiveGroup(null);setMessages([]);setGroupMessages([])}
 function openGroup(g:Group){setActive(null);setActiveGroup(g);setMessages([]);setGroupMessages([])}
 return <main className="shell"><aside className="sidebar"><header className="side-head"><div><div className="brand">chat<span>.</span></div><small>Signed in as {me.name}</small></div><button className="icon-btn" title="Sign out" onClick={()=>authClient.signOut({fetchOptions:{onSuccess:()=>window.location.href="/sign-in"}})}>↗</button></header>
 <form className="add" onSubmit={add}><input type="email" placeholder="Add contact by email" value={email} onChange={e=>setEmail(e.target.value)} required/><button aria-label="Add contact">+</button></form>
 <div className="side-actions"><button onClick={newGroup}>＋ New group</button><button onClick={newStatus}>＋ My status</button></div>
 <div className="section-label">STATUS · EXPIRES IN 24 HOURS</div><div className="status-strip">{statuses.slice(0,8).map(s=><button key={s.id} className="status-chip" onClick={()=>setNotice((s.own?"Your status":"Status from "+s.name)+": "+(s.text||"Media status"))}><span className="status-ring">{s.name.slice(0,1).toUpperCase()}</span><small>{s.own?"You":s.name}</small></button>)}</div>
 <div className="section-label">DIRECT MESSAGES</div><div className="people">{chats.map(p=><button key={p.id} className={"person "+(active?.id===p.id?"selected":"")} onClick={()=>openPerson(p)}><span className="avatar">{p.name.slice(0,1).toUpperCase()}</span><span className="person-copy"><b>{p.name}</b><small>{p.lastBody||"Start a conversation"}</small></span></button>)}{!chats.length&&<p className="empty">Your conversations will appear here. Add someone by email to get started.</p>}</div>
 <div className="section-label">GROUPS</div><div className="people group-list">{groups.map(g=><button key={g.id} className={"person "+(activeGroup?.id===g.id?"selected":"")} onClick={()=>openGroup(g)}><span className="avatar">#</span><span className="person-copy"><b>{g.name}</b><small>Group conversation</small></span></button>)}{!groups.length&&<p className="empty">Create a group to chat with several people.</p>}</div>
 <footer>Private conversations · Chat</footer></aside>
 <section className="conversation">{active||activeGroup?<><header className="chat-head"><span className="avatar">{(active?.name||activeGroup?.name||"#").slice(0,1).toUpperCase()}</span><div><b>{active?.name||activeGroup?.name}</b><small>{active?"Private conversation":"Group conversation"}</small></div></header>
 <div className="messages">{active?messages.map(m=><div key={m.id} className={"bubble "+(m.fromMe?"mine":"")}>{m.body}<small>{new Date(m.createdAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}{m.fromMe&&m.read?" · Read":""}</small></div>):groupMessages.map(m=><div key={m.id} className={"bubble "+(m.fromMe?"mine":"")}><small className="sender-label">{m.fromMe?"You":m.senderName}</small>{m.body}<small>{new Date(m.createdAt).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}</small></div>)}{(active?messages.length:groupMessages.length)===0&&<div className="empty-center">Start the conversation.</div>}</div>
 <form className="composer" onSubmit={send}><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a message…" maxLength={4000}/><button disabled={!draft.trim()}>Send</button></form></>:<div className="welcome"><div className="welcome-icon">✳</div><h1>Your conversations, together.</h1><p>Choose a contact, open a group or add someone by email to start chatting.</p></div>}{notice&&<button className="notice" onClick={()=>setNotice("")}>{notice} ×</button>}</section></main>
}
