/**
 * Admin routes — /api/admin/*
 * Provides aggregated stats, management actions, and Supabase admin operations.
 * All endpoints require a short-lived token issued after admin login.
 */
import { Router } from "express";
import { db } from "@workspace/db";
import { LiveKitAPI } from "livekit-server-sdk";
import { postsTable, postLikesTable, productsTable, usersTable } from "@workspace/db/schema";
import { asc, desc, eq, ilike, or, sql } from "drizzle-orm";
import { supabaseAdmin as sb, supabaseReady, toSupabaseUuid, ensureSupabaseProfile } from "../lib/supabase.js";
import { logger } from "../lib/logger.js";
import { getIo } from "../lib/sockets.js";
import { isAdminTokenValid } from "../lib/admin-auth.js";

const router = Router();

const ADMIN_EMAIL = "melancebukeyeneza28@gmail.com";

function isAdmin(req: any): boolean {
  return isAdminTokenValid(req.headers["x-admin-token"] as string | undefined);
}

function deny(res: any) {
  res.status(403).json({ error: "Admin access required" });
}
function noSb(res: any) {
  res.status(503).json({ error: "Supabase not configured" });
}

function adminLiveKit() {
  const rawUrl = process.env.LIVEKIT_URL?.trim().replace(/\/+$/, "");
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const secret = process.env.LIVEKIT_API_SECRET?.trim();
  if (!rawUrl || !apiKey || !secret) return undefined;
  const host = rawUrl.startsWith("wss://")
    ? rawUrl.replace(/^wss:/, "https:")
    : rawUrl.startsWith("ws://")
      ? rawUrl.replace(/^ws:/, "http:")
      : rawUrl;
  if (!/^https?:\/\//.test(host)) return undefined;
  return new LiveKitAPI({ host, apiKey, secret });
}

function managedLiveRoom(stream: { stream_key_code?: string | null; stream_url?: string | null }) {
  const roomName = stream.stream_key_code ?? "";
  return roomName.startsWith("mbg_live_") && stream.stream_url === `livekit://${roomName}`
    ? roomName
    : undefined;
}

async function recordAdminAction(req: any, eventType: string, details: Record<string, unknown>) {
  const token = req.headers["x-admin-token"] as string | undefined;
  const actorId = token?.split(".")[0] ?? "unknown";
  logger.info({ actorId, eventType, details }, "Admin action");
  if (!supabaseReady) return;

  try {
    const { error } = await sb.from("security_audit_logs").insert({
      user_id: toSupabaseUuid(actorId),
      event_type: eventType,
      details: JSON.stringify(details),
    });
    if (error) logger.warn({ actorId, eventType, error: error.message }, "Admin audit record was not saved");
  } catch (error) {
    logger.warn({ actorId, eventType, error }, "Admin audit record was not saved");
  }
}

/* ═══════════════════════════════════════════════════════════════
   STATS OVERVIEW
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/stats — full platform statistics */
router.get("/stats", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  try {
    const [
      profilesRes,
      txRes,
      escrowRes,
      streamsRes,
      kycRes,
      cardsRes,
      shopsRes,
      alertsRes,
      pinRes,
      walletRes,
    ] = await Promise.all([
      sb.from("profiles").select("id", { count: "exact", head: true }),
      sb.from("transaction").select("amount,status", { count: "exact" }),
      sb.from("escrow_transactions").select("amount_usd,status"),
      sb.from("streams").select("is_live,stream_key_code,stream_url", { count: "exact" }),
      sb.from("profiles").select("id", { count: "exact", head: true }).in("kyc_status", ["pending","unverified"]),
      sb.from("mbgramme_cards").select("id", { count: "exact", head: true }),
      sb.from("shops").select("id", { count: "exact", head: true }),
      sb.from("security_alerts").select("id", { count: "exact", head: true }).eq("boss_notified", false),
      sb.from("pin_recovery_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
      sb.from("user_wallets").select("balance_usd"),
    ]);

    const txData = txRes.data ?? [];
    const totalVolume = txData.filter((t: any) => t.status === "Completed").reduce((s: number, t: any) => s + Number(t.amount), 0);
    const escrowLocked = (escrowRes.data ?? []).filter((e: any) => e.status === "locked").reduce((s: number, e: any) => s + Number(e.amount_usd), 0);
    const totalWalletBalance = (walletRes.data ?? []).reduce((s: number, w: any) => s + Number(w.balance_usd), 0);
    const activeStreams = (streamsRes.data ?? []).filter((s: any) =>
      s.is_live && managedLiveRoom(s),
    ).length;

    res.json({
      totalUsers:        profilesRes.count ?? 0,
      totalTransactions: txData.length,
      totalVolumeUsd:    totalVolume,
      escrowLockedUsd:   escrowLocked,
      activeStreams,
      pendingKyc:        kycRes.count ?? 0,
      totalCards:        cardsRes.count ?? 0,
      totalShops:        shopsRes.count ?? 0,
      openAlerts:        alertsRes.count ?? 0,
      pendingPinReset:   pinRes.count ?? 0,
      totalWalletBalance,
    });
  } catch (err: any) {
    logger.warn(`admin/stats: Supabase unreachable — ${err.message}`);
    res.json({
      totalUsers: 0, totalTransactions: 0, totalVolumeUsd: 0, escrowLockedUsd: 0,
      activeStreams: 0, pendingKyc: 0, totalCards: 0, totalShops: 0,
      openAlerts: 0, pendingPinReset: 0, totalWalletBalance: 0,
    });
  }
});

/* ═══════════════════════════════════════════════════════════════
   USERS MANAGEMENT
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/users — paginated list of all profiles */
router.get("/users", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  try {
    const page = Math.max(1, parseInt((req.query.page as string) ?? "1", 10) || 1);
    const limit = Math.max(1, Math.min(parseInt((req.query.limit as string) ?? "50", 10) || 50, 100));
    const search = ((req.query.search as string) ?? "").trim();
    const from = (page - 1) * limit;
    const filter = search
      ? or(
          ilike(usersTable.email, `%${search}%`),
          ilike(usersTable.username, `%${search}%`),
          ilike(usersTable.name, `%${search}%`),
        )
      : undefined;
    const [data, countRows] = await Promise.all([
      db.select({
        id: usersTable.id,
        email: usersTable.email,
        name: usersTable.name,
        username: usersTable.username,
        kycStatus: usersTable.kycStatus,
        postsCount: usersTable.postsCount,
        createdAt: usersTable.createdAt,
        lastSeen: usersTable.lastSeen,
      }).from(usersTable)
        .where(filter)
        .orderBy(asc(usersTable.email))
        .limit(limit)
        .offset(from),
      db.select({ count: sql<number>`count(*)` })
        .from(usersTable)
        .where(filter),
    ]);

    const profileMap = new Map<string, any>();
    if (supabaseReady && data.length) {
      const profileIds = data.map((u) => toSupabaseUuid(u.id));
      const { data: profiles, error } = await sb.from("profiles")
        .select("id,wallet_balance,is_premium,merchant_level,total_sales_usd")
        .in("id", profileIds);
      if (error) logger.warn({ error: error.message }, "Could not load admin user finance fields");
      for (const profile of profiles ?? []) profileMap.set(profile.id, profile);
    }

    res.json({
      users: data.map((u) => {
        const profileId = toSupabaseUuid(u.id);
        const profile = profileId ? profileMap.get(profileId) : undefined;
        return {
          id: u.id,
          email: u.email,
          full_name: u.name,
          username: u.username,
          kyc_status: u.kycStatus === "none" ? "unverified" : u.kycStatus,
          posts_count: u.postsCount,
          wallet_balance: profile?.wallet_balance ?? null,
          is_premium: profile?.is_premium ?? null,
          merchant_level: profile?.merchant_level ?? null,
          total_sales_usd: profile?.total_sales_usd ?? null,
          role: "user",
          is_active: true,
          created_at: u.createdAt.toISOString(),
          last_seen_at: u.lastSeen.toISOString(),
        };
      }),
      total: Number(countRows[0]?.count ?? 0),
      page,
      limit,
    });
  } catch (error) {
    logger.error({ error }, "Could not load admin users");
    res.status(500).json({ error: "Could not load users" });
  }
});

