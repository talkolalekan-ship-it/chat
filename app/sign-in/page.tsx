"use client";
import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
export default function SignIn(){
 const [email,setEmail]=useState(""); const [password,setPassword]=useState(""); const [error,setError]=useState(""); const [busy,setBusy]=useState(false);
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");const r=await authClient.signIn.email({email,password});setBusy(false);if(r.error)setError(r.error.message||"Sign in failed.");else window.location.href="/";}
 return <main className="auth"><form className="auth-card" onSubmit={submit}><div className="brand">chat<span>.</span></div><h1>Welcome back</h1><p>Sign in to continue your conversations.</p><label>Email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label><label>Password<input type="password" required value={password} onChange={e=>setPassword(e.target.value)} /></label>{error&&<small className="error">{error}</small>}<button disabled={busy}>{busy?"Signing in…":"Sign in"}</button><p className="switch">New here? <Link href="/sign-up">Create an account</Link></p></form></main>;
}