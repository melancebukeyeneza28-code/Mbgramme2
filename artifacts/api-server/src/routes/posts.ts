import { Router } from "express";
import { nanoid } from "nanoid";
import { eq, and, desc, inArray, sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { postsTable, postLikesTable, usersTable } from "@workspace/db/schema";
import { isAdminTokenValid } from "../lib/admin-auth.js";

const router = Router();

function extractHashtags(text: string): string[] {
  return (text.match(/#\w+/g) ?? []).map((t) => t.toLowerCase());
}

/* ── GET /api/posts ──────────────────────────────────────────────────── */
router.get("/", async (req, res) => {
  const { userId, limit = "50", offset = "0" } = req.query as {
    userId?: string; limit?: string; offset?: string;
  };

  const allPosts = await db
    .select()
    .from(postsTable)
    .orderBy(desc(postsTable.createdAt))
    .limit(Math.min(Number(limit), 200))
    .offset(Number(offset));

  const filtered = userId
    ? allPosts.filter((p) => p.authorId === userId)
    : allPosts;

  const authorIds = [...new Set(filtered.map((p) => p.authorId))];
  const authors = authorIds.length
    ? await db.select({
        id: usersTable.id, name: usersTable.name,
        username: usersTable.username, avatar: usersTable.avatar,
      }).from(usersTable).where(inArray(usersTable.id, authorIds))
    : [];
  const authorMap = Object.fromEntries(authors.map((a) => [a.id, a]));

  const postIds = filtered.map((p) => p.id);
  const likes = postIds.length
    ? await db.select().from(postLikesTable).where(inArray(postLikesTable.postId, postIds))
    : [];
  const likesByPost: Record<string, string[]> = {};
  for (const like of likes) {
    if (!likesByPost[like.postId]) likesByPost[like.postId] = [];
    likesByPost[like.postId]!.push(like.userId);
  }

  const result = filtered.map((p) => {
    const author = authorMap[p.authorId];
    return {
      id:           p.id,
      userId:       p.authorId,
      userName:     author?.name     ?? "Unknown",
      userUsername: author?.username ?? "unknown",
      userAvatar:   author?.avatar   ?? undefined,
      text:         p.content,
      imageUri:     p.imageUri       ?? undefined,
      hashtags:     extractHashtags(p.content),
      likes:        likesByPost[p.id] ?? [],
      comments:     [],
      shadowbanned: false,
      createdAt:    p.createdAt.toISOString(),
    };
  });

  res.json({ posts: result });
});

/* ── POST /api/posts ─────────────────────────────────────────────────── */
router.post("/", async (req, res) => {
  const { userId, text, imageUri } = req.body as {
    userId?: string; text?: string; imageUri?: string;
  };
  if (!userId || !text?.trim()) {
    res.status(400).json({ error: "userId and text required" }); return;
  }

  const id = nanoid(21);
  await db.insert(postsTable).values({
    id,
    authorId:  userId,
    content:   text.trim(),
    imageUri:  imageUri ?? null,
    likesCount: 0,
    commentsCount: 0,
  });

  await db.update(usersTable)
    .set({ postsCount: sql`${usersTable.postsCount} + 1` })
    .where(eq(usersTable.id, userId))
    .catch(() => {});

  const [row] = await db.select().from(postsTable).where(eq(postsTable.id, id));
  const [author] = await db.select({
    id: usersTable.id, name: usersTable.name,
    username: usersTable.username, avatar: usersTable.avatar,
  }).from(usersTable).where(eq(usersTable.id, userId));

  res.json({
    post: {
      id,
      userId,
      userName:     author?.name     ?? "Unknown",
      userUsername: author?.username ?? "unknown",
      userAvatar:   author?.avatar   ?? undefined,
      text:         row!.content,
      imageUri:     row!.imageUri    ?? undefined,
      hashtags:     extractHashtags(row!.content),
      likes:        [],
      comments:     [],
      shadowbanned: false,
      createdAt:    row!.createdAt.toISOString(),
    },
  });
});

/* ── DELETE /api/posts/:id ───────────────────────────────────────────── */
router.delete("/:id", async (req, res) => {
  const { userId } = req.body as { userId?: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  const [post] = await db.select({ authorId: postsTable.authorId })
    .from(postsTable).where(eq(postsTable.id, req.params["id"]!));

  if (!post) { res.status(404).json({ error: "Post not found" }); return; }
  if (post.authorId !== userId) { res.status(403).json({ error: "Not your post" }); return; }

  await db.delete(postLikesTable).where(eq(postLikesTable.postId, req.params["id"]!));
  await db.delete(postsTable).where(eq(postsTable.id, req.params["id"]!));

  await db.update(usersTable)
    .set({ postsCount: sql`GREATEST(${usersTable.postsCount} - 1, 0)` })
    .where(eq(usersTable.id, userId))
    .catch(() => {});

  res.json({ ok: true });
});

/* ── POST /api/posts/:id/like ────────────────────────────────────────── */
router.post("/:id/like", async (req, res) => {
  const { userId } = req.body as { userId?: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  const postId = req.params["id"]!;

  const [existing] = await db.select()
    .from(postLikesTable)
    .where(and(eq(postLikesTable.postId, postId), eq(postLikesTable.userId, userId)));

  if (existing) {
    await db.delete(postLikesTable)
      .where(eq(postLikesTable.postId, postId));
  } else {
    await db.insert(postLikesTable).values({ postId, userId }).onConflictDoNothing();
  }

  const allLikes = await db.select({ userId: postLikesTable.userId })
    .from(postLikesTable).where(eq(postLikesTable.postId, postId));
  const likedBy = allLikes.map((l) => l.userId);

  await db.update(postsTable)
    .set({ likesCount: likedBy.length })
    .where(eq(postsTable.id, postId))
    .catch(() => {});

  res.json({ liked: !existing, likedBy });
});

/* ── POST /api/posts/:id/shadowban ───────────────────────────────────── */
router.post("/:id/shadowban", async (req, res) => {
  if (!isAdminTokenValid(req.headers["x-admin-token"] as string | undefined)) {
    res.status(403).json({ error: "Admin access required" }); return;
  }
  await db.delete(postsTable).where(eq(postsTable.id, req.params["id"]!));
  res.json({ ok: true });
});

export default router;