/** PATCH /api/admin/users/:id/kyc — approve or reject KYC */
router.patch("/users/:id/kyc", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }

  const { id } = req.params;
  const { status } = req.body as { status: "verified" | "pending" | "unverified" };

  if (!["verified", "pending", "unverified"].includes(status)) {
    res.status(400).json({ error: "status must be verified, pending, or unverified" }); return;
  }

  const [target] = await db.select({
    id: usersTable.id,
    email: usersTable.email,
    kycDocUrl: usersTable.kycDocUrl,
  }).from(usersTable).where(eq(usersTable.id, id)).limit(1);
  if (!target) { res.status(404).json({ error: "User not found" }); return; }

  const storedStatus = status === "unverified" ? "none" : status;
  await db.update(usersTable).set({ kycStatus: storedStatus }).where(eq(usersTable.id, id));
  await db.update(productsTable)
    .set({ isVerifiedSupplier: status === "verified" })
    .where(eq(productsTable.ownerId, id));

  if (supabaseReady) {
    const { error } = await sb.from("profiles")
      .update({ kyc_status: status })
      .eq("id", toSupabaseUuid(id));
    if (error) logger.warn({ userId: id, error: error.message }, "Could not sync KYC status to Supabase");
  }

  // Notify the user in real-time via socket
  const io = getIo();
  if (io) {
    const msg = status === "verified"
      ? "✅ Your KYC has been approved! Your account is now fully verified."
      : status === "pending"
      ? "⏳ Your KYC is under review. We will notify you when it's done."
      : "❌ Your KYC was not approved. Please re-submit with clear documents.";
    io.to(`user:${id}`).emit("notification", {
      id: `kyc_${Date.now()}`,
      type: "system",
      title: "KYC Status Updated",
      body: msg,
      createdAt: new Date().toISOString(),
    });
  }

  await recordAdminAction(req, "kyc_status_changed", {
    targetUserId: id,
    status,
    hadSubmittedDocument: Boolean(target.kycDocUrl),
  });
  res.json({ user: { id, email: target.email, kyc_status: status } });
});

