/**
 * Auth routes — backed by Replit PostgreSQL via Drizzle ORM.
 *
 * No Supabase. No rate limits. No email confirmation.
 * Passwords are hashed with bcrypt (cost 12).
 * Login supports: email, @username, or phone number.
 */
import { Router } from "express";
import bcrypt from "bcryptjs";
import { nanoid } from "nanoid";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, ilike, isNotNull, isNull, lt, or } from "drizzle-orm";
import { db } from "@workspace/db";
import { passwordResetTokensTable, usersTable } from "@workspace/db/schema";
import type { User } from "@workspace/db/schema";
import {
  createAdminToken,
  isAdminEmail,
  isConfiguredAdminPassword,
} from "../lib/admin-auth.js";
import { createUserSessionToken } from "../lib/user-auth.js";
import { sendPasswordResetEmail } from "../lib/email.js";

const router = Router();
const ADMIN_EMAIL = "melancebukeyeneza28@gmail.com";
const SALT_ROUNDS = 12;
const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;

/* ── helpers ─────────────────────────────────────────────────────────── */

function rowToUser(u: User) {
  return {
    id:            u.id,
    name:          u.name,
    username:      u.username,
    email:         u.email,
    phone:         u.phone ?? undefined,
    bio:           u.bio ?? "",
    avatar:        u.avatar ?? undefined,
    followers:     u.followersCount,
    following:     u.followingCount,
    postsCount:    u.postsCount,
    isPrivate:     u.isPrivate,
    isAdmin:       u.email === ADMIN_EMAIL,
    kycStatus:     (u.kycStatus as "none" | "pending" | "verified") ?? "none",
    createdAt:     u.createdAt.toISOString(),
  };
}

/* ── POST /api/auth/signup ───────────────────────────────────────────── */
router.post("/signup", async (req, res) => {
  const { name, username, email, phone, password } = req.body as {
    name?: string; username?: string; email?: string; phone?: string; password?: string;
  };

  if (!name?.trim() || !username?.trim() || !email?.trim() || !password) {
    res.status(400).json({ error: "name, username, email and password are required" });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters" });
    return;
  }

  const cleanEmail    = email.trim().toLowerCase();
  const cleanUsername = username.trim().toLowerCase().replace(/\s/g, "");

  // Check unique email
  const [byEmail] = await db.select({ id: usersTable.id })
    .from(usersTable).where(eq(usersTable.email, cleanEmail)).limit(1);
  if (byEmail) { res.status(409).json({ error: "EMAIL_TAKEN" }); return; }

  // Check unique username
  const [byUsername] = await db.select({ id: usersTable.id })
    .from(usersTable).where(eq(usersTable.username, cleanUsername)).limit(1);
  if (byUsername) { res.status(409).json({ error: "USERNAME_TAKEN" }); return; }

  const hashed = await bcrypt.hash(password, SALT_ROUNDS);
  const id     = nanoid(21);

  await db.insert(usersTable).values({
    id,
    name:     name.trim(),
    username: cleanUsername,
    email:    cleanEmail,
    phone:    phone?.trim() || null,
    password: hashed,
    bio:      "",
    isPrivate: false,
    followersCount: 0,
    followingCount: 0,
    postsCount:     0,
    kycStatus:      "none",
    online:         true,
  });

  const [created] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  res.json({
    user: {
      ...rowToUser(created!),
      sessionToken: createUserSessionToken(id),
    },
  });
});

/* ── POST /api/auth/login ────────────────────────────────────────────── */
router.post("/login", async (req, res) => {
  const { identifier, password } = req.body as { identifier?: string; password?: string };
  if (!identifier?.trim() || !password) {
    res.status(400).json({ error: "identifier and password are required" });
    return;
  }

  const raw = identifier.trim().toLowerCase();

  // Resolve identifier → user row
  // Supports: email, @username, plain username, or phone number
  let user: User | undefined;

  if (raw.includes("@") && !raw.startsWith("@")) {
    // looks like an email
    const [row] = await db.select().from(usersTable).where(eq(usersTable.email, raw)).limit(1);
    user = row;
  } else {
    // username (strip leading @) or phone
    const handle = raw.startsWith("@") ? raw.slice(1) : raw;
    const [row] = await db.select().from(usersTable).where(
      or(eq(usersTable.username, handle), eq(usersTable.phone, raw))
    ).limit(1);
    user = row;
  }

  if (!user) {
    res.status(401).json({ error: "No account found with that email or username." });
    return;
  }

  if (!user.password) {
    // Legacy account with no password — set it now
    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    await db.update(usersTable).set({ password: hashed }).where(eq(usersTable.id, user.id));
    user = { ...user, password: hashed };
  }

  const passwordHash = user.password;
  if (!passwordHash) {
    res.status(500).json({ error: "Account password is unavailable." });
    return;
  }
  const valid = await bcrypt.compare(password, passwordHash)
    || (isAdminEmail(user.email) && isConfiguredAdminPassword(password));
  if (!valid) {
    res.status(401).json({ error: "Incorrect password." });
    return;
  }

  // Mark online
  await db.update(usersTable).set({ online: true, lastSeen: new Date() }).where(eq(usersTable.id, user.id));

  const publicUser = rowToUser(user);
  res.json({
    user: isAdminEmail(user.email)
      ? {
          ...publicUser,
          adminToken: createAdminToken(user.id),
          sessionToken: createUserSessionToken(user.id),
        }
      : { ...publicUser, sessionToken: createUserSessionToken(user.id) },
  });
});

