"use client";
import Link from "next/link";
import { MessageCircle, Phone, Send, Video } from "lucide-react";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
type Mode = "phone" | "email-password" | "email-code";
export default function SignIn() {
 const [phone,setPhone]=useState("");const [email,setEmail]=useState("");const [otp,setOtp]=useState("");const [password,setPassword]=useState("");
 const [rememberMe,setRememberMe]=useState(true);const [show,setShow]=useState(false);const [mode,setMode]=useState<Mode>("phone");
 const [codeSent,setCodeSent]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");const [busy,setBusy]=useState(false);
 function choose(next:Mode){setMode(next);setError("");setNotice("");setCodeSent(false);setOtp("")}
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   if(mode==="phone"){const normalized=phone.replace(/\D/g,"");if(!phone.trim().startsWith("+")||normalized.length<10||normalized.length>15){setError("Enter your full international phone number, including + and country code.");return}
    const r=await authClient.signIn.username({username:normalized,password,rememberMe});if(r.error)setError(r.error.message||"Sign in failed.");else window.location.href="/";
   }else if(mode==="email-password"){const r=await authClient.signIn.email({email:email.trim().toLowerCase(),password,rememberMe});if(r.error)setError(r.error.message||"Sign in failed.");else window.location.href="/";
   }else if(!codeSent){const r=await authClient.emailOtp.sendVerificationOtp({email:email.trim().toLowerCase(),type:"sign-in"});if(r.error)setError(r.error.message||"Could not send your code.");else{setCodeSent(true);setNotice("If this email belongs to an account, a sign-in code has been sent.")}}
   else{const r=await authClient.signIn.emailOtp({email:email.trim().toLowerCase(),otp});if(r.error)setError(r.error.message||"That code is invalid or expired.");else window.location.href="/"}
  }catch{setError("Unable to sign in right now. Please try again.")}finally{setBusy(false)}
 }
 return <main className="auth auth-redesign"><div className="auth-frame"><aside className="auth-showcase" aria-hidden="true"><div className="auth-showcase-mark"><MessageCircle size={23}/><b>Chat73</b></div><div className="auth-showcase-copy"><p>CHAT73 FOR WEB</p><h2>Stay close.<br/><em>Even from afar.</em></h2><p>Messages, groups and calls, right in your browser.</p></div><div className="auth-decor"><div className="auth-decor-chat"><MessageCircle size={30}/><span></span><span></span></div><span className="auth-decor-icon"><Phone size={19}/></span><span className="auth-decor-icon"><Send size={19}/></span><span className="auth-decor-icon"><Video size={19}/></span></div></aside><form className="auth-card" onSubmit={submit}>
  <div className="brand sign-in-brand"><MessageCircle size={19} aria-hidden="true"/> Chat<span>73</span></div><h1>Welcome back</h1><p>Sign in to pick up where you left off.</p>
  <div className="auth-options auth-methods"><button type="button" onClick={async()=>{setBusy(true);setError("");try{const r=await authClient.signIn.passkey({autoFill:false});if(r.error)setError(r.error.message||"Passkey sign-in failed.");else window.location.href="/"}catch{setError("No passkey is available on this device, or your browser does not support it.")}finally{setBusy(false)}}}>Use fingerprint / passkey</button><button type="button" aria-pressed={mode==="phone"} onClick={()=>choose("phone")}>Phone + password</button><button type="button" aria-pressed={mode==="email-password"} onClick={()=>choose("email-password")}>Email + password</button><button type="button" aria-pressed={mode==="email-code"} onClick={()=>choose("email-code")}>Email code</button></div>
  {mode==="phone"?<>
   <label>Phone number<input type="tel" autoComplete="tel" placeholder="+2348012345678" required value={phone} onChange={e=>setPhone(e.target.value)}/></label>
   <label>Password<div className="password-field"><input type={show?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="password-toggle" onClick={()=>setShow(!show)}>{show?"Hide":"Show"}</button></div></label>
   <div className="auth-options"><label className="remember"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/> Remember me</label><Link href="/forgot-password">Forgot password?</Link></div>
  </>:mode==="email-password"?<>
   <label>Email address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
   <label>Password<div className="password-field"><input type={show?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="password-toggle" onClick={()=>setShow(!show)}>{show?"Hide":"Show"}</button></div></label>
   <div className="auth-options"><label className="remember"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/> Remember me</label><Link href="/forgot-password">Forgot password?</Link></div>
  </>:<>
   <label>Email address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
   {codeSent?<label>6-digit code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={e=>setOtp(e.target.value)}/></label>:null}
   {codeSent?<button type="button" className="resend-code" onClick={()=>{setCodeSent(false);setOtp("")}}>Resend code / change email</button>:null}
  </>}
  {error&&<small className="error" role="alert">{error}</small>}{notice&&<small className="success" role="status">{notice}</small>}
  <button disabled={busy}>{busy?(mode==="email-code"?(codeSent?"Checking code…":"Sending code…"):"Signing in…"):(mode==="email-code"?(codeSent?"Verify code":"Send Email code"):"Sign in")}</button>
  <p className="switch">New here? <Link href="/sign-up">Create an account</Link></p>
  <p className="bibatech-credit">Made with care by <strong>BibaTech</strong><span className="bibatech-tagline">Yope, you are stupid</span></p>
 </form></div></main>;
}
