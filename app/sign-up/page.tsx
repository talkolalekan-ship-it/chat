"use client";
import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
export default function SignUp(){
 const [name,setName]=useState("");const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError("");const r=await authClient.signUp.email({name,email,password});setBusy(false);if(r.error)setError(r.error.message||"Could not create account.");else window.location.href="/";}
 return <main className="auth"><form className="auth-card" onSubmit={submit}><div className="brand">chat<span>.</span></div><h1>Create your account</h1><p>Start a private conversation.</p><label>Your name<input required value={name} onChange={e=>setName(e.target.value)} /></label><label>Email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label><label>Password<input type="password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)} /></label>{error&&<small className="error">{error}</small>}<button disabled={busy}>{busy?"Creating…":"Create account"}</button><p className="switch">Already registered? <Link href="/sign-in">Sign in</Link></p></form></main>;
}