/* ── GET /api/auth/profile/:userId ──────────────────────────────────── */
router.get("/profile/:userId", async (req, res) => {
  const [user] = await db.select().from(usersTable)
    .where(eq(usersTable.id, req.params["userId"]!)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }
  res.json({ user: rowToUser(user) });
});

/* ── PATCH /api/auth/profile ─────────────────────────────────────────── */
router.patch("/profile", async (req, res) => {
  const { userId, name, username, bio, avatar, isPrivate, kycStatus, phone } = req.body as {
    userId?: string; name?: string; username?: string; bio?: string;
    avatar?: string; isPrivate?: boolean; kycStatus?: string; phone?: string;
  };

  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  // If username is changing, check uniqueness
  if (username) {
    const clean = username.trim().toLowerCase();
    const [existing] = await db.select({ id: usersTable.id })
      .from(usersTable).where(eq(usersTable.username, clean)).limit(1);
    if (existing && existing.id !== userId) {
      res.status(409).json({ error: "USERNAME_TAKEN" }); return;
    }
  }

  const updates: Partial<typeof usersTable.$inferInsert> = {};
  if (name      !== undefined) updates.name      = name.trim();
  if (username  !== undefined) updates.username  = username.trim().toLowerCase();
  if (bio       !== undefined) updates.bio       = bio;
  if (avatar    !== undefined) updates.avatar    = avatar;
  if (isPrivate !== undefined) updates.isPrivate = isPrivate;
  if (kycStatus !== undefined) updates.kycStatus = kycStatus;
  if (phone     !== undefined) updates.phone     = phone;

  if (Object.keys(updates).length > 0) {
    await db.update(usersTable).set(updates).where(eq(usersTable.id, userId));
  }

  const [updated] = await db.select().from(usersTable)
    .where(eq(usersTable.id, userId)).limit(1);
  if (!updated) { res.status(404).json({ error: "User not found" }); return; }

  res.json({ user: rowToUser(updated) });
});

/* ── POST /api/auth/change-password ─────────────────────────────────── */
router.post("/change-password", async (req, res) => {
  const { userId, currentPassword, newPassword } = req.body as {
    userId?: string; currentPassword?: string; newPassword?: string;
  };
  if (!userId || !newPassword) {
    res.status(400).json({ error: "userId and newPassword required" }); return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters" }); return;
  }

  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user) { res.status(404).json({ error: "User not found" }); return; }

  // If account already has a password, verify the current one
  if (user.password && currentPassword) {
    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) { res.status(401).json({ error: "Current password is incorrect" }); return; }
  }

  const hashed = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await db.update(usersTable).set({ password: hashed }).where(eq(usersTable.id, userId));
  res.json({ ok: true });
});

