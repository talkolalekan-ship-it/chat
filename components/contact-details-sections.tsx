"use client";
import {useEffect,useRef,useState} from "react";
import {BellOff,Star,Shield,Users,Image as ImageIcon,FileText,Link as LinkIcon,Ban} from "lucide-react";
import AttachmentViewer from "./attachment-viewer";
import {SharedBusinessProfile} from "./business-tools";
import {getContactChatPreferences,setContactChatPreference,getSharedContactItems,getMutualContactGroups} from "@/app/actions/contact-profile";
import {safeSharedLinks,type SharedKind,type SharedItem,type ChatPreference} from "@/lib/contact-details-sql";
import styles from "./contact-details-sections.module.css";

const sections=[{id:"media",title:"Media",Icon:ImageIcon},{id:"documents",title:"Documents",Icon:FileText},{id:"links",title:"Links",Icon:LinkIcon}] as const;
export default function ContactDetailsSections({accountId,partnerId,onPreference,onBlock}:{accountId:string;partnerId:string;onPreference?:()=>void;onBlock?:()=>void}){
 const [kind,setKind]=useState<SharedKind>("media"),[items,setItems]=useState<SharedItem[]>([]),[more,setMore]=useState(false),[busy,setBusy]=useState(true),[error,setError]=useState("");
 const [groups,setGroups]=useState<{id:number;name:string}[]>([]),[groupsMore,setGroupsMore]=useState(false),[groupsLoading,setGroupsLoading]=useState(true),[groupsError,setGroupsError]=useState(false);
 const [prefs,setPrefs]=useState<ChatPreference|null>(null),[prefBusy,setPrefBusy]=useState(true),[prefError,setPrefError]=useState("");
 const request=useRef(0),active=useRef(false);
 useEffect(()=>{active.current=true;return()=>{active.current=false;request.current++}},[]);
 useEffect(()=>{let alive=true;setGroupsLoading(true);getMutualContactGroups(accountId,partnerId).then(r=>{if(alive){setGroups(r.groups);setGroupsMore(r.more)}}).catch(()=>{if(alive)setGroupsError(true)}).finally(()=>{if(alive)setGroupsLoading(false)});
 getContactChatPreferences(accountId,partnerId).then(p=>{if(alive){setPrefs(p);if(!p)setPrefError("Chat preferences are unavailable.")}}).catch(()=>{if(alive)setPrefError("Could not load chat preferences.")}).finally(()=>{if(alive)setPrefBusy(false)});return()=>{alive=false}},[accountId,partnerId]);
 useEffect(()=>{setItems([]);setMore(false);void load(false);return()=>{request.current++}},[accountId,partnerId,kind]);
 async function load(append:boolean){
  const token=++request.current;setBusy(true);setError("");
  try{const r=await getSharedContactItems(accountId,partnerId,kind,append?items[items.length-1]?.id:undefined);if(active.current&&token===request.current){setItems(old=>append?[...old,...r.items]:r.items);setMore(r.more)}}
  catch{if(active.current&&token===request.current)setError("Could not load shared items. Try again.")}
  finally{if(active.current&&token===request.current)setBusy(false)}
 }
 async function preference(key:"muted"|"favorite"){
  if(!prefs||prefBusy)return;setPrefBusy(true);setPrefError("");
  try{const r=await setContactChatPreference(accountId,partnerId,key,!prefs[key]);if(active.current){if(r){setPrefs(r);onPreference?.()}else setPrefError("Could not save this preference.")}}
  catch{if(active.current)setPrefError("Could not save this preference.")}
  finally{if(active.current)setPrefBusy(false)}
 }
 return <div className={styles.details}>
 <SharedBusinessProfile key={partnerId} accountId={accountId} partnerId={partnerId}/>
 <section className={styles.card}><h3>Media, links and documents</h3><div className={styles.tabs}>{sections.map(({id,title,Icon})=><button className={styles.tab} type="button" key={id} aria-pressed={kind===id} onClick={()=>setKind(id)}><Icon size={18}/>{title}</button>)}</div>
 {busy&&!items.length?<p role="status">Loading shared {kind}…</p>:error?<p role="alert">{error} <button type="button" onClick={()=>void load(false)}>Retry</button></p>:!items.length?<p>No shared {kind} yet.</p>:<div className={styles.items}>{items.map(item=><div className={styles.item} key={item.id}><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString()}</time>{kind==="links"?safeSharedLinks(item.body).map(link=><a key={link} href={link} target="_blank" rel="noopener noreferrer" className={styles.link}>{link}</a>):item.attachmentUrl?<AttachmentViewer url={item.attachmentUrl} name={item.attachmentName} mimeType={item.attachmentType}/>:null}</div>)}</div>}{more&&<button className={styles.control} type="button" disabled={busy} onClick={()=>void load(true)}>{busy?"Loading…":"Load earlier items"}</button>}</section>
 <section className={styles.card}><h3>Chat preferences</h3><button type="button" className={styles.control} aria-pressed={prefs?.muted??false} disabled={prefBusy||!prefs} onClick={()=>void preference("muted")}><BellOff size={18}/>{prefs?.muted?"Unmute message notifications":"Mute message notifications"}</button>
 <button type="button" className={styles.control} aria-pressed={prefs?.favorite??false} disabled={prefBusy||!prefs} onClick={()=>void preference("favorite")}><Star size={18}/>{prefs?.favorite?"Remove from favorites":"Add to favorites"}</button>
 {prefError&&<p role="alert">{prefError}</p>}</section>
 <section className={styles.card}><h3><Users size={18}/> Groups in common</h3>{groupsLoading?<p role="status">Loading groups…</p>:groupsError?<p role="alert">Could not load shared groups.</p>:groups.length?<ul>{groups.map(g=><li key={g.id}>{g.name}</li>)}{groupsMore&&<li>More groups also shared</li>}</ul>:<p>No shared groups.</p>}</section>
 <section className={styles.card}><h3><Shield size={18}/> Privacy and security</h3><p>Chat73 uses secure HTTPS connections. End-to-end encryption and security-code verification are not currently available.</p>{onBlock&&<button type="button" className={styles.block} onClick={onBlock}><Ban size={18}/> Block contact</button>}</section>
 </div>
}
