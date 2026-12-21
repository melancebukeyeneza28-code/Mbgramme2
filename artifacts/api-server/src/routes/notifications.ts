import { Router } from "express";
import { db } from "@workspace/db";
import { notificationsTable } from "@workspace/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { nanoid } from "nanoid";

const router: Router = Router();

router.get("/", async (req, res) => {
  const userId = String(req.query["userId"] || "");
  if (!userId) {
    res.status(400).json({ error: "userId required" });
    return;
  }
  try {
    const rows = await db
      .select()
      .from(notificationsTable)
      .where(eq(notificationsTable.userId, userId))
      .orderBy(desc(notificationsTable.createdAt))
      .limit(100);
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, "notifs err");
    res.status(500).json({ error: "server error" });
  }
});

router.post("/", async (req, res) => {
  const { userId, type, title, body, refId } = req.body as {
    userId: string;
    type: string;
    title: string;
    body: string;
    refId?: string;
  };
  if (!userId || !type || !title || !body) {
    res.status(400).json({ error: "missing fields" });
    return;
  }
  try {
    const id = nanoid();
    await db.insert(notificationsTable).values({ id, userId, type, title, body, refId });
    res.json({ ok: true, id });
  } catch (err) {
    req.log.error({ err }, "create notif err");
    res.status(500).json({ error: "server error" });
  }
});

router.post("/mark-read", async (req, res) => {
  const { userId, id } = req.body as { userId: string; id?: string };
  if (!userId) {
    res.status(400).json({ error: "userId required" });
    return;
  }
  try {
    if (id) {
      await db
        .update(notificationsTable)
        .set({ read: true })
        .where(and(eq(notificationsTable.id, id), eq(notificationsTable.userId, userId)));
    } else {
      await db
        .update(notificationsTable)
        .set({ read: true })
        .where(eq(notificationsTable.userId, userId));
    }
    res.json({ ok: true });
  } catch (err) {
    req.log.error({ err }, "notif read err");
    res.status(500).json({ error: "server error" });
  }
});

export default router;
