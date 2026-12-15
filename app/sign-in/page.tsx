"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";

export default function SignIn() {
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [show, setShow] = useState(false);
  const [mode, setMode] = useState<"password" | "email-code">("password");
  const [codeSent, setCodeSent] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      if (mode === "password") {
        const normalized = phone.replace(/\D/g, "");
        if (normalized.length < 10 || normalized.length > 15) { setError("Enter your phone number with country code."); return; }
        const r = await authClient.signIn.username({ username: normalized, password, rememberMe });
        if (r.error) setError(r.error.message || "Sign in failed.");
        else window.location.href = "/";
      } else if (!codeSent) {
        const r = await authClient.emailOtp.sendVerificationOtp({ email: email.trim().toLowerCase(), type: "sign-in" });
        if (r.error) setError(r.error.message || "Could not send your code.");
        else { setCodeSent(true); setNotice("If this email belongs to an account, a sign-in code has been sent."); }
      } else {
        const r = await authClient.signIn.emailOtp({ email: email.trim().toLowerCase(), otp, fetchOptions: { onSuccess: () => { window.location.href = "/"; } } });
        if (r.error) setError(r.error.message || "That code is invalid or expired.");
      }
    } catch { setError("Unable to sign in right now. Please try again."); }
    finally { setBusy(false); }
  }

  return <main className="auth"><form className="auth-card" onSubmit={submit}>
    <div className="brand">chat<span>.</span></div><h1>Welcome back</h1><p>Sign in to continue your conversations.</p>
    <div className="auth-options"><button type="button" onClick={() => {setMode("password");setError("");setNotice("");}}>Phone + password</button><button type="button" onClick={() => {setMode("email-code");setCodeSent(false);setError("");setNotice("");}}>Gmail code</button></div>
    {mode === "password" ? <>
      <label>Phone number<input type="tel" autoComplete="tel" placeholder="+2348012345678" required value={phone} onChange={e=>setPhone(e.target.value)} /></label>
      <label>Password<div className="password-field"><input type={show?"text":"password"} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="password-toggle" onClick={()=>setShow(!show)} aria-label={show?"Hide password":"Show password"}>{show?"Hide":"Show"}</button></div></label>
      <div className="auth-options"><label className="remember"><input type="checkbox" checked={rememberMe} onChange={e=>setRememberMe(e.target.checked)}/> Remember me</label><Link href="/forgot-password">Forgot password?</Link></div>
    </> : <>
      <label>Gmail address<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} /></label>
      {codeSent ? <label>6-digit code<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={otp} onChange={e=>setOtp(e.target.value)}/></label> : null}
      {codeSent ? <button type="button" className="password-toggle" onClick={()=>{setCodeSent(false);setOtp("");}}>Change email / resend code</button> : null}
    </>}
    {error&&<small className="error" role="alert">{error}</small>}{notice&&<small className="success" role="status">{notice}</small>}
    <button disabled={busy}>{busy?(mode==="password"?"Signing in…":codeSent?"Checking code…":"Sending code…"):(mode==="password"?"Sign in":codeSent?"Verify code":"Send Gmail code")}</button>
    <p className="switch">New here? <Link href="/sign-up">Create an account</Link></p>
  </form></main>;
}
