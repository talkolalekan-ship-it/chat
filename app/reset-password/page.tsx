"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { authClient } from "@/lib/auth-client";
function ResetPasswordForm(){
 const params=useSearchParams();const token=params.get("token")||"";
 const [password,setPassword]=useState("");const [confirm,setConfirm]=useState("");const [show,setShow]=useState(false);const [error,setError]=useState("");const [done,setDone]=useState(false);const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();setError("");if(!token){setError("This reset link is invalid or expired.");return}if(password.length<8||password!==confirm){setError(password!==confirm?"Passwords do not match.":"Password must be at least 8 characters.");return}setBusy(true);try{const r=await authClient.resetPassword({newPassword:password,token});if(r.error)setError(r.error.message||"Could not reset password.");else setDone(true)}catch{setError("Password reset failed. Request a new link.")}finally{setBusy(false)}}
 return <main className="auth"><form className="auth-card" onSubmit={submit}><div className="brand">chat<span>.</span></div><h1>Choose a new password</h1>{done?<><p>Your password has been updated.</p><Link href="/sign-in">Continue to sign in</Link></>:<><p>Use a password you haven’t used before.</p><label>New password<div className="password-field"><input type={show?"text":"password"} minLength={8} required value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="password-toggle" onClick={()=>setShow(!show)}>{show?"Hide":"Show"}</button></div></label><label>Confirm new password<input type={show?"text":"password"} required value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>{error&&<small className="error" role="alert">{error}</small>}<button disabled={busy}>{busy?"Updating…":"Update password"}</button></>}</form></main>;
}
export default function ResetPassword(){ return <Suspense fallback={<main className="auth"><div className="auth-card">Loading password reset…</div></main>}><ResetPasswordForm/></Suspense> }
