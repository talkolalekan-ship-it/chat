"use server";
import {headers} from "next/headers";
import {auth} from "@/lib/auth";
import {db} from "@/lib/db";
import {markAllReadSql} from "@/lib/inbox-menu-sql";
export async function markAllDirectChatsRead(accountId:string){
 const session=await auth.api.getSession({headers:await headers()});
 if(!session?.user||session.user.id!==accountId)return {ok:false,error:"Sign in again."} as const;
 const me=session.user.id;
 // Explicit user instruction, scoped to that user's received direct messages only.
 const result=await db.execute(markAllReadSql(me));
 return {ok:true,count:result.rowCount??0} as const;
}
