import { Router } from "express";
import { db } from "@workspace/db";
import {
  conversationsTable,
  conversationParticipantsTable,
  messagesTable,
  messageReadsTable,
  usersTable,
} from "@workspace/db/schema";
import { and, eq, inArray, desc, sql } from "drizzle-orm";
import { nanoid } from "nanoid";

const router: Router = Router();

// List conversations for a user (with last message preview & unread count)
router.get("/", async (req, res) => {
  const userId = String(req.query["userId"] || "");
  if (!userId) {
    res.status(400).json({ error: "userId required" });
    return;
  }
  try {
    const rows = await db
      .select({ conversationId: conversationParticipantsTable.conversationId })
      .from(conversationParticipantsTable)
      .where(eq(conversationParticipantsTable.userId, userId));
    const ids = rows.map((r) => r.conversationId);
    if (ids.length === 0) {
      res.json([]);
      return;
    }

    const convs = await db
      .select()
      .from(conversationsTable)
      .where(inArray(conversationsTable.id, ids));

    const allParticipants = await db
      .select()
      .from(conversationParticipantsTable)
      .where(inArray(conversationParticipantsTable.conversationId, ids));

    const participantUserIds = Array.from(new Set(allParticipants.map((p) => p.userId)));
    const users = participantUserIds.length
      ? await db.select().from(usersTable).where(inArray(usersTable.id, participantUserIds))
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    // Last message per conversation
    const lastMessages: Record<string, typeof messagesTable.$inferSelect | null> = {};
    for (const cid of ids) {
      const last = await db
        .select()
        .from(messagesTable)
        .where(eq(messagesTable.conversationId, cid))
        .orderBy(desc(messagesTable.createdAt))
        .limit(1);
      lastMessages[cid] = last[0] ?? null;
    }

    // Unread count per conversation
    const unread: Record<string, number> = {};
    for (const cid of ids) {
      const result = await db.execute(
        sql`SELECT COUNT(*)::int AS c FROM ${messagesTable} m
            WHERE m.conversation_id = ${cid}
              AND m.sender_id <> ${userId}
              AND NOT EXISTS (
                SELECT 1 FROM ${messageReadsTable} r
                WHERE r.message_id = m.id AND r.user_id = ${userId}
              )`
      );
      const row = (result.rows[0] as { c: number } | undefined);
      unread[cid] = row?.c ?? 0;
    }

    const out = convs
      .map((c) => {
        const participants = allParticipants
          .filter((p) => p.conversationId === c.id)
          .map((p) => userMap.get(p.userId))
          .filter(Boolean);
        return {
          ...c,
          participants,
          lastMessage: lastMessages[c.id],
          unreadCount: unread[c.id] ?? 0,
        };
      })
      .sort((a, b) => {
        const at = a.lastMessage?.createdAt ?? a.lastMessageAt;
        const bt = b.lastMessage?.createdAt ?? b.lastMessageAt;
        return new Date(bt).getTime() - new Date(at).getTime();
      });

    res.json(out);
  } catch (err) {
    req.log.error({ err }, "list conversations error");
    res.status(500).json({ error: "server error" });
  }
});

// Create conversation (1-on-1 or group)
router.post("/", async (req, res) => {
  const { participantIds, isGroup, name, createdBy, avatar } = req.body as {
    participantIds: string[];
    isGroup?: boolean;
    name?: string;
    createdBy: string;
    avatar?: string;
  };
  if (!createdBy || !Array.isArray(participantIds) || participantIds.length === 0) {
    res.status(400).json({ error: "missing fields" });
    return;
  }
  const allIds = Array.from(new Set([...participantIds, createdBy]));

  try {
    // For 1-on-1, check if conversation already exists
    if (!isGroup && allIds.length === 2) {
      const existing = await db.execute(
        sql`SELECT c.id FROM ${conversationsTable} c
            WHERE c.is_group = false
              AND (SELECT COUNT(*) FROM ${conversationParticipantsTable} cp WHERE cp.conversation_id = c.id) = 2
              AND EXISTS (SELECT 1 FROM ${conversationParticipantsTable} cp WHERE cp.conversation_id = c.id AND cp.user_id = ${allIds[0]})
              AND EXISTS (SELECT 1 FROM ${conversationParticipantsTable} cp WHERE cp.conversation_id = c.id AND cp.user_id = ${allIds[1]})
            LIMIT 1`
      );
      const row = existing.rows[0] as { id: string } | undefined;
      if (row?.id) {
        const conv = await db.select().from(conversationsTable).where(eq(conversationsTable.id, row.id));
        res.json(conv[0]);
        return;
      }
    }

    const id = nanoid();
    const created = new Date();
    await db.insert(conversationsTable).values({
      id,
      isGroup: !!isGroup,
      name: name ?? null,
      avatar: avatar ?? null,
      createdBy,
      lastMessageAt: created,
      createdAt: created,
    });
    await db.insert(conversationParticipantsTable).values(
      allIds.map((uid) => ({ conversationId: id, userId: uid }))
    );
    const conv = await db.select().from(conversationsTable).where(eq(conversationsTable.id, id));
    res.json(conv[0]);
  } catch (err) {
    req.log.error({ err }, "create conv error");
    res.status(500).json({ error: "server error" });
  }
});

// Get message history with read receipts
router.get("/:id/messages", async (req, res) => {
  const cid = req.params["id"];
  if (!cid) {
    res.status(400).json({ error: "id required" });
    return;
  }
  try {
    const msgs = await db
      .select()
      .from(messagesTable)
      .where(eq(messagesTable.conversationId, cid))
      .orderBy(messagesTable.createdAt);
    const ids = msgs.map((m) => m.id);
    const reads = ids.length
      ? await db.select().from(messageReadsTable).where(inArray(messageReadsTable.messageId, ids))
      : [];
    const readMap: Record<string, { userId: string; readAt: Date }[]> = {};
    for (const r of reads) {
      if (!readMap[r.messageId]) readMap[r.messageId] = [];
      readMap[r.messageId]!.push({ userId: r.userId, readAt: r.readAt });
    }
    res.json(
      msgs.map((m) => ({
        ...m,
        body: m.deleted ? "" : m.body,
        reads: readMap[m.id] ?? [],
      }))
    );
  } catch (err) {
    req.log.error({ err }, "messages err");
    res.status(500).json({ error: "server error" });
  }
});

// Mark all messages in a conversation as read
router.post("/:id/read", async (req, res) => {
  const cid = req.params["id"];
  const { userId } = req.body as { userId: string };
  if (!cid || !userId) {
    res.status(400).json({ error: "missing fields" });
    return;
  }
  try {
    const msgs = await db
      .select({ id: messagesTable.id })
      .from(messagesTable)
      .where(and(eq(messagesTable.conversationId, cid)));
    if (msgs.length === 0) {
      res.json({ ok: true, count: 0 });
      return;
    }
    const values = msgs.map((m) => ({ messageId: m.id, userId, readAt: new Date() }));
    await db.insert(messageReadsTable).values(values).onConflictDoNothing();
    res.json({ ok: true, count: values.length });
  } catch (err) {
    req.log.error({ err }, "mark read err");
    res.status(500).json({ error: "server error" });
  }
});

export default router;