/** DELETE /api/admin/posts/:id — permanently remove a post after moderation */
router.delete("/posts/:id", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }

  const postId = req.params["id"]!;
  const [post] = await db.select({
    id: postsTable.id,
    authorId: postsTable.authorId,
  }).from(postsTable).where(eq(postsTable.id, postId)).limit(1);
  if (!post) { res.status(404).json({ error: "Post not found" }); return; }

  await db.delete(postLikesTable).where(eq(postLikesTable.postId, postId));
  await db.delete(postsTable).where(eq(postsTable.id, postId));
  await db.update(usersTable)
    .set({ postsCount: sql`GREATEST(${usersTable.postsCount} - 1, 0)` })
    .where(eq(usersTable.id, post.authorId));

  await recordAdminAction(req, "post_deleted", {
    postId,
    authorId: post.authorId,
  });
  res.json({ ok: true });
});

/** PATCH /api/admin/users/:id/role — change user role */
router.patch("/users/:id/role", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { id } = req.params;
  const { role } = req.body as { role: "user" | "admin" | "super_admin" };

  const { data, error } = await sb
    .from("profiles")
    .update({ role })
    .eq("id", id)
    .select("id,email,role")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ user: data });
});

/** PATCH /api/admin/users/:id/status — activate or deactivate user */
router.patch("/users/:id/status", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { id } = req.params;
  const { isActive } = req.body as { isActive: boolean };

  const { data, error } = await sb
    .from("profiles")
    .update({ is_active: isActive })
    .eq("id", id)
    .select("id,email,is_active")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ user: data });
});

