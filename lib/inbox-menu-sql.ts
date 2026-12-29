import {sql} from "drizzle-orm";
export function markAllReadSql(me:string){
 return sql`UPDATE public.messages m SET "readAt"=NOW() AT TIME ZONE 'UTC'
 WHERE m."recipientId"=${me} AND m."senderId"<>${me} AND m."groupId" IS NULL AND m."readAt" IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.blocked_users b WHERE
  (b."blockerId"=${me} AND b."blockedId"=m."senderId") OR
  (b."blockedId"=${me} AND b."blockerId"=m."senderId"))`;
}
