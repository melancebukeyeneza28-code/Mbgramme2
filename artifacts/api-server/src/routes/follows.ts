import { Router } from "express";
import { eq, and, inArray, sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { followsTable, usersTable } from "@workspace/db/schema";

const router = Router();

/* ── POST /api/follows/toggle ────────────────────────────────────────── */
router.post("/toggle", async (req, res) => {
  const { followerId, followingId } = req.body as {
    followerId?: string; followingId?: string;
  };
  if (!followerId || !followingId) {
    res.status(400).json({ error: "followerId and followingId required" }); return;
  }
  if (followerId === followingId) {
    res.status(400).json({ error: "Cannot follow yourself" }); return;
  }

  const [existing] = await db.select()
    .from(followsTable)
    .where(and(
      eq(followsTable.followerId,  followerId),
      eq(followsTable.followingId, followingId),
    )).limit(1);

  if (existing) {
    await db.delete(followsTable).where(and(
      eq(followsTable.followerId,  followerId),
      eq(followsTable.followingId, followingId),
    ));
    await db.update(usersTable)
      .set({ followingCount: sql`GREATEST(${usersTable.followingCount} - 1, 0)` })
      .where(eq(usersTable.id, followerId)).catch(() => {});
    await db.update(usersTable)
      .set({ followersCount: sql`GREATEST(${usersTable.followersCount} - 1, 0)` })
      .where(eq(usersTable.id, followingId)).catch(() => {});
    res.json({ isFollowing: false });
  } else {
    await db.insert(followsTable)
      .values({ followerId, followingId })
      .onConflictDoNothing();
    await db.update(usersTable)
      .set({ followingCount: sql`${usersTable.followingCount} + 1` })
      .where(eq(usersTable.id, followerId)).catch(() => {});
    await db.update(usersTable)
      .set({ followersCount: sql`${usersTable.followersCount} + 1` })
      .where(eq(usersTable.id, followingId)).catch(() => {});
    res.json({ isFollowing: true });
  }
});

/* ── GET /api/follows/status ─────────────────────────────────────────── */
router.get("/status", async (req, res) => {
  const { followerId, followingId } = req.query as {
    followerId?: string; followingId?: string;
  };
  if (!followerId || !followingId) {
    res.status(400).json({ error: "followerId and followingId required" }); return;
  }
  const [row] = await db.select()
    .from(followsTable)
    .where(and(
      eq(followsTable.followerId,  followerId),
      eq(followsTable.followingId, followingId),
    )).limit(1);
  res.json({ isFollowing: !!row });
});

/* ── GET /api/follows/followers/:userId ──────────────────────────────── */
router.get("/followers/:userId", async (req, res) => {
  const rows = await db.select({ followerId: followsTable.followerId })
    .from(followsTable)
    .where(eq(followsTable.followingId, req.params["userId"]!));

  const ids = rows.map((r) => r.followerId);
  const users = ids.length
    ? await db.select({
        id: usersTable.id, name: usersTable.name,
        username: usersTable.username, avatar: usersTable.avatar,
      }).from(usersTable).where(inArray(usersTable.id, ids))
    : [];

  res.json({ followers: users, count: users.length });
});

/* ── GET /api/follows/following/:userId ──────────────────────────────── */
router.get("/following/:userId", async (req, res) => {
  const rows = await db.select({ followingId: followsTable.followingId })
    .from(followsTable)
    .where(eq(followsTable.followerId, req.params["userId"]!));

  const ids = rows.map((r) => r.followingId);
  const users = ids.length
    ? await db.select({
        id: usersTable.id, name: usersTable.name,
        username: usersTable.username, avatar: usersTable.avatar,
      }).from(usersTable).where(inArray(usersTable.id, ids))
    : [];

  res.json({ following: users, count: users.length });
});

export default router;