/* ═══════════════════════════════════════════════════════════════
   TRANSACTIONS
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/transactions — all transactions with pagination */
router.get("/transactions", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  try {
    const page = parseInt((req.query.page as string) ?? "1");
    const limit = Math.min(parseInt((req.query.limit as string) ?? "50"), 200);
    const from = (page - 1) * limit;
    const status = (req.query.status as string) ?? "";
    let query = sb.from("transaction").select("*", { count: "exact" }).order("created_at", { ascending: false }).range(from, from + limit - 1);
    if (status) query = query.eq("status", status);
    const { data, error, count } = await query;
    if (error) { res.json({ transactions: [], total: 0, page, limit }); return; }
    res.json({ transactions: data ?? [], total: count ?? 0, page, limit });
  } catch { res.json({ transactions: [], total: 0, page: 1, limit: 50 }); }
});

/* ═══════════════════════════════════════════════════════════════
   ADMIN FEES
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/fees — list all fee entries */
router.get("/fees", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  try {
    const { data, error } = await sb
      .from("admin_fees")
      .select("id,transaction_type,fee_percentage")
      .order("transaction_type");
    if (error) { res.json({ fees: [] }); return; }
    res.json({ fees: (data ?? []).map((f: any) => ({ ...f, is_active: true, updated_at: null })) });
  } catch { res.json({ fees: [] }); }
});

/** PATCH /api/admin/fees/:id — update fee percentage */
router.patch("/fees/:id", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { id } = req.params;
  const { feePercentage, isActive } = req.body as { feePercentage?: number; isActive?: boolean };

  const update: Record<string, any> = {};
  if (feePercentage != null) update.fee_percentage = feePercentage;
  if (isActive != null) update.is_active = isActive;

  const { data, error } = await sb
    .from("admin_fees")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ fee: data });
});

/* ═══════════════════════════════════════════════════════════════
   CARD TIERS
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/card-tiers — all tiers (including inactive) */
router.get("/card-tiers", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  try {
    const { data, error } = await sb.from("card_tiers").select("*").order("brand,selling_price");
    if (error) { res.json({ cardTiers: [] }); return; }
    res.json({ cardTiers: data ?? [] });
  } catch { res.json({ cardTiers: [] }); }
});

/** PATCH /api/admin/card-tiers/:id — update card tier pricing */
router.patch("/card-tiers/:id", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { id } = req.params;
  const { sellingPrice, minFunding, isActive } = req.body as {
    sellingPrice?: number; minFunding?: number; isActive?: boolean;
  };

  const update: Record<string, any> = {};
  if (sellingPrice != null) update.selling_price = sellingPrice;
  if (minFunding != null) update.min_funding = minFunding;
  if (isActive != null) update.is_active = isActive;

  const { data, error } = await sb
    .from("card_tiers")
    .update(update)
    .eq("id", id)
    .select("*")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ cardTier: data });
});

/* ═══════════════════════════════════════════════════════════════
   KYC MANAGEMENT
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/kyc — pending KYC requests */
router.get("/kyc", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  try {
    const data = await db.select({
      id: usersTable.id,
      email: usersTable.email,
      fullName: usersTable.name,
      username: usersTable.username,
      kycStatus: usersTable.kycStatus,
      kycDocUrl: usersTable.kycDocUrl,
      createdAt: usersTable.createdAt,
    }).from(usersTable)
      .orderBy(desc(usersTable.createdAt))
      .limit(1000);

    res.json({
      kycRequests: data
        .filter((u) => u.kycStatus !== "none" || Boolean(u.kycDocUrl))
        .map((u) => ({
          id: u.id,
          email: u.email,
          full_name: u.fullName,
          username: u.username,
          kyc_status: u.kycStatus === "none" ? "unverified" : u.kycStatus,
          kyc_doc_url: u.kycDocUrl,
          created_at: u.createdAt.toISOString(),
        })),
    });
  } catch (error) {
    logger.error({ error }, "Could not load admin KYC requests");
    res.status(500).json({ error: "Could not load KYC requests" });
  }
});

