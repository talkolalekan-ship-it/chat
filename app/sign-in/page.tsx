"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
export default function SignIn(){
 const [email,setEmail]=useState("");const [password,setPassword]=useState("");const [rememberMe,setRememberMe]=useState(true);
 const [show,setShow]=useState(false);const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 async function submit(e:FormEvent){e.preventDefault();setBusy(true);setError("");try{const r=await authClient.signIn.email({email,password,rememberMe});if(r.error)setError(r.error.message||"Sign in failed.");else window.location.href="/"}catch{setError("Unable to sign in right now. Please try again.")}finally{setBusy(false)}}
 return <main className="auth"><form className="auth-card" onSubmit={submit}><div className="brand">chat<span>.</span></div><h1>Welcome back</h1><p>Sign in to continue your conversations.</p>
 <label>Email address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label>
 <label>Password<div className="password-field"><input type={show?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="password-toggle" onClick={()=>setShow(!show)} aria-label={show?"Hide password":"Show password"}>{show?"Hide":"Show"}</button></div></label>
 <div className="auth-options"><label className="remember"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/> Remember me</label><Link href="/forgot-password">Forgot password?</Link></div>
 {error&&<small className="error" role="alert">{error}</small>}<button disabled={busy}>{busy?"Signing in…":"Sign in"}</button><p className="switch">New here? <Link href="/sign-up">Create an account</Link></p></form></main>;
}