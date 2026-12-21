import { pgTable, text, timestamp, boolean, primaryKey } from "drizzle-orm/pg-core";

export const conversationsTable = pgTable("conversations", {
  id: text("id").primaryKey(),
  isGroup: boolean("is_group").default(false).notNull(),
  name: text("name"),
  avatar: text("avatar"),
  createdBy: text("created_by").notNull(),
  lastMessageAt: timestamp("last_message_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const conversationParticipantsTable = pgTable(
  "conversation_participants",
  {
    conversationId: text("conversation_id").notNull(),
    userId: text("user_id").notNull(),
    joinedAt: timestamp("joined_at").defaultNow().notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.conversationId, t.userId] }),
  })
);

export type Conversation = typeof conversationsTable.$inferSelect;
export type InsertConversation = typeof conversationsTable.$inferInsert;
export type ConversationParticipant = typeof conversationParticipantsTable.$inferSelect;