/* ═══════════════════════════════════════════════════════════════
   PIN RECOVERY REQUESTS
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/pin-recovery — all pin recovery requests */
router.get("/pin-recovery", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  try {
    const { data, error } = await sb.from("pin_recovery_requests").select("*").order("created_at", { ascending: false });
    if (error) { res.json({ requests: [] }); return; }
    res.json({ requests: data ?? [] });
  } catch { res.json({ requests: [] }); }
});

/** PATCH /api/admin/pin-recovery/:id — approve or reject */
router.patch("/pin-recovery/:id", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { id } = req.params;
  const { status, adminNotes } = req.body as { status: "approved" | "rejected"; adminNotes?: string };

  const { data, error } = await sb
    .from("pin_recovery_requests")
    .update({ status, admin_notes: adminNotes ?? "" })
    .eq("id", id)
    .select("*")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }

  // Notify the user via socket
  const io = getIo();
  if (io && data?.user_id) {
    const msg = status === "approved"
      ? "✅ Your PIN recovery request was approved. You can now reset your PIN."
      : "❌ Your PIN recovery request was rejected. Contact support for help.";
    io.to(`user:${data.user_id}`).emit("notification", {
      id: `pin_${Date.now()}`,
      type: "system",
      title: "PIN Recovery " + (status === "approved" ? "Approved" : "Rejected"),
      body: msg,
      createdAt: new Date().toISOString(),
    });
  }

  res.json({ request: data });
});

/* ═══════════════════════════════════════════════════════════════
   SECURITY
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/security-alerts — all open alerts */
router.get("/security-alerts", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  try {
    const { data, error } = await sb
      .from("security_alerts")
      .select("id,alert_time,intruder_id,event_details,boss_notified")
      .order("alert_time", { ascending: false })
      .limit(100);
    if (error) { res.json({ alerts: [] }); return; }
    res.json({ alerts: data ?? [] });
  } catch { res.json({ alerts: [] }); }
});

/** POST /api/admin/security-alerts/:id/resolve — resolve an alert */
router.post("/security-alerts/:id/resolve", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { id } = req.params;
  const { data, error } = await sb
    .from("security_alerts")
    .update({ boss_notified: true })
    .eq("id", id)
    .select("*")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ alert: data });
});

/* ═══════════════════════════════════════════════════════════════
   BOSS IDENTITY
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/boss-identity */
router.get("/boss-identity", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  try {
    const { data, error } = await sb.from("mb_boss_identity").select("*").maybeSingle();
    if (error) { res.json({ boss: null }); return; }
    res.json({ boss: data });
  } catch { res.json({ boss: null }); }
});

/** PATCH /api/admin/boss-identity — update boss contact info */
router.patch("/boss-identity", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { bossName, primaryWhatsapp, secondaryWhatsapp, primaryEmail, secondaryEmail, telegram } = req.body;
   const update: Record<string, any> = {};
  if (bossName != null) update.boss_name = bossName;
  if (primaryWhatsapp != null) update.primary_whatsapp = primaryWhatsapp;
  if (secondaryWhatsapp != null) update.secondary_whatsapp = secondaryWhatsapp;
  if (primaryEmail != null) update.primary_email = primaryEmail;
  if (secondaryEmail != null) update.secondary_email = secondaryEmail;

  // Upsert (boss identity is a single row)
  const { data: existing } = await sb.from("mb_boss_identity").select("id").maybeSingle();
  let result;
  if (existing) {
    result = await sb.from("mb_boss_identity").update(update).eq("id", existing.id).select("*").single();
  } else {
    result = await sb.from("mb_boss_identity").insert(update).select("*").single();
  }
  if (result.error) { res.status(500).json({ error: result.error.message }); return; }
  res.json({ boss: result.data });
});

