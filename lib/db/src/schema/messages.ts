import { pgTable, text, timestamp, primaryKey, boolean } from "drizzle-orm/pg-core";

export const messagesTable = pgTable("messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  senderId: text("sender_id").notNull(),
  // E2EE: ciphertext (base64). For group chat we store plaintext (encrypted at rest only).
  body: text("body").notNull(),
  // Encryption nonce when E2EE is used (1-on-1)
  nonce: text("nonce"),
  // "text" | "image" | "video" | "file"
  kind: text("kind").default("text").notNull(),
  mediaUrl: text("media_url"),
  mediaName: text("media_name"),
  replyToId: text("reply_to_id"),
  deleted: boolean("deleted").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const messageReadsTable = pgTable(
  "message_reads",
  {
    messageId: text("message_id").notNull(),
    userId: text("user_id").notNull(),
    readAt: timestamp("read_at").defaultNow().notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.messageId, t.userId] }),
  })
);

export type Message = typeof messagesTable.$inferSelect;
export type InsertMessage = typeof messagesTable.$inferInsert;
export type MessageRead = typeof messageReadsTable.$inferSelect;
