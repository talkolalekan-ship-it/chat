import assert from "node:assert/strict";
import {test} from "node:test";
import {readFile,writeFile,unlink} from "node:fs/promises";
import ts from "typescript";
test("actual auth configuration: phone sign-in, email disabled, recovery intact",async()=>{
 const source=await readFile(new URL("../lib/auth.ts",import.meta.url),"utf8");
 const fixture=source.replace('import { pool } from "@/lib/db";','import {memoryAdapter} from "better-auth/adapters/memory"; export const fixtureDb={user:[],account:[],session:[],verification:[],passkey:[]}; const pool=memoryAdapter(fixtureDb);')
 .replace('import { sendAppEmail } from "@/lib/email";','export let otpCode=""; const sendAppEmail=async({html})=>{otpCode=html.match(/>[0-9]{6}</)?.[0].slice(1,-1)||""};')
 .replace('"@/lib/phone"','"../lib/phone.ts"')
 .replace('process.env.BETTER_AUTH_URL','"http://localhost:3100"')
 .replace('process.env.BETTER_AUTH_SECRET','"synthetic-test-secret-only-12345678901234567890"');
 const path=new URL("./.phone-auth-fixture.mjs",import.meta.url);
 await writeFile(path,ts.transpileModule(fixture,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText);
 try{
 const mod=await import(path.href);const {auth,fixtureDb}=mod;
 async function post(route,body){return auth.handler(new Request("http://localhost:3100/api/auth"+route,{method:"POST",headers:{"content-type":"application/json","origin":"http://localhost:3100"},body:JSON.stringify(body)}))}
 const original="TestOnlyPass123!";
 const wrong=await post("/sign-up/email",{email:"bad@example.test",name:"Test",password:original,phoneNumber:"+2348012345678",username:"2348099999999"});assert.equal(wrong.status,400);assert.equal(fixtureDb.user.length,0);
 const signup=await post("/sign-up/email",{email:"fixture@example.test",name:"Synthetic User",password:original,phoneNumber:"+2348012345678",username:"2348012345678"});assert.equal(signup.status,200,await signup.text());
 const login=await post("/sign-in/username",{username:"2348012345678",password:original,rememberMe:false});assert.equal(login.status,200,await login.clone().text());assert.ok(login.headers.get("set-cookie"));
 assert.equal((await post("/sign-in/email",{email:"fixture@example.test",password:original})).status,404);
 assert.equal((await post("/sign-in/email-otp",{email:"fixture@example.test",otp:"000000"})).status,404);
 assert.equal((await post("/email-otp/send-verification-otp",{email:"fixture@example.test",type:"sign-in"})).status,400);
 const recovery=await post("/email-otp/request-password-reset",{email:"fixture@example.test"});assert.equal(recovery.status,200,await recovery.clone().text());assert.match(mod.otpCode,/^\d{6}$/);
 const reset=await post("/email-otp/reset-password",{email:"fixture@example.test",otp:mod.otpCode,password:"NewSyntheticPass456!"});assert.equal(reset.status,200,await reset.clone().text());
 const relogin=await post("/sign-in/username",{username:"2348012345678",password:"NewSyntheticPass456!"});assert.equal(relogin.status,200,await relogin.clone().text());
 }finally{await unlink(path)}
});