/* ── POST /api/auth/reset-password ──────────────────────────────────── */
router.post("/reset-password", async (req, res) => {
  const { email } = req.body as { email?: string };
  if (!email) { res.status(400).json({ error: "email required" }); return; }

  const [user] = await db.select({ id: usersTable.id, email: usersTable.email })
    .from(usersTable).where(eq(usersTable.email, email.trim().toLowerCase())).limit(1);

  // Do not reveal whether an email is registered.
  if (!user) {
    res.json({ ok: true });
    return;
  }

  const cooldownSince = new Date(Date.now() - 60 * 1000);
  const [recentRequest] = await db.select({ id: passwordResetTokensTable.id })
    .from(passwordResetTokensTable)
    .where(and(
      eq(passwordResetTokensTable.userId, user.id),
      gt(passwordResetTokensTable.createdAt, cooldownSince),
      gt(passwordResetTokensTable.expiresAt, new Date()),
      isNull(passwordResetTokensTable.usedAt),
    ))
    .limit(1);
  if (recentRequest) {
    res.json({ ok: true });
    return;
  }

  await db.delete(passwordResetTokensTable).where(or(
    lt(passwordResetTokensTable.expiresAt, new Date()),
    isNotNull(passwordResetTokensTable.usedAt),
  ));

  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

  await db.delete(passwordResetTokensTable)
    .where(and(eq(passwordResetTokensTable.userId, user.id), isNull(passwordResetTokensTable.usedAt)));
  await db.insert(passwordResetTokensTable).values({
    id: nanoid(21),
    userId: user.id,
    tokenHash,
    expiresAt,
  });

  try {
    const configuredAppUrl = process.env.MBGRAMME_APP_URL?.trim();
    const expoDevDomain = process.env.REPLIT_EXPO_DEV_DOMAIN?.trim();
    const appBaseUrl = configuredAppUrl || (expoDevDomain ? `https://${expoDevDomain}` : "");
    const parsedBaseUrl = new URL(appBaseUrl);
    if (parsedBaseUrl.protocol !== "https:") {
      throw new Error("Password reset links require an HTTPS app URL");
    }
    parsedBaseUrl.pathname = `${parsedBaseUrl.pathname.replace(/\/+$/, "")}/reset-password`;
    parsedBaseUrl.search = "";
    parsedBaseUrl.hash = "";
    parsedBaseUrl.searchParams.set("token", rawToken);
    const resetUrl = parsedBaseUrl.toString();

    await sendPasswordResetEmail(user.email, resetUrl);
    res.json({ ok: true });
  } catch (error) {
    req.log.error({ err: error }, "password reset email failed");
    await db.delete(passwordResetTokensTable).where(eq(passwordResetTokensTable.tokenHash, tokenHash));
    res.json({ ok: true });
  }
});

/* ── POST /api/auth/reset-password/confirm ───────────────────────────── */
router.post("/reset-password/confirm", async (req, res) => {
  const { token, newPassword } = req.body as { token?: string; newPassword?: string };
  if (!token || !newPassword) {
    res.status(400).json({ error: "token and newPassword are required" });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ error: "Password must be at least 6 characters" });
    return;
  }

  const tokenHash = createHash("sha256").update(token).digest("hex");
  const [resetToken] = await db.select()
    .from(passwordResetTokensTable)
    .where(and(
      eq(passwordResetTokensTable.tokenHash, tokenHash),
      gt(passwordResetTokensTable.expiresAt, new Date()),
      isNull(passwordResetTokensTable.usedAt),
    ))
    .limit(1);

  if (!resetToken) {
    res.status(400).json({ error: "This reset link is invalid or has expired." });
    return;
  }

  const hashed = await bcrypt.hash(newPassword, SALT_ROUNDS);
  const result = await db.transaction(async (tx) => {
    const consumed = await tx.update(passwordResetTokensTable)
      .set({ usedAt: new Date() })
      .where(and(
        eq(passwordResetTokensTable.id, resetToken.id),
        gt(passwordResetTokensTable.expiresAt, new Date()),
        isNull(passwordResetTokensTable.usedAt),
      ))
      .returning({ id: passwordResetTokensTable.id });
    if (consumed.length === 0) return false;

    await tx.update(usersTable)
      .set({ password: hashed })
      .where(eq(usersTable.id, resetToken.userId));
    return true;
  });
  if (!result) {
    res.status(400).json({ error: "This reset link has already been used." });
    return;
  }
  res.json({ ok: true });
});

/* ── POST /api/auth/lookup ───────────────────────────────────────────── */
router.post("/lookup", async (req, res) => {
  const { query } = req.body as { query?: string };
  if (!query?.trim()) { res.status(400).json({ error: "query required" }); return; }
  const q = query.trim().toLowerCase();
  const rows = await db.select({
    id: usersTable.id,
    name: usersTable.name,
    username: usersTable.username,
    email: usersTable.email,
    avatar: usersTable.avatar,
  }).from(usersTable).where(
    or(
      ilike(usersTable.username, `%${q}%`),
      ilike(usersTable.name, `%${q}%`),
      ilike(usersTable.email, `%${q}%`),
    )
  ).limit(20);
  res.json({ users: rows });
});

export default router;
