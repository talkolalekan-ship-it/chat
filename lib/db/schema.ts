import { boolean, date, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, unique, uuid, uniqueIndex } from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id").primaryKey(), name: text("name").notNull(),
  email: text("email").notNull().unique(), username: text("username").unique(), displayUsername: text("displayUsername"), emailVerified: boolean("emailVerified").notNull().default(false),
  image: text("image"), phoneNumber: text("phoneNumber").unique(), about: text("about"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow()
});
export const session = pgTable("session", {
  id: text("id").primaryKey(), expiresAt: timestamp("expiresAt").notNull(),
  token: text("token").notNull().unique(), createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow(), ipAddress: text("ipAddress"),
  userAgent: text("userAgent"), userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" })
});
export const account = pgTable("account", {
  id: text("id").primaryKey(), accountId: text("accountId").notNull(), providerId: text("providerId").notNull(),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("accessToken"), refreshToken: text("refreshToken"), idToken: text("idToken"),
  accessTokenExpiresAt: timestamp("accessTokenExpiresAt"), refreshTokenExpiresAt: timestamp("refreshTokenExpiresAt"),
  scope: text("scope"), password: text("password"), createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow()
});
export const verification = pgTable("verification", {
  id: text("id").primaryKey(), identifier: text("identifier").notNull(), value: text("value").notNull(),
  expiresAt: timestamp("expiresAt").notNull(), createdAt: timestamp("createdAt").defaultNow(),
  updatedAt: timestamp("updatedAt").defaultNow()
});
export const contacts = pgTable("contacts", {
  id: serial("id").primaryKey(), userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  contactUserId: text("contactUserId").notNull().references(() => user.id, { onDelete: "cascade" }),
  nickname: text("nickname"), createdAt: timestamp("createdAt").notNull().defaultNow()
}, (t) => [unique().on(t.userId, t.contactUserId)]);
export const chatGroups = pgTable("chat_groups", {
  id: serial("id").primaryKey(), name: text("name").notNull(), description: text("description"),
  createdBy: text("createdBy").notNull().references(() => user.id, { onDelete: "cascade" }),
  image: text("image"), createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow()
});
export const groupMembers = pgTable("group_members", {
  id: serial("id").primaryKey(), groupId: integer("groupId").notNull().references(() => chatGroups.id, { onDelete: "cascade" }),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("member"), joinedAt: timestamp("joinedAt").notNull().defaultNow()
}, (t) => [unique().on(t.groupId, t.userId), index("group_members_user_idx").on(t.userId)]);
export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  senderId: text("senderId").notNull().references(() => user.id, { onDelete: "cascade" }),
  recipientId: text("recipientId").references(() => user.id, { onDelete: "cascade" }),
  groupId: integer("groupId").references(() => chatGroups.id, { onDelete: "cascade" }),
  clientIntentId: uuid("clientIntentId"), clientIntentHash: text("clientIntentHash"),
  body: text("body").notNull(), attachmentUrl: text("attachmentUrl"), attachmentType: text("attachmentType"), attachmentName: text("attachmentName"), attachmentSize: integer("attachmentSize"), readAt: timestamp("readAt"), editedAt: timestamp("editedAt"), deletedAt: timestamp("deletedAt"), replyToId: integer("replyToId"), forwardedFromId: integer("forwardedFromId"),
  createdAt: timestamp("createdAt").notNull().defaultNow()
}, (t) => [index("messages_direct_idx").on(t.senderId, t.recipientId, t.createdAt), index("messages_group_idx").on(t.groupId, t.createdAt), uniqueIndex("messages_sender_intent_unique").on(t.senderId,t.clientIntentId)]);
export const messageReactions = pgTable("message_reactions", {
  id: serial("id").primaryKey(), messageId: integer("messageId").notNull().references(() => messages.id, { onDelete: "cascade" }),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  emoji: text("emoji").notNull(), createdAt: timestamp("createdAt").notNull().defaultNow()
}, (t) => [unique().on(t.messageId, t.userId, t.emoji)]);
export const statuses = pgTable("statuses", {
  id: serial("id").primaryKey(), userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  text: text("text"), mediaUrl: text("mediaUrl"), mediaType: text("mediaType").notNull().default("text"), privacy: text("privacy").notNull().default("contacts"),
  createdAt: timestamp("createdAt").notNull().defaultNow(), expiresAt: timestamp("expiresAt").notNull()
}, (t) => [index("statuses_expiry_idx").on(t.expiresAt), index("statuses_user_idx").on(t.userId)]);

