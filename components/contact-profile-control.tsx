"use client";
import {useEffect,useId,useRef,useState,type CSSProperties} from "react";
import {Plus,UserRound,X,Phone} from "lucide-react";
import {addContactFromChat,getContactProfile,getOwnPhonePrivacy,setOwnPhonePrivacy} from "@/app/actions/contact-profile";
import ContactDetailsSections from "./contact-details-sections";
import type {ContactProfile} from "@/lib/contact-profile-sql";

const iconStyle:CSSProperties={display:"inline-grid",placeItems:"center",width:30,height:30,flexShrink:0,border:"1px solid #c2e4d2",borderRadius:10,background:"#e6f7ee",color:"#137649",padding:0};
const actionStyle:CSSProperties={border:0,borderRadius:13,minHeight:44,padding:"10px 16px",fontWeight:700,background:"#167b53",color:"#fff",display:"inline-flex",justifyContent:"center",alignItems:"center",gap:8};
export default function ContactProfileControl({accountId,partnerId,name,image,onAdded,onPreference,onBlock}:{accountId:string;partnerId:string;name:string;image?:string|null;onAdded?:()=>void;onPreference?:()=>void;onBlock?:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);const heading=useId();
 const [profile,setProfile]=useState<ContactProfile|null>(null);
 const [loading,setLoading]=useState(true);const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");const [photoLarge,setPhotoLarge]=useState(false);const [opened,setOpened]=useState(false);
 const request=useRef(0);const live=useRef(false);
 useEffect(()=>{live.current=true;setProfile(null);setError("");setPhotoLarge(false);void load();return()=>{live.current=false;request.current++}},[accountId,partnerId]);
 async function load(){
  const token=++request.current;setLoading(true);setError("");setProfile(null);
  try{
   const result=await getContactProfile(accountId,partnerId);
   if(!live.current||token!==request.current)return;
   setProfile(result);if(!result)setError("This profile is unavailable.");
  }catch{if(live.current&&token===request.current)setError("Could not load this profile. Try again.");}
  finally{if(live.current&&token===request.current)setLoading(false);}
 }
 function open(){setOpened(true);setPhotoLarge(false);dialog.current?.showModal();void load();}
 function close(){setOpened(false);dialog.current?.close();request.current++;setProfile(null);setError("");if(live.current)void load();}
 async function save(){
  if(saving)return;
  setSaving(true);setError("");const token=request.current;
  try{
   const result=await addContactFromChat(accountId,partnerId);
   if(!live.current||token!==request.current)return;
   if(!result.ok){setError("This contact is no longer available.");setProfile(null);return;}
   setProfile(p=>p?{...p,added:true}:p);onAdded?.();
  }catch{if(live.current&&token===request.current)setError("Could not add this contact. Try again.");}
  finally{if(live.current)setSaving(false);}
 }
 const shownImage=profile?.image||image;
 return <>
  <div style={{display:"flex",alignItems:"center",gap:5,minWidth:0}}>
   <button type="button" onClick={open} aria-label={`Open profile for ${name}`} style={{background:"transparent",border:0,color:"inherit",fontWeight:750,padding:"3px 0",minWidth:0,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",textAlign:"left"}}>{name}</button>
   {profile&&!profile.added?<button type="button" onClick={open} title="Add to contacts" aria-label={`Add ${name} to contacts`} style={iconStyle}><UserRound size={15}/><Plus size={10} style={{position:"absolute",transform:"translate(9px,7px)"}}/></button>:null}
  </div>
  <dialog ref={dialog} aria-labelledby={heading} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget)close()}} style={{width:"min(calc(100vw - 32px), 440px)",margin:"auto",border:"1px solid #d9e9e1",borderRadius:24,padding:0,background:"var(--surface,#fff)",color:"var(--ink,#182923)",boxShadow:"0 16px 64px #113b3040",maxHeight:"calc(100dvh - 40px)",overflow:"auto"}}>
   <div style={{padding:"22px 22px 25px",position:"relative",background:"var(--surface,#fff)"}}>
    <button type="button" onClick={close} aria-label="Close profile" style={{...iconStyle,position:"absolute",right:14,top:14,width:36,height:36}}><X size={19}/></button>
    <p style={{fontSize:12,letterSpacing:1.1,color:"var(--muted,#477361)",fontWeight:700,margin:"0 0 22px"}}>CONTACT INFO</p>
    {loading?<p role="status">Loading profile…</p>:profile?<div style={{textAlign:"center",display:"grid",justifyItems:"center",gap:12}}>
     {shownImage?<button type="button" onClick={()=>setPhotoLarge(v=>!v)} title={photoLarge?"Shrink photo":"View profile photo"} aria-label={photoLarge?"Shrink profile photo":"Enlarge profile photo"} aria-pressed={photoLarge} style={{border:0,background:"transparent",padding:0,maxWidth:"100%"}}><img src={shownImage} referrerPolicy="no-referrer" alt={`${profile.name}'s profile photo`} style={{width:photoLarge?"min(100%, 300px)":110,height:photoLarge?"auto":110,maxHeight:320,objectFit:photoLarge?"contain":"cover",borderRadius:photoLarge?16:"50%",boxShadow:"0 9px 28px #22594332",display:"block"}}/></button>:<div className="avatar" style={{width:110,height:110,fontSize:44}} aria-label="No profile photo">{profile.name.slice(0,1).toUpperCase()}</div>}
     <h2 id={heading} style={{fontSize:23,lineHeight:1.3,margin:0,overflowWrap:"anywhere"}}>{profile.name}</h2>
     <div style={{width:"100%",textAlign:"left",border:"1px solid var(--line,#dcebe2)",borderRadius:14,padding:14,display:"grid",gap:6,overflowWrap:"anywhere"}}>
      <span style={{fontSize:12,fontWeight:700,color:"var(--muted,#4d7261)",display:"flex",gap:6,alignItems:"center"}}><Phone size={15}/> Phone number</span>
      <strong style={{fontSize:15}}>{profile.phoneNumber||"Not shared with you"}</strong>
     </div>
     <div style={{width:"100%",textAlign:"left",border:"1px solid var(--line,#dcebe2)",borderRadius:14,padding:14,display:"grid",gap:6,overflowWrap:"anywhere"}}>
      <span style={{fontSize:12,fontWeight:700,color:"var(--muted,#4d7261)"}}>About</span><span>{profile.about||"No bio yet"}</span>
     </div>
     {profile.added?<p role="status" style={{fontSize:14,color:"var(--green,#137649)",margin:0}}>Saved in your contacts</p>:<button type="button" disabled={saving} onClick={()=>void save()} style={{...actionStyle,width:"100%"}}><Plus size={18}/>{saving?"Adding…":"Add to contacts"}</button>}
     {opened&&<ContactDetailsSections key={partnerId} accountId={accountId} partnerId={partnerId} onPreference={onPreference} onBlock={onBlock?()=>{close();onBlock()}:undefined}/>}
    </div>:<div><h2 id={heading}>Contact info</h2><button type="button" style={actionStyle} onClick={()=>void load()}>Try again</button></div>}
    {error?<p role="alert" style={{color:"#b42318",fontSize:14}}>{error}</p>:null}
   </div>
  </dialog>
 </>;
}
export function ContactPhonePrivacy({accountId}:{accountId:string}){
 const [available,setAvailable]=useState(false);const [enabled,setEnabled]=useState(false);
 const [busy,setBusy]=useState(true);const [notice,setNotice]=useState("");
 const live=useRef(false);
 useEffect(()=>{let active=true;live.current=true;setBusy(true);getOwnPhonePrivacy(accountId).then(r=>{if(active){setAvailable(r.available);setEnabled(r.enabled);if(!r.available)setNotice("Phone sharing is not available yet.")}}).catch(()=>{if(active)setNotice("Could not load phone privacy.")}).finally(()=>{if(active)setBusy(false)});return()=>{active=false;live.current=false}},[accountId]);
 async function toggle(){
  if(!available||busy)return;
  const next=!enabled;setBusy(true);setNotice("");
  try{const r=await setOwnPhonePrivacy(accountId,next);if(!live.current)return;
   if(r.ok){setEnabled(next);setNotice(next?"Phone sharing enabled.":"Phone sharing disabled.");}
   else setNotice("Could not save your privacy setting.");
  }catch{if(live.current)setNotice("Could not save your privacy setting.");}
  finally{if(live.current)setBusy(false);}
 }
 return <div className="preference-row"><div><b>Share my phone number</b><small>Optional. Show your phone to people you have messaged or saved, when they open your contact profile. Your number is hidden by default; blocked accounts cannot see it.</small>{notice?<small role="status">{notice}</small>:null}</div><button type="button" className="secondary-button" aria-pressed={enabled} disabled={busy||!available} onClick={()=>void toggle()}>{busy?"Loading…":enabled?"Disable":"Enable"}</button></div>;
}
