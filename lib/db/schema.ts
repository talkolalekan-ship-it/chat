import { boolean, pgTable, serial, text, timestamp, unique } from "drizzle-orm/pg-core";

export const user = pgTable("user", {
  id: text("id").primaryKey(), name: text("name").notNull(),
  email: text("email").notNull().unique(), emailVerified: boolean("emailVerified").notNull().default(false),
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
  id: serial("id").primaryKey(), userId: text("userId").notNull(), contactUserId: text("contactUserId").notNull(),
  nickname: text("nickname"), createdAt: timestamp("createdAt").notNull().defaultNow()
}, (t) => [unique().on(t.userId, t.contactUserId)]);
export const messages = pgTable("messages", {
  id: serial("id").primaryKey(), senderId: text("senderId").notNull(), recipientId: text("recipientId").notNull(),
  body: text("body").notNull(), readAt: timestamp("readAt"), createdAt: timestamp("createdAt").notNull().defaultNow()
});