/* ═══════════════════════════════════════════════════════════════
   ESCROW MANAGEMENT
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/escrow — all escrow transactions */
router.get("/escrow", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  try {
    const { data, error } = await sb.from("escrow_transactions").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) { res.json({ escrow: [] }); return; }
    res.json({ escrow: data ?? [] });
  } catch { res.json({ escrow: [] }); }
});

/** POST /api/admin/escrow/:id/resolve — release or refund escrow */
router.post("/escrow/:id/resolve", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { id } = req.params;
  const { action } = req.body as { action: "released" | "refunded" | "disputed" };

  const { data, error } = await sb
    .from("escrow_transactions")
    .update({ status: action, resolved_at: new Date().toISOString() })
    .eq("id", id)
    .select("*")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ escrow: data });
});

/* ═══════════════════════════════════════════════════════════════
   SHOPS & STREAMS
═══════════════════════════════════════════════════════════════ */

/** GET /api/admin/shops — all shops */
router.get("/shops", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  try {
    const { data, error } = await sb.from("shops").select("*").order("created_at", { ascending: false });
    if (error) { res.json({ shops: [] }); return; }
    res.json({ shops: data ?? [] });
  } catch { res.json({ shops: [] }); }
});

/** PATCH /api/admin/shops/:id/verify */
router.patch("/shops/:id/verify", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { id } = req.params;
  const { isVerified } = req.body as { isVerified: boolean };

  const { data, error } = await sb
    .from("shops")
    .update({ is_verified: isVerified })
    .eq("id", id)
    .select("*")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ shop: data });
});

/** GET /api/admin/streams — all streams */
router.get("/streams", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  try {
    const { data, error } = await sb.from("streams").select("*").order("created_at", { ascending: false });
    if (error) { res.json({ streams: [] }); return; }
    res.json({ streams: data ?? [] });
  } catch { res.json({ streams: [] }); }
});

/** GET /api/admin/live-streams — provider-verified Mbgramme broadcasts */
router.get("/live-streams", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  const liveKit = adminLiveKit();
  if (!liveKit) {
    res.status(503).json({ error: "LiveKit is not configured." });
    return;
  }

  try {
    const { data, error } = await sb
      .from("streams")
      .select("id,title,stream_category,is_live,created_at,stream_url,stream_key_code")
      .eq("is_live", true)
      .like("stream_key_code", "mbg_live_%")
      .order("created_at", { ascending: false });
    if (error) {
      res.status(500).json({ error: "Could not load live broadcasts." });
      return;
    }

    const rows = data ?? [];
    if (!rows.length) { res.json({ streams: [] }); return; }
    const validRows = rows.filter((row: any) => managedLiveRoom(row));
    const roomNames = validRows.map((row: any) => managedLiveRoom(row)!);
    const rooms = roomNames.length ? await liveKit.room.listRooms(roomNames) : [];
    const activeRoomNames = new Set<string>();
    for (const room of rooms) {
      const participants = await liveKit.room.listParticipants(room.name);
      if (participants.some((participant) => participant.attributes?.mbgRole === "host")) {
        activeRoomNames.add(room.name);
      }
    }

    res.json({
      streams: validRows.filter((row: any) => activeRoomNames.has(managedLiveRoom(row)!)),
    });
  } catch (error) {
    logger.error({ error }, "Admin live-stream list failed");
    res.status(503).json({ error: "Could not connect to the live service." });
  }
});

/** GET /api/admin/security-audit-logs — security audit history */
router.get("/security-audit-logs", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("security_audit_logs")
    .select("id,user_id,event_type,details,created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ logs: data ?? [] });
});

/** GET /api/admin/god-dashboard — per-user live location tracking */
router.get("/god-dashboard", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("god_tracking_dashboard")
    .select("user_id,latitude,longitude,last_active_at,last_country")
    .order("last_active_at", { ascending: false })
    .limit(100);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ rows: data ?? [] });
});

