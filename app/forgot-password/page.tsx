"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { normalizeResetEmail,rememberResetEmail } from "@/lib/reset-email-memory";
export default function ForgotPassword(){
 const [email,setEmail]=useState("");const [message,setMessage]=useState("");const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError("");setMessage("");try{const r=await authClient.emailOtp.requestPasswordReset({email:normalizeResetEmail(email)});if(r.error)setError(r.error.message||"Could not request a reset.");else{rememberResetEmail(email);window.location.href="/reset-password";}}catch{setError("Password reset is temporarily unavailable.")}finally{setBusy(false)}}
 return <main className="auth"><form className="auth-card" onSubmit={submit}><div className="brand">chat<span>.</span></div><h1>Reset your password</h1><p>Enter the recovery email address on your account. We’ll send a 6-digit code.</p><label>Recovery email<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>{error&&<small className="error" role="alert">{error}</small>}{message&&<small className="success" role="status">{message}</small>}<button disabled={busy}>{busy?"Sending code…":"Send reset code"}</button><p className="switch"><Link href="/reset-password">Already have a reset code?</Link></p><p className="switch"><Link href="/sign-in">Back to sign in</Link></p><p className="bibatech-credit">Made with care by <strong>BibaTech</strong><span className="bibatech-tagline">Yope, you are stupid</span></p></form></main>;
}
