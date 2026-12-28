"use client";
import {useEffect,useRef,useState} from "react";
import {Search, X, Check, Users, Send} from "lucide-react";
import {pickerPeople,forwardByContact,createGroupByIds,manageGroupById} from "@/app/actions/contact-picker";
import styles from "./contact-picker.module.css";
type Person={id:string;name:string;image:string|null;role:string|null};
type Props={accountId:string;mode:"forward"|"create"|"members";messageId?:number;groupId?:number;onClose:()=>void;onComplete:(result:{groupId?:number})=>void};
export default function ContactPicker({accountId,mode,messageId,groupId,onClose,onComplete}:Props){
 const [query,setQuery]=useState(""),[name,setName]=useState(""),[people,setPeople]=useState<Person[]>([]),[selected,setSelected]=useState<Person[]>([]);
 const [action,setAction]=useState<"add"|"remove"|"admin"|"member">("add");
 const [loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const dialog=useRef<HTMLDialogElement>(null),alive=useRef(true),flight=useRef(false);
 useEffect(()=>{alive.current=true;const d=dialog.current;d?.showModal();return()=>{alive.current=false;d?.close()}},[]);
 useEffect(()=>{
  let expired=false;setLoading(true);setError("");setPeople([]);
  const timeout=setTimeout(async()=>{try{const found=await pickerPeople(accountId,mode,query,groupId,action);if(!expired)setPeople(found)}catch(e){if(!expired)setError(e instanceof Error?e.message:"Could not load people.")}finally{if(!expired)setLoading(false)}},180);
  return()=>{expired=true;clearTimeout(timeout)};
 },[accountId,mode,query,groupId,action]);
 const toggle=(p:Person)=>{if(busy)return;setSelected(old=>old.some(x=>x.id===p.id)?old.filter(x=>x.id!==p.id):mode==="create"?old.length<49?[...old,p]:old:[p])};
 const submit=async()=>{
  if(flight.current||!selected.length)return;
  flight.current=true;setBusy(true);setError("");
  try {
   const result=mode==="forward"?await forwardByContact(accountId,messageId!,selected[0].id):
    mode==="create"?await createGroupByIds(accountId,name,selected.map(p=>p.id)):
    await manageGroupById(accountId,groupId!,selected[0].id,action);
   if(!alive.current)return;
   if(!result.ok){setError(result.error||"Could not complete this action.");return}
   onComplete("groupId" in result&&typeof result.groupId==="number"?{groupId:result.groupId}:{});
  }catch(e){if(alive.current)setError(e instanceof Error?e.message:"Could not complete this action.")}
  finally{flight.current=false;if(alive.current)setBusy(false)}
 };
 const title=mode==="forward"?"Forward message":mode==="create"?"New group":"Manage group members";
 const button=mode==="forward"?"Forward":mode==="create"?"Create group":({add:"Add member",remove:"Remove member",admin:"Make admin",member:"Make member"}[action]);
 return <dialog ref={dialog} className={styles.dialog} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)onClose()}}>
  <header className={styles.header}><div><span className={styles.icon}>{mode==="forward"?<Send size={21}/>:<Users size={23}/>}</span><h2>{title}</h2></div><button type="button" className={styles.close} aria-label="Close picker" disabled={busy} onClick={onClose}><X size={22}/></button></header>
  {mode==="create"&&<label className={styles.field}>Group name<input maxLength={60} value={name} onChange={e=>setName(e.target.value)} placeholder="Enter a group name"/></label>}
  {mode==="members"&&<label className={styles.field}>Member action<select disabled={busy} value={action} onChange={e=>{setAction(e.target.value as typeof action);setSelected([]);setQuery("")}}><option value="add">Add member</option><option value="remove">Remove member</option><option value="admin">Promote to administrator</option><option value="member">Make regular member</option></select></label>}
  <label className={styles.search}><Search size={19}/><input aria-label="Search people" value={query} onChange={e=>setQuery(e.target.value)} placeholder={mode==="forward"?"Search chats & contacts":mode==="members"&&action!=="add"?"Search group members":"Search name or full phone number"}/></label>
  <p className={styles.hint}>{mode==="forward"?"Choose someone from Chats & contacts.":mode==="members"&&action!=="add"?"Choose an existing group member.":"Chats & contacts: choose people you already chat with or have saved. Search by name or full phone number to find other registered people."}</p>
  {selected.length>0&&<div className={styles.chips}>{selected.map(p=><button type="button" key={p.id} disabled={busy} onClick={()=>toggle(p)} aria-label={"Remove "+p.name}>{p.name}<X size={13}/></button>)}</div>}
  <div className={styles.people} aria-busy={loading}>{loading?<p role="status">Loading people…</p>:!people.length?<p>No matching people found.</p>:people.map(p=><button type="button" disabled={busy} key={p.id} className={styles.person} aria-pressed={selected.some(x=>x.id===p.id)} onClick={()=>toggle(p)}>{p.image?<img src={p.image} alt="" loading="lazy"/>:<span className={styles.avatar} aria-hidden="true">{p.name.trim().slice(0,1).toUpperCase()||"?"}</span>}<span>{p.name}{p.role&&<small>{p.role==="admin"?"Administrator":"Member"}</small>}</span><span className={styles.check}>{selected.some(x=>x.id===p.id)&&<Check size={17}/>}</span></button>)}</div>
  {error&&<p className={styles.error} role="alert">{error}</p>}
  <footer><button className={styles.primary} disabled={busy||!selected.length||(mode==="create"&&name.trim().length<2)} type="button" onClick={submit}>{busy?"Working…":button+(mode==="create"?" ("+selected.length+")":"")}</button></footer>
 </dialog>
}
