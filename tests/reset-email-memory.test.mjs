import test from "node:test";
import assert from "node:assert/strict";
import {normalizeResetEmail, recallResetEmail, rememberResetEmail, clearResetEmail} from "../lib/reset-email-memory.ts";
const mock=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}};
test("same-tab request prefills normalized email, and reset clears it",()=>{
 const store=mock(),get=()=>store;
 rememberResetEmail("  A@EXAMPLE.TEST  ",get);
 assert.equal(recallResetEmail(get),"a@example.test");
 clearResetEmail(get);assert.equal(recallResetEmail(get),"");
});
test("fresh tab can enter the address without previous storage",()=>{
 const one=mock(),two=mock();rememberResetEmail("a@example.test",()=>one);
 assert.equal(recallResetEmail(()=>two),"");
 assert.equal(normalizeResetEmail(" A@example.test "),"a@example.test");
});
test("blocked storage getter never turns a successful request or reset into an apparent failure",()=>{
 const denied=()=>{throw Error("Storage blocked")};
 assert.doesNotThrow(()=>rememberResetEmail("a@example.test",denied));
 assert.equal(recallResetEmail(denied),"");
 assert.doesNotThrow(()=>clearResetEmail(denied));
});
test("storage operations may separately throw after access is granted",()=>{
 const fail=()=>{throw Error("Quota or privacy restriction")};
 const get=()=>({getItem:fail,setItem:fail,removeItem:fail});
 assert.doesNotThrow(()=>rememberResetEmail("a@example.test",get));
 assert.equal(recallResetEmail(get),"");
 assert.doesNotThrow(()=>clearResetEmail(get));
});
