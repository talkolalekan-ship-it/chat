"use client";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
export default function SignUp(){
 const [name,setName]=useState("");const [phone,setPhone]=useState("");const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [confirm,setConfirm]=useState("");
 const [show,setShow]=useState(false);const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const strength=useMemo(()=>[password.length>=8,/[A-Z]/.test(password),/[a-z]/.test(password),/[0-9]/.test(password),/[^A-Za-z0-9]/.test(password)].filter(Boolean).length,[password]);
 async function submit(e:FormEvent){e.preventDefault();setError("");if(password!==confirm){setError("Your passwords do not match.");return}if(strength<3){setError("Choose a stronger password with at least 8 characters, including letters and numbers.");return}
 const normalized=phone.replace(/\D/g,"");if(!phone.trim().startsWith("+")||normalized.length<10||normalized.length>15){setError("Enter the full international phone number, starting with + and country code, for example +2348012345678.");return}
 setBusy(true);try{const r=await authClient.signUp.email({name:name.trim(),email:email.trim().toLowerCase(),password,username:normalized,phoneNumber:"+"+normalized});if(r.error)setError(r.error.message||"Could not create account.");else window.location.href="/"}catch{setError("Unable to create your account right now.")}finally{setBusy(false)}}
 return <main className="auth"><form className="auth-card" onSubmit={submit}><div className="brand">chat<span>.</span></div><h1>Create your account</h1><p>Start a private conversation.</p>
 <label>Full name<input autoComplete="name" required maxLength={80} value={name} onChange={e=>setName(e.target.value)}/></label>
 <label>Phone number<input type="tel" autoComplete="tel" placeholder="+2348012345678" required value={phone} onChange={e=>setPhone(e.target.value)}/></label>
 <label>Gmail address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
 <label>Password<div className="password-field"><input type={show?"text":"password"} autoComplete="new-password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="password-toggle" onClick={()=>setShow(!show)} aria-label={show?"Hide password":"Show password"}>{show?"Hide":"Show"}</button></div></label>
 <div className="strength-track" aria-label={`Password strength: ${strength} of 5`}><span style={{width:`${strength*20}%`}}/></div><small className="strength-copy">{password?strength>=4?"Strong password":strength>=3?"Good start — add more variety":"Use 8+ characters and mix letters, numbers and symbols":"Use at least 8 characters"}</small>
 <label>Confirm password<input type={show?"text":"password"} autoComplete="new-password" required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
 <small className="strength-copy">No phone OTP is required at registration. Keep your Gmail address accessible for account recovery.</small>
 {error&&<small className="error" role="alert">{error}</small>}<button disabled={busy}>{busy?"Creating…":"Create account"}</button><p className="switch">Already registered? <Link href="/sign-in">Sign in</Link></p><p className="bibatech-credit">Made with care by <strong>BibaTech</strong><span className="bibatech-tagline">Youpe, you are stupid</span></p></form></main>;
}