/** POST /api/admin/live-streams/:id/end — end a real in-app broadcast */
router.post("/live-streams/:id/end", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }
  const liveKit = adminLiveKit();
  if (!liveKit) {
    res.status(503).json({ error: "LiveKit is not configured." });
    return;
  }
  const id = req.params["id"]!;
  const { data: current, error: readError } = await sb
    .from("streams")
    .select("id,title,is_live,stream_url,stream_key_code")
    .eq("id", id)
    .maybeSingle();
  if (readError) { res.status(500).json({ error: "Could not load this live stream." }); return; }
  if (!current) { res.status(404).json({ error: "Live stream not found." }); return; }
  const roomName = managedLiveRoom(current);
  if (!roomName) { res.status(409).json({ error: "This is not a managed Mbgramme live stream." }); return; }

  try {
    const rooms = await liveKit.room.listRooms([roomName]);
    if (rooms.some((room) => room.name === roomName)) await liveKit.room.deleteRoom(roomName);
  } catch (error) {
    logger.error({ error, streamId: id }, "Could not stop LiveKit room");
    res.status(502).json({ error: "Could not stop the live broadcast." });
    return;
  }

  const { data, error } = await sb
    .from("streams")
    .update({ is_live: false })
    .eq("id", id)
    .select("*")
    .single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  await recordAdminAction(req, "live_stream_ended", { streamId: id, roomName });
  res.json({ stream: data });
});

/* ═══════════════════════════════════════════════════════════════
   SEED EXCHANGE RATES  — insert/update 17 currencies from the server
   (avoids needing Supabase SQL Editor access)
═══════════════════════════════════════════════════════════════ */

// exchange_rates table columns: id, currency_code, rate_to_usd, updated_at
const EXCHANGE_RATES_SEED = [
  { currency_code: "USD",  rate_to_usd: 1        },
  { currency_code: "BIF",  rate_to_usd: 2900     },
  { currency_code: "EUR",  rate_to_usd: 0.92     },
  { currency_code: "GBP",  rate_to_usd: 0.79     },
  { currency_code: "RWF",  rate_to_usd: 1350     },
  { currency_code: "KES",  rate_to_usd: 130      },
  { currency_code: "UGX",  rate_to_usd: 3750     },
  { currency_code: "TZS",  rate_to_usd: 2550     },
  { currency_code: "CDF",  rate_to_usd: 2800     },
  { currency_code: "ZAR",  rate_to_usd: 18.5     },
  { currency_code: "NGN",  rate_to_usd: 1600     },
  { currency_code: "GHS",  rate_to_usd: 15.5     },
  { currency_code: "XOF",  rate_to_usd: 600      },
  { currency_code: "USDT", rate_to_usd: 1        },
  { currency_code: "BTC",  rate_to_usd: 0.000016 },
  { currency_code: "ETH",  rate_to_usd: 0.00035  },
  { currency_code: "USDC", rate_to_usd: 1        },
];

/** POST /api/admin/seed-exchange-rates — insert/update all 17 exchange rates */
router.post("/seed-exchange-rates", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { error } = await sb
    .from("exchange_rates")
    .upsert(
      EXCHANGE_RATES_SEED.map(r => ({ ...r, updated_at: new Date().toISOString() })),
      { onConflict: "currency_code" }
    );

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ seeded: EXCHANGE_RATES_SEED.length, currencies: EXCHANGE_RATES_SEED.map(r => r.currency_code) });
});

/* ═══════════════════════════════════════════════════════════════
   GOD DASHBOARD REFRESH
═══════════════════════════════════════════════════════════════ */

/** POST /api/admin/refresh-dashboard — read the live tracking rows.
 * The live table is a per-user location table, not an aggregate stats row,
 * so there is no aggregate RPC to call here.
 */
router.post("/refresh-dashboard", async (req, res) => {
  if (!isAdmin(req)) { deny(res); return; }
  if (!supabaseReady) { noSb(res); return; }

  const { data, error } = await sb
    .from("god_tracking_dashboard")
    .select("user_id,latitude,longitude,last_active_at,last_country")
    .order("last_active_at", { ascending: false })
    .limit(100);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ dashboard: data ?? [] });
});

export default router;
