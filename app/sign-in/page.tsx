"use client";
import Link from "next/link";
import { MessageCircle, Phone, Send, Video } from "lucide-react";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import PhoneNumberInput from "@/components/phone-number-input";
export default function SignIn() {
 const [phone,setPhone]=useState("");const [password,setPassword]=useState("");const [rememberMe,setRememberMe]=useState(true);const [show,setShow]=useState(false);const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();if(!phone){setError("Choose a country and enter a valid phone number.");return}setBusy(true);setError("");
  try{const r=await authClient.signIn.username({username:phone.slice(1),password,rememberMe});if(r.error)setError("Incorrect phone number or password.");else window.location.href="/";}catch{setError("Unable to sign in right now. Please try again.")}finally{setBusy(false)}
 }
 return <main className="auth auth-redesign"><div className="auth-frame"><aside className="auth-showcase" aria-hidden="true"><div className="auth-showcase-mark"><MessageCircle size={23}/><b>Chat73</b></div><div className="auth-showcase-copy"><p>CHAT73 FOR WEB</p><h2>Stay close.<br/><em>Even from afar.</em></h2><p>Messages, groups and calls, right in your browser.</p></div><div className="auth-decor"><div className="auth-decor-chat"><MessageCircle size={30}/><span></span><span></span></div><span className="auth-decor-icon"><Phone size={19}/></span><span className="auth-decor-icon"><Send size={19}/></span><span className="auth-decor-icon"><Video size={19}/></span></div></aside><form className="auth-card" onSubmit={submit}>
  <div className="brand sign-in-brand"><MessageCircle size={19} aria-hidden="true"/> Chat<span>73</span></div><h1>Welcome back</h1><p>Sign in to pick up where you left off.</p>
  <PhoneNumberInput value={phone} onChange={setPhone} allowLegacy disabled={busy}/>
  <label>Password<div className="password-field"><input type={show?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="password-toggle" onClick={()=>setShow(!show)}>{show?"Hide":"Show"}</button></div></label>
  <div className="auth-options"><label className="remember"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/> Remember me</label><Link href="/forgot-password">Forgot password?</Link></div>
  {error&&<small className="error" role="alert">{error}</small>}
  <button disabled={busy}>{busy?"Signing in…":"Sign in"}</button>
  <details className="auth-recovery"><summary>Other account recovery options</summary><button type="button" disabled={busy} onClick={async()=>{setBusy(true);setError("");try{const r=await authClient.signIn.passkey({autoFill:false});if(r.error)setError("Passkey sign-in failed.");else window.location.href="/"}catch{setError("No passkey is available on this device.")}finally{setBusy(false)}}}>Use saved fingerprint / passkey</button></details>
  <p className="switch">New here? <Link href="/sign-up">Create an account</Link></p>
  <p className="bibatech-credit">Made with care by <strong>BibaTech</strong><span className="bibatech-tagline">Yope, you are stupid</span></p>
 </form></div></main>;
}
