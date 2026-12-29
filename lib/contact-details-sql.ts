/* Data is always scoped to a participant's own direct conversation, with both block directions checked. */
const allowed=`EXISTS (SELECT 1 FROM "user" u WHERE u.id=$2 AND u.id<>$1
 AND NOT EXISTS (SELECT 1 FROM blocked_users b WHERE (b."blockerId"=$1 AND b."blockedId"=$2) OR (b."blockerId"=$2 AND b."blockedId"=$1))
 AND (EXISTS (SELECT 1 FROM contacts c WHERE c."userId"=$1 AND c."contactUserId"=$2)
 OR EXISTS (SELECT 1 FROM messages m WHERE m."groupId" IS NULL AND ((m."senderId"=$1 AND m."recipientId"=$2) OR (m."senderId"=$2 AND m."recipientId"=$1)))))`;
export const sharedMessagesQuery=`SELECT id, "attachmentUrl", "attachmentType", "attachmentName",
 CASE WHEN $3='links' THEN body ELSE '' END AS body, "createdAt" AT TIME ZONE 'UTC' AS "createdAt"
 FROM messages WHERE ${allowed} AND "groupId" IS NULL AND "deletedAt" IS NULL
 AND (("senderId"=$1 AND "recipientId"=$2) OR ("senderId"=$2 AND "recipientId"=$1))
 AND ($4::int IS NULL OR id<$4)
 AND (CASE $3 WHEN 'links' THEN body ~* 'https?://' WHEN 'media' THEN "attachmentUrl" IS NOT NULL AND lower(coalesce("attachmentType",'')) ~ '^(image|audio|video)/'
 WHEN 'documents' THEN "attachmentUrl" IS NOT NULL AND lower(coalesce("attachmentType",'')) !~ '^(image|audio|video)/' ELSE FALSE END)
 ORDER BY id DESC LIMIT 31`;
export const mutualGroupsQuery=`SELECT g.id,g.name FROM chat_groups g
 JOIN group_members mine ON mine."groupId"=g.id AND mine."userId"=$1
 JOIN group_members peer ON peer."groupId"=g.id AND peer."userId"=$2
 WHERE ${allowed} ORDER BY g.name,g.id LIMIT 51`;
export const chatPreferencesQuery=`SELECT COALESCE((SELECT muted FROM contact_chat_preferences WHERE "userId"=$1 AND "partnerId"=$2),false) AS muted,
 COALESCE((SELECT favorite FROM contact_chat_preferences WHERE "userId"=$1 AND "partnerId"=$2),false) AS favorite WHERE ${allowed}`;
export const setChatPreferenceQuery=`INSERT INTO contact_chat_preferences ("userId","partnerId",muted,favorite)
 SELECT $1,$2,CASE WHEN $3='muted' THEN $4::boolean ELSE false END, CASE WHEN $3='favorite' THEN $4::boolean ELSE false END WHERE ${allowed}
 ON CONFLICT ("userId","partnerId") DO UPDATE SET muted=CASE WHEN $3='muted' THEN EXCLUDED.muted ELSE contact_chat_preferences.muted END, favorite=CASE WHEN $3='favorite' THEN EXCLUDED.favorite ELSE contact_chat_preferences.favorite END RETURNING muted,favorite`;
export const favoriteIdsQuery=`SELECT "partnerId" FROM contact_chat_preferences f WHERE f."userId"=$1 AND f.favorite
 AND NOT EXISTS(SELECT 1 FROM blocked_users b WHERE (b."blockerId"=$1 AND b."blockedId"=f."partnerId") OR (b."blockerId"=f."partnerId" AND b."blockedId"=$1)) LIMIT 500`;
export type SharedKind="media"|"documents"|"links";
export type SharedItem={id:number;attachmentUrl:string|null;attachmentType:string|null;attachmentName:string|null;body:string;createdAt:string};
export type ChatPreference={muted:boolean;favorite:boolean};
export function safeSharedLinks(text:string):string[]{
 const links=new Set<string>();
 for(const raw of text.match(/https?:\/\/[^\s<>]+/gi)??[]){
  try{const url=new URL(raw.replace(/[),.;!?]+$/g,""));if(!["http:","https:"].includes(url.protocol)||url.username||url.password)continue;links.add(url.href)}catch{}
 }
 return [...links].slice(0,20);
}
