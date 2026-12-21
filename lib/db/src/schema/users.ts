import { pgTable, text, timestamp, boolean, integer } from "drizzle-orm/pg-core";

export const usersTable = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  password: text("password"),
  phone: text("phone"),
  bio: text("bio").default("").notNull(),
  avatar: text("avatar"),
  isPrivate: boolean("is_private").default(false).notNull(),
  followersCount: integer("followers_count").default(0).notNull(),
  followingCount: integer("following_count").default(0).notNull(),
  postsCount: integer("posts_count").default(0).notNull(),
  publicKey: text("public_key"),
  online: boolean("online").default(false).notNull(),
  lastSeen: timestamp("last_seen").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  kycStatus: text("kyc_status").default("none").notNull(),
  kycDocUrl: text("kyc_doc_url"),
});

export type User = typeof usersTable.$inferSelect;
export type InsertUser = typeof usersTable.$inferInsert;
