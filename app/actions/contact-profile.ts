"use server";
import {headers} from "next/headers";
import {auth} from "@/lib/auth";
import {pool} from "@/lib/db";
import {profileQuery,profileWithoutPhoneQuery,saveContactQuery,type ContactProfile} from "@/lib/contact-profile-sql";
async function account(expected:string) {
 const session=await auth.api.getSession({headers:await headers()});
 if(!session?.user || session.user.id!==expected) throw Error("Sign in again.");
 return session.user.id;
}
const validId=(id:unknown):id is string=>typeof id==="string" && id.length>0 && id.length<=200;
const missingTable=(error:unknown)=>typeof error==="object" && error!==null && "code" in error && error.code==="42P01";
export async function getContactProfile(expected:string,partnerId:string):Promise<ContactProfile|null>{
 const me=await account(expected);
 if(!validId(partnerId)||me===partnerId)return null;
 try{
  const result=await pool.query<ContactProfile>(profileQuery,[me,partnerId]);
  return result.rows[0]??null;
 }catch(error){
  if(!missingTable(error))throw error;
  const result=await pool.query<ContactProfile>(profileWithoutPhoneQuery,[me,partnerId]);
  return result.rows[0]??null;
 }
}
export async function addContactFromChat(expected:string,partnerId:string):Promise<{ok:boolean}>{
 const me=await account(expected);
 if(!validId(partnerId)||me===partnerId)return {ok:false};
 const result=await pool.query<{ok:boolean}>(saveContactQuery,[me,partnerId]);
 return {ok:result.rows[0]?.ok===true};
}
export async function getOwnPhonePrivacy(expected:string):Promise<{available:boolean;enabled:boolean}>{
 const me=await account(expected);
 try{
  const result=await pool.query<{sharePhone:boolean}>(`SELECT "sharePhone" FROM contact_profile_privacy WHERE "userId"=$1`,[me]);
  return {available:true,enabled:result.rows[0]?.sharePhone===true};
 }catch(error){if(!missingTable(error))throw error;return {available:false,enabled:false};}
}
export async function setOwnPhonePrivacy(expected:string,enabled:boolean):Promise<{ok:boolean}>{
 const me=await account(expected);
 if(typeof enabled!=="boolean")return {ok:false};
 try{
  await pool.query(`INSERT INTO contact_profile_privacy ("userId","sharePhone") VALUES ($1,$2)
   ON CONFLICT ("userId") DO UPDATE SET "sharePhone"=EXCLUDED."sharePhone"`,[me,enabled]);
  return {ok:true};
 }catch(error){if(!missingTable(error))throw error;return {ok:false};}
}
