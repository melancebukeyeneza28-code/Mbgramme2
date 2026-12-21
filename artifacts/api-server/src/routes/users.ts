import { Router } from "express";
import { db } from "@workspace/db";
import { usersTable } from "@workspace/db/schema";
import { eq, inArray } from "drizzle-orm";

const router: Router = Router();

// Upsert (sync) a user — used by mobile clients on login
router.post("/sync", async (req, res) => {
  const { id, name, username, email, avatar, publicKey } = req.body as {
    id: string;
    name: string;
    username: string;
    email: string;
    avatar?: string;
    publicKey?: string;
  };
  if (!id || !name) {
    res.status(400).json({ error: "missing fields" });
    return;
  }
  try {
    await db
      .insert(usersTable)
      .values({ id, name, username: username || id, email: email || `${id}@mbgramme.app`, avatar, publicKey })
      .onConflictDoUpdate({
        target: usersTable.id,
        set: { name, username: username || id, email: email || `${id}@mbgramme.app`, avatar, publicKey },
      });
    const row = await db.select().from(usersTable).where(eq(usersTable.id, id));
    const u = row[0];
    // Never expose the password hash
    res.json({
      id: u.id, name: u.name, username: u.username, email: u.email,
      avatar: u.avatar, online: u.online,
    });
  } catch (err) {
    req.log.error({ err }, "user sync err");
    res.status(500).json({ error: "server error" });
  }
});

// List all users (for People / new chat picker)
router.get("/", async (req, res) => {
  try {
    const exclude = String(req.query["exclude"] || "");
    const all = await db.select({
      id: usersTable.id,
      name: usersTable.name,
      username: usersTable.username,
      email: usersTable.email,
      phone: usersTable.phone,
      bio: usersTable.bio,
      avatar: usersTable.avatar,
      isPrivate: usersTable.isPrivate,
      followersCount: usersTable.followersCount,
      followingCount: usersTable.followingCount,
      postsCount: usersTable.postsCount,
      publicKey: usersTable.publicKey,
      online: usersTable.online,
      lastSeen: usersTable.lastSeen,
      createdAt: usersTable.createdAt,
      kycStatus: usersTable.kycStatus,
      kycDocUrl: usersTable.kycDocUrl,
    }).from(usersTable);
    res.json(all.filter((u) => u.id !== exclude));
  } catch (err) {
    req.log.error({ err }, "list users err");
    res.status(500).json({ error: "server error" });
  }
});

// Get specific users by ids (for hydrating participants)
router.post("/by-ids", async (req, res) => {
  const { ids } = req.body as { ids: string[] };
  if (!Array.isArray(ids)) {
    res.status(400).json({ error: "ids required" });
    return;
  }
  if (ids.length === 0) {
    res.json([]);
    return;
  }
  try {
    const rows = await db.select({
      id: usersTable.id,
      name: usersTable.name,
      username: usersTable.username,
      email: usersTable.email,
      phone: usersTable.phone,
      bio: usersTable.bio,
      avatar: usersTable.avatar,
      isPrivate: usersTable.isPrivate,
      followersCount: usersTable.followersCount,
      followingCount: usersTable.followingCount,
      postsCount: usersTable.postsCount,
      publicKey: usersTable.publicKey,
      online: usersTable.online,
      lastSeen: usersTable.lastSeen,
      createdAt: usersTable.createdAt,
      kycStatus: usersTable.kycStatus,
      kycDocUrl: usersTable.kycDocUrl,
    }).from(usersTable).where(inArray(usersTable.id, ids));
    res.json(rows);
  } catch (err) {
    req.log.error({ err }, "users by ids err");
    res.status(500).json({ error: "server error" });
  }
});

export default router;
