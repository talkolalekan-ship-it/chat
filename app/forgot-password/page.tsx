"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
export default function ForgotPassword(){
 const [email,setEmail]=useState("");const [message,setMessage]=useState("");const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError("");setMessage("");try{const r=await authClient.requestPasswordReset({email,redirectTo:"/reset-password"});if(r.error)setError(r.error.message||"Could not request a reset.");else setMessage("If an account exists for that email, password reset instructions will be sent.")}catch{setError("Password reset is temporarily unavailable.")}finally{setBusy(false)}}
 return <main className="auth"><form className="auth-card" onSubmit={submit}><div className="brand">chat<span>.</span></div><h1>Reset your password</h1><p>Enter your account email and we’ll send a reset link.</p><label>Email address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>{error&&<small className="error" role="alert">{error}</small>}{message&&<small className="success" role="status">{message}</small>}<button disabled={busy}>{busy?"Sending…":"Send reset link"}</button><p className="switch"><Link href="/sign-in">Back to sign in</Link></p></form></main>;
}