import { pgTable, text, timestamp, boolean } from "drizzle-orm/pg-core";

export const notificationsTable = pgTable("notifications", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  // "message" | "like" | "comment" | "follow" | "system" | "marketplace" | "live"
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  // optional reference id (conversation id, post id, etc.)
  refId: text("ref_id"),
  read: boolean("read").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type DBNotification = typeof notificationsTable.$inferSelect;
export type InsertNotification = typeof notificationsTable.$inferInsert;
