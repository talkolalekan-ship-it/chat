// Every query binds viewer and partner as $1/$2. Never interpolate identifiers from clients.
const allowed = `
 u.id = $2 AND u.id <> $1
 AND NOT EXISTS (
  SELECT 1 FROM blocked_users b WHERE
  (b."blockerId"=$1 AND b."blockedId"=u.id) OR (b."blockerId"=u.id AND b."blockedId"=$1)
 )
 AND (
  EXISTS (SELECT 1 FROM contacts c WHERE c."userId"=$1 AND c."contactUserId"=u.id)
  OR EXISTS (SELECT 1 FROM messages m WHERE m."groupId" IS NULL AND m."senderId"=$1 AND m."recipientId"=u.id)
  OR EXISTS (SELECT 1 FROM messages m WHERE m."groupId" IS NULL AND m."senderId"=u.id AND m."recipientId"=$1)
 )
`;
const saved = `EXISTS (SELECT 1 FROM contacts c WHERE c."userId"=$1 AND c."contactUserId"=u.id)`;
const phoneConsent = `
 EXISTS (SELECT 1 FROM contact_profile_privacy p WHERE p."userId"=u.id AND p."sharePhone"=true)
 AND (
  EXISTS (SELECT 1 FROM contacts c WHERE c."userId"=u.id AND c."contactUserId"=$1)
  OR EXISTS (SELECT 1 FROM messages m WHERE m."groupId" IS NULL AND m."senderId"=u.id AND m."recipientId"=$1)
 )
`;
export const profileQuery = `SELECT u.id,u.name,u.image,u.about,CASE WHEN ${phoneConsent} THEN u."phoneNumber" ELSE NULL END AS "phoneNumber",${saved} AS added FROM "user" u WHERE ${allowed}`;
// Prior to the additive migration, still allow the profile and contact flow, never phone disclosure.
export const profileWithoutPhoneQuery = `SELECT u.id,u.name,u.image,u.about,NULL::text AS "phoneNumber",${saved} AS added FROM "user" u WHERE ${allowed}`;
export const saveContactQuery = `WITH eligible AS (SELECT u.id FROM "user" u WHERE ${allowed}),
 inserted AS (INSERT INTO contacts ("userId","contactUserId") SELECT $1,id FROM eligible ON CONFLICT ("userId","contactUserId") DO NOTHING RETURNING id)
 SELECT EXISTS (SELECT 1 FROM eligible) AS ok`;
export type ContactProfile = {id:string;name:string;image:string|null;about:string|null;phoneNumber:string|null;added:boolean};