export const blockedUsers = pgTable("blocked_users", {
  id: serial("id").primaryKey(),
  blockerId: text("blockerId").notNull().references(() => user.id, { onDelete: "cascade" }),
  blockedId: text("blockedId").notNull().references(() => user.id, { onDelete: "cascade" }),
  createdAt: timestamp("createdAt").notNull().defaultNow()
}, (t) => [unique().on(t.blockerId, t.blockedId), index("blocked_users_blocker_idx").on(t.blockerId)]);
export const userReports = pgTable("user_reports", {
  id: serial("id").primaryKey(),
  reporterId: text("reporterId").notNull().references(() => user.id, { onDelete: "cascade" }),
  reportedUserId: text("reportedUserId").notNull().references(() => user.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  details: text("details"),
  createdAt: timestamp("createdAt").notNull().defaultNow()
}, (t) => [index("user_reports_reported_idx").on(t.reportedUserId, t.createdAt)]);

export const calls = pgTable("calls", {
  id: serial("id").primaryKey(),
  callerId: text("callerId").notNull().references(() => user.id, { onDelete: "cascade" }),
  calleeId: text("calleeId").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  status: text("status").notNull().default("ringing"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  answeredAt: timestamp("answeredAt"),
  endedAt: timestamp("endedAt")
}, (t) => [index("calls_callee_status_idx").on(t.calleeId,t.status),index("calls_caller_idx").on(t.callerId,t.createdAt)]);
export const callSignals = pgTable("call_signals", {
  id: serial("id").primaryKey(),
  callId: integer("callId").notNull().references(() => calls.id, { onDelete: "cascade" }),
  senderId: text("senderId").notNull().references(() => user.id, { onDelete: "cascade" }),
  recipientId: text("recipientId").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  payload: text("payload").notNull(),
  createdAt: timestamp("createdAt").notNull().defaultNow()
}, (t) => [index("call_signals_recipient_idx").on(t.recipientId,t.id)]);

export const userPresence = pgTable("user_presence", {
  id: serial("id").primaryKey(),
  userId: text("userId").notNull().unique().references(() => user.id, { onDelete: "cascade" }),
  lastSeen: timestamp("lastSeen").notNull().defaultNow()
}, (t) => [index("user_presence_last_seen_idx").on(t.lastSeen)]);

export const typingStates = pgTable("typing_states", {
  id: serial("id").primaryKey(),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  recipientId: text("recipientId").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("typing"),
  updatedAt: timestamp("updatedAt").notNull().defaultNow()
}, (t) => [unique().on(t.userId,t.recipientId),index("typing_recipient_idx").on(t.recipientId,t.updatedAt)]);


export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("userAgent"),
  createdAt: timestamp("createdAt").notNull().defaultNow(),
  updatedAt: timestamp("updatedAt").notNull().defaultNow()
}, (t) => [index("push_subscriptions_user_idx").on(t.userId)]);


export const passkey = pgTable("passkey", {
  id: text("id").primaryKey(),
  name: text("name"),
  publicKey: text("publicKey").notNull(),
  userId: text("userId").notNull().references(() => user.id, { onDelete: "cascade" }),
  credentialID: text("credentialID").notNull().unique(),
  counter: integer("counter").notNull(),
  deviceType: text("deviceType").notNull(),
  backedUp: boolean("backedUp").notNull(),
  transports: text("transports"),
  createdAt: timestamp("createdAt").defaultNow(),
  aaguid: text("aaguid")
}, (t) => [index("passkey_user_idx").on(t.userId)]);

// Optional assistant usage quotas; no prompts or replies are stored.
export const chatAssistantQuota = pgTable("chat_assistant_quota", {
  scopeKey: text("scope_key").notNull(),
  dayUtc: date("day_utc").notNull(),
  used: integer("used").notNull(),
}, (table) => [primaryKey({ columns: [table.scopeKey, table.dayUtc] })]);

export const contactProfilePrivacy=pgTable("contact_profile_privacy",{userId:text("userId").primaryKey().references(()=>user.id,{onDelete:"cascade"}),sharePhone:boolean("sharePhone").notNull().default(false)});

// Private, server-only AI history. The SQL migration additionally enables RLS
// and revokes direct API grants. It never references normal conversations.
export const chatAssistantThread = pgTable("chat_assistant_thread", {
  ownerId: text("owner_id").notNull().references(()=>user.id,{onDelete:"cascade"}),
  id: uuid("id").notNull(),
  turns: jsonb("turns").notNull().default([]),
  revision: integer("revision").notNull().default(0),
  updatedAt: timestamp("updated_at",{withTimezone:true}).notNull().defaultNow(),
}, table=>[primaryKey({columns:[table.ownerId,table.id]})]);
