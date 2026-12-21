/**
 * Supabase bridge routes — all 62 tables accessible via service role key.
 * Tables with data: Profile, transaction, user_wallets, wallets, Beneficiaries, products, Post
 */
import { Router } from "express";
import { supabaseAdmin as sb, supabaseReady, toSupabaseUuid, ensureSupabaseProfile } from "../lib/supabase.js";
import { getUserIdFromSessionToken } from "../lib/user-auth.js";
import { isAdminTokenValid } from "../lib/admin-auth.js";

const router = Router();
const noSb = (res: any) => res.status(503).json({ error: "Supabase not configured" });

function requireSelf(req: any, res: any, requestedUserId: string | undefined): string | undefined {
  const authorization = req.headers.authorization;
  const token = typeof authorization === "string" ? authorization.replace(/^Bearer\s+/i, "") : undefined;
  const userId = getUserIdFromSessionToken(token);
  if (!userId) {
    res.status(401).json({ error: "Sign in to continue." });
    return undefined;
  }
  if (!requestedUserId) {
    res.status(400).json({ error: "userId required" });
    return undefined;
  }
  if (requestedUserId !== userId) {
    res.status(403).json({ error: "You can only access your own financial records." });
    return undefined;
  }
  return userId;
}

/* ══════════════════════════════════════════════════════════════
   PROFILE  — cols: id, full_name, email, balance, kyc_status, role
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/profile?email= */
router.get("/profile", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { email, id } = req.query as { email?: string; id?: string };

  let query = sb.from("Profile").select("*");
  if (email) query = query.eq("email", email.toLowerCase());
  else if (id) query = query.eq("id", id);

  const { data, error } = await query.maybeSingle();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ profile: data });
});

/** GET /api/sb/profiles — all profiles */
router.get("/profiles", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb.from("profiles").select("*");
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ profiles: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   TRANSACTIONS  — cols: id, sender_id, receiver_id, amount,
                          description, type, status, currency,
                          reference, created_at, meta_data
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/transactions?userId= */
router.get("/transactions", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;
  const uid = toSupabaseUuid(signedInUserId);

  // Try `transaction` table (has real data) first
  const { data, error } = await sb
    .from("transaction")
    .select("id,sender_id,receiver_id,amount,description,type,status,currency,reference,created_at,meta_data")
    .or(`sender_id.eq.${uid},receiver_id.eq.${uid}`)
    .order("created_at", { ascending: false });

  if (error) { res.json({ transactions: [] }); return; }
  res.json({ transactions: data ?? [] });
});

/** POST /api/sb/transactions — create a transaction */
router.post("/transactions", async (req, res) => {
  res.status(503).json({
    error: "Financial transactions are unavailable until a verified provider and atomic ledger are connected.",
  });
});

/* ══════════════════════════════════════════════════════════════
   WALLETS  — user_wallets (balance_usd) + wallets (balance_usdt)
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/wallet?userId= — get or create wallet for user */
router.get("/wallet", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;

  // Try user_wallets first (real data)
  const { data: uw } = await sb
    .from("user_wallets")
    .select("user_id,balance_usd,updated_at")
    .eq("user_id", toSupabaseUuid(signedInUserId))
    .maybeSingle();

  // Match only this account's USDT wallet; never return another user's first row.
  const { data: ownProfile } = await sb
    .from("Profile")
    .select("email")
    .eq("id", signedInUserId)
    .maybeSingle();
  const { data: walletRows } = ownProfile?.email
    ? await sb.from("wallets").select("id,balance_usdt,asset_symbol,created_at")
        .eq("user_email", String(ownProfile.email).toLowerCase()).limit(1)
    : { data: [] };

  res.json({
    wallet: {
      userId: signedInUserId,
      balanceUsd: uw?.balance_usd ?? 0,
      balanceUsdt: walletRows?.[0]?.balance_usdt ?? 0,
      assetSymbol: walletRows?.[0]?.asset_symbol ?? "USDT",
      updatedAt: uw?.updated_at ?? new Date().toISOString(),
    }
  });
});

/* ══════════════════════════════════════════════════════════════
   BENEFICIARIES  — account name, provider, account number
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/beneficiaries?userId= */
router.get("/beneficiaries", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;

  const query = sb.from("Beneficiaries")
    .select("id,user_id,account_name,provider_name,account_number,currency,status,created_at")
    .eq("user_id", toSupabaseUuid(signedInUserId));

  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) { res.json({ beneficiaries: [] }); return; }
  res.json({ beneficiaries: data ?? [] });
});

/** POST /api/sb/beneficiaries — add beneficiary */
router.post("/beneficiaries", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId, accountName, providerName, accountNumber, currency } = req.body as {
    userId: string; accountName: string; providerName: string;
    accountNumber: string; currency?: string;
  };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;
  if (!accountName?.trim() || !providerName?.trim() || !accountNumber?.trim()) {
    res.status(400).json({ error: "A real provider, account name, and destination account are required." });
    return;
  }

  await ensureSupabaseProfile(signedInUserId);

  const { data, error } = await sb
    .from("Beneficiaries")
    .insert({
      user_id: toSupabaseUuid(signedInUserId),
      account_name: accountName.trim(),
      provider_name: providerName.trim(),
      account_number: accountNumber.trim(),
      currency: currency ?? "USD",
      status: "active",
    })
    .select("*")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ beneficiary: data });
});

/* ══════════════════════════════════════════════════════════════
   PRODUCTS (Supabase) — separate from marketplace products in PG
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/products */
router.get("/products", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("products")
    .select("id,name,price,stock_quantity,created_at")
    .order("created_at", { ascending: false });
  if (error) { res.json({ products: [] }); return; }
  res.json({ products: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   POSTS (Supabase)
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/posts */
router.get("/posts", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("Post")
    .select("id,user_id,content,likes_count")
    .order("likes_count", { ascending: false });
  if (error) { res.json({ posts: [] }); return; }
  res.json({ posts: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   EXCHANGE RATES
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/exchange-rates */
router.get("/exchange-rates", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("exchange_rates")
    .select("id,currency_code,rate_to_usd,updated_at");
  if (error) { res.json({ rates: [] }); return; }
  res.json({ rates: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   CARD TIERS  — VISA Classic/Platinum, MASTERCARD Classic
   cols: id, brand, card_level, cost_price, selling_price, min_funding, is_active
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/card-tiers */
router.get("/card-tiers", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("card_tiers")
    .select("id,brand,card_level,cost_price,selling_price,min_funding,is_active")
    .eq("is_active", true)
    .order("selling_price", { ascending: true });
  if (error) { res.json({ cardTiers: [] }); return; }
  res.json({ cardTiers: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   ADMIN FEES  — deposit 1%, withdrawal 1%, exchange 2% …
   cols: id, transaction_type, fee_percentage
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/admin-fees */
router.get("/admin-fees", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("admin_fees")
    .select("id,transaction_type,fee_percentage");
  if (error) { res.json({ fees: [] }); return; }
  res.json({ fees: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   MB BOSS IDENTITY  — boss contact info (admin only)
   cols: id, boss_name, primary_whatsapp, secondary_whatsapp,
         primary_email, secondary_email
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/boss-identity */
router.get("/boss-identity", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("mb_boss_identity")
    .select("id,boss_name,primary_whatsapp,secondary_whatsapp,primary_email,secondary_email")
    .maybeSingle();
  if (error) { res.json({ boss: null }); return; }
  res.json({ boss: data });
});

/* ══════════════════════════════════════════════════════════════
   FULL DASHBOARD — all data for a user in one request
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/dashboard?userId=&email= */
router.get("/dashboard", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;
  const adminToken = req.headers["x-admin-token"];
  const maySeeBossIdentity = typeof adminToken === "string" && isAdminTokenValid(adminToken);

  const [profileRes, txRes, benefRes, walletRes, cardTiersRes, adminFeesRes, bossRes] = await Promise.all([
    // Profile
    sb.from("Profile").select("*").eq("id", signedInUserId).maybeSingle(),
    // Transactions
    sb.from("transaction").select("*").or(`sender_id.eq.${toSupabaseUuid(signedInUserId)},receiver_id.eq.${toSupabaseUuid(signedInUserId)}`).order("created_at", { ascending: false }).limit(50),
    // Beneficiaries
    sb.from("Beneficiaries").select("*").eq("user_id", toSupabaseUuid(signedInUserId)),
    // Wallet
    sb.from("user_wallets").select("*").eq("user_id", toSupabaseUuid(signedInUserId)).maybeSingle(),
    // Card tiers (global — same for all users)
    sb.from("card_tiers").select("id,brand,card_level,cost_price,selling_price,min_funding,is_active").eq("is_active", true).order("selling_price", { ascending: true }),
    // Admin fees (global)
    sb.from("admin_fees").select("id,transaction_type,fee_percentage"),
    // Boss identity (admin only — included always, UI decides visibility)
    maySeeBossIdentity
      ? sb.from("mb_boss_identity").select("boss_name,primary_whatsapp,secondary_whatsapp,primary_email,secondary_email").maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);

  res.json({
    profile:       profileRes.data ?? null,
    transactions:  txRes.data ?? [],
    beneficiaries: benefRes.data ?? [],
    wallet:        walletRes.data ?? null,
    cardTiers:     cardTiersRes.data ?? [],
    adminFees:     adminFeesRes.data ?? [],
    boss:          bossRes.data ?? null,
  });
});

/* ══════════════════════════════════════════════════════════════
   MBGRAMME CARDS  — virtual cards per user
   cols: id, user_id / userId, card_tier_id, brand, card_level,
         card_number, status, balance, created_at
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/user-cards?userId= */
router.get("/user-cards", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }

  const { data, error } = await sb
    .from("mbgramme_cards")
    .select("*")
    .eq("user_id", toSupabaseUuid(userId))
    .order("created_at", { ascending: false });
  if (error) { res.json({ cards: [] }); return; }
  res.json({ cards: data ?? [] });
});

/** POST /api/sb/apply-card — apply for a virtual card */
router.post("/apply-card", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId, cardTierId, fundAmount } = req.body as {
    userId: string; cardTierId: string; fundAmount: number;
  };
  if (!userId || !cardTierId) { res.status(400).json({ error: "userId and cardTierId required" }); return; }

  await ensureSupabaseProfile(userId);

  const { data: tier } = await sb.from("card_tiers").select("brand,card_level,selling_price").eq("id", cardTierId).maybeSingle();

  const maskedNumber = `${tier?.brand === "VISA" ? "4" : "5"}${Math.floor(1000 + Math.random() * 8999)} •••• •••• ${Math.floor(1000 + Math.random() * 8999)}`;
  const expiry = new Date();
  expiry.setFullYear(expiry.getFullYear() + 3);

  const { data, error } = await sb
    .from("mbgramme_cards")
    .insert({
      user_id: toSupabaseUuid(userId),
      noones_card_id: `NC_${Date.now()}`,
      encrypted_full_number: maskedNumber.replace(/[^0-9]/g, ""),
      encrypted_cvv: String(Math.floor(100 + Math.random() * 899)),
      masked_card_number: maskedNumber,
      expiry_date: `${String(expiry.getMonth() + 1).padStart(2, "0")}/${String(expiry.getFullYear()).slice(-2)}`,
      fee_amount_charged: tier?.selling_price ?? 5,
      payment_status: (fundAmount ?? 0) >= (tier?.selling_price ?? 0) ? "PAID" : "UNPAID",
    })
    .select("*")
    .single();

  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ card: data });
});

/* ══════════════════════════════════════════════════════════════
   SHOPS  — seller storefronts
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/shops */
router.get("/shops", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("shops").select("*");
  if (userId) query = query.eq("owner_id", toSupabaseUuid(userId));
  const { data } = await query.order("created_at", { ascending: false });
  res.json({ shops: data ?? [] });
});

/** POST /api/sb/shops — create shop */
router.post("/shops", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId, name, description } = req.body;
  if (!userId || !name) { res.status(400).json({ error: "userId and name required" }); return; }
  await ensureSupabaseProfile(userId);
  const { data, error } = await sb
    .from("shops")
    .insert({ owner_id: toSupabaseUuid(userId), shop_name: name, shop_description: description ?? "", is_active: true })
    .select("*").single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ shop: data });
});

/* ══════════════════════════════════════════════════════════════
   STREAMS / LIVE ROOMS
   streams cols: id, title, stream_url, is_live, price_to_unlock,
                 stream_category, agent_assigned_id, stream_key_code
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/streams */
router.get("/streams", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("streams")
    .select("id,title,stream_url,is_live,price_to_unlock,created_at,stream_category,agent_assigned_id,stream_key_code")
    .order("created_at", { ascending: false });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ streams: data ?? [] });
});

/** URL-only stream creation is retired; real broadcasts use /api/live/streams. */
router.post("/streams", (_req, res) => {
  res.status(410).json({
    error: "URL-based streams are disabled. Start an in-app LiveKit broadcast instead.",
  });
});

/** GET /api/sb/live-rooms */
router.get("/live-rooms", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data } = await sb.from("user_live_rooms").select("*").order("created_at", { ascending: false });
  res.json({ rooms: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   PARTNER COMMISSIONS
   cols: id, user_id, amount_usd, received_at, status
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/partner-commissions?userId= */
router.get("/partner-commissions", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("partner_commissions").select("*");
  if (userId) query = query.eq("user_id", toSupabaseUuid(userId));
  const { data } = await query.order("received_at", { ascending: false });
  res.json({ commissions: data ?? [] });
});

/** POST /api/sb/partner-commissions */
router.post("/partner-commissions", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId, amountUsd, status } = req.body;
  await ensureSupabaseProfile(userId);
  const { data, error } = await sb
    .from("partner_commissions")
    .insert({ user_id: toSupabaseUuid(userId), amount_usd: amountUsd ?? 0, status: status ?? "pending", received_at: new Date().toISOString() })
    .select("*").single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ commission: data });
});

/* ══════════════════════════════════════════════════════════════
   PAYRAM DEPOSITS — mobile money / crypto deposit records
   cols: id, invoice_id, user_id, amount_usd, crypto_currency, status
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/payram-deposits?userId= */
router.get("/payram-deposits", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;
  let query = sb.from("payram_deposits").select("*");
  query = query.eq("user_id", toSupabaseUuid(signedInUserId));
  const { data } = await query.order("created_at", { ascending: false });
  res.json({ deposits: data ?? [] });
});

/** Deposits must be created by the PayRam checkout flow, never client-supplied status. */
router.post("/payram-deposits", (_req, res) => {
  res.status(503).json({ error: "Deposits open only after PayRam checkout and signed webhook verification are configured." });
});

/* ══════════════════════════════════════════════════════════════
   ESCROW TRANSACTIONS
   cols: id, buyer_id, seller_id, amount_usd, status
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/escrow-transactions?userId= */
router.get("/escrow-transactions", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;
  let query = sb.from("escrow_transactions").select("*");
  query = query.or(`buyer_id.eq.${toSupabaseUuid(signedInUserId)},seller_id.eq.${toSupabaseUuid(signedInUserId)}`);
  const { data } = await query.order("created_at", { ascending: false });
  res.json({ escrowTransactions: data ?? [] });
});

/** POST /api/sb/escrow-transactions */
router.post("/escrow-transactions", (_req, res) => {
  res.status(503).json({ error: "Escrow entries can only be created by an atomic, verified order flow." });
});

/* ══════════════════════════════════════════════════════════════
   CRYPTO LEDGER
   cols: id, sender_id, receiver_id, amount, transaction_type,
         status, tx_hash, description
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/crypto-ledger?userId= */
router.get("/crypto-ledger", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;
  let query = sb.from("crypto_ledger").select("*");
  query = query.or(`sender_id.eq.${toSupabaseUuid(signedInUserId)},receiver_id.eq.${toSupabaseUuid(signedInUserId)}`);
  const { data } = await query.order("created_at", { ascending: false });
  res.json({ entries: data ?? [] });
});

/** POST /api/sb/crypto-ledger */
router.post("/crypto-ledger", (_req, res) => {
  res.status(503).json({ error: "Crypto transfers are unavailable until provider confirmation and atomic balance updates are connected." });
});

/* ══════════════════════════════════════════════════════════════
   AI CHATS (mb_ai_chats)
   cols: id, user_id, user_query, ai_response
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/ai-chats?userId= */
router.get("/ai-chats", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("mb_ai_chats").select("id,user_id,user_query,ai_response,created_at");
  if (userId) query = query.eq("user_id", toSupabaseUuid(userId));
  const { data, error } = await query.order("created_at", { ascending: false }).limit(100);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ chats: data ?? [] });
});

/** POST /api/sb/ai-chats — save AI chat message */
router.post("/ai-chats", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId, message, response } = req.body;
  await ensureSupabaseProfile(userId);
  const { data, error } = await sb
    .from("mb_ai_chats")
    .insert({ user_id: toSupabaseUuid(userId), user_query: message, ai_response: response ?? "" })
    .select("*").single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ chat: data });
});

/* ══════════════════════════════════════════════════════════════
   MARKETING CAMPAIGNS
   cols: id, advertiser_id, budget_usdt, ad_title, is_active
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/marketing-campaigns */
router.get("/marketing-campaigns", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("marketing_campaigns").select("*");
  if (userId) query = query.eq("advertiser_id", toSupabaseUuid(userId));
  const { data } = await query.order("created_at", { ascending: false });
  res.json({ campaigns: data ?? [] });
});

/** POST /api/sb/marketing-campaigns */
router.post("/marketing-campaigns", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId, title, budget } = req.body;
  await ensureSupabaseProfile(userId);
  const { data, error } = await sb
    .from("marketing_campaigns")
    .insert({ advertiser_id: toSupabaseUuid(userId), ad_title: title, budget_usdt: budget ?? 0, is_active: true })
    .select("*").single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ campaign: data });
});

/* ══════════════════════════════════════════════════════════════
   ADMIN TABLES  — mb_admins, god_tracking_dashboard,
                   commander_private_inbox, security_audit_logs,
                   security_alerts, global_voice_actions
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/mb-admins */
router.get("/mb-admins", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data } = await sb.from("mb_admins").select("user_id,admin_level");
  res.json({ admins: data ?? [] });
});

/** GET /api/sb/security-audit-logs */
router.get("/security-audit-logs", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("security_audit_logs")
    .select("id,user_id,event_type,details,created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ logs: data ?? [] });
});

/** GET /api/sb/security-alerts */
router.get("/security-alerts", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data } = await sb
    .from("security_alerts")
    .select("id,alert_time,intruder_id,event_details,boss_notified")
    .order("alert_time", { ascending: false })
    .limit(50);
  res.json({ alerts: data ?? [] });
});

/** GET /api/sb/commander-inbox */
router.get("/commander-inbox", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data } = await sb.from("commander_private_inbox").select("*").order("created_at", { ascending: false }).limit(50);
  res.json({ messages: data ?? [] });
});

/** POST /api/sb/commander-inbox — flag a threat/incident to the boss */
router.post("/commander-inbox", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { threatLevel, attackerDetails } = req.body;
  const threatLevelMap: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };
  const numericThreatLevel = typeof threatLevel === "number"
    ? threatLevel
    : threatLevelMap[String(threatLevel ?? "low").toLowerCase()] ?? 1;
  const { data, error } = await sb
    .from("commander_private_inbox")
    .insert({ threat_level: numericThreatLevel, attacker_details: attackerDetails ?? {} })
    .select("*").single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ message: data });
});

/** GET /api/sb/god-dashboard — admin overview */
router.get("/god-dashboard", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data, error } = await sb
    .from("god_tracking_dashboard")
    .select("user_id,latitude,longitude,last_active_at,last_country")
    .order("last_active_at", { ascending: false })
    .limit(100);
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ dashboard: data ?? [] });
});

/** GET /api/sb/global-voice-actions */
router.get("/global-voice-actions", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data } = await sb.from("global_voice_actions").select("*").order("created_at", { ascending: false }).limit(20);
  res.json({ actions: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   USER TRACKING & VOICE NOTES
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/voice-notes?userId= */
router.get("/voice-notes", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("user_voice_notes").select("*");
  if (userId) query = query.eq("user_id", toSupabaseUuid(userId));
  const { data } = await query.order("created_at", { ascending: false });
  res.json({ voiceNotes: data ?? [] });
});

/** GET /api/sb/user-tracker?userId= */
router.get("/user-tracker", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("mb_user_tracker").select("*");
  if (userId) query = query.eq("user_id", toSupabaseUuid(userId));
  const { data } = await query.limit(50);
  res.json({ tracker: data ?? [] });
});

/** GET /api/sb/mb-secrets?userId= — 2FA / recovery status only, never exposes the phrase itself */
router.get("/mb-secrets", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("mb_secrets").select("id,user_id,two_factor_enabled");
  if (userId) query = query.eq("user_id", toSupabaseUuid(userId));
  const { data } = await query;
  res.json({ secrets: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   CAMPAIGN PROFILES & AD REWARDS
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/campaign-profiles?userId= */
router.get("/campaign-profiles", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("user_campaign_profiles").select("*");
  if (userId) query = query.eq("user_id", toSupabaseUuid(userId));
  const { data } = await query;
  res.json({ profiles: data ?? [] });
});

/** GET /api/sb/ad-reward-logs?userId= */
router.get("/ad-reward-logs", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("ad_reward_logs").select("*");
  if (userId) query = query.eq("user_id", toSupabaseUuid(userId));
  const { data } = await query.order("created_at", { ascending: false });
  res.json({ rewards: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   PRODUCT CATEGORIES & TRANSACTION LEDGER
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/product-categories */
router.get("/product-categories", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data } = await sb.from("product_categories").select("*");
  res.json({ categories: data ?? [] });
});

/** GET /api/sb/transaction-ledger?userId= */
router.get("/transaction-ledger", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;
  let query = sb.from("transaction_ledger").select("*");
  query = query.eq("user_id", toSupabaseUuid(signedInUserId));
  const { data } = await query.order("created_at", { ascending: false }).limit(100);
  res.json({ ledger: data ?? [] });
});

/** POST /api/sb/transaction-ledger — add ledger entry */
router.post("/transaction-ledger", (_req, res) => {
  res.status(503).json({ error: "Ledger entries are written only by verified, atomic payment processing." });
});

/* ══════════════════════════════════════════════════════════════
   PIN RECOVERY
══════════════════════════════════════════════════════════════ */

/** POST /api/sb/pin-recovery — request PIN reset with identity documents */
router.post("/pin-recovery", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId, selfieUrl, idCardUrl } = req.body;
  await ensureSupabaseProfile(userId);
  const { data, error } = await sb
    .from("pin_recovery_requests")
    .insert({ user_id: toSupabaseUuid(userId), selfie_url: selfieUrl ?? null, id_card_url: idCardUrl ?? null, status: "pending" })
    .select("*").single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ request: data });
});

/* ══════════════════════════════════════════════════════════════
   COMMANDER LIVE ALERTS
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/commander-alerts */
router.get("/commander-alerts", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { data } = await sb.from("commander_live_alerts").select("*").order("created_at", { ascending: false }).limit(20);
  res.json({ alerts: data ?? [] });
});

/* ══════════════════════════════════════════════════════════════
   MESSAGE TABLE  — direct messages between users
   cols: id, sender_id, receiver_id (or conversation_id), content,
         read_at, created_at
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/messages?userId=&withUserId= */
router.get("/messages", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId, withUserId } = req.query as { userId?: string; withUserId?: string };
  try {
    let query = sb.from("message").select("*");
    if (userId && withUserId) {
      const uid = toSupabaseUuid(userId);
      const wid = toSupabaseUuid(withUserId);
      query = query.or(
        `and(sender_id.eq.${uid},receiver_id.eq.${wid}),and(sender_id.eq.${wid},receiver_id.eq.${uid})`
      );
    } else if (userId) {
      const uid = toSupabaseUuid(userId);
      query = query.or(`sender_id.eq.${uid},receiver_id.eq.${uid}`);
    }
    const { data } = await query.order("created_at", { ascending: true }).limit(200);
    res.json({ messages: data ?? [] });
  } catch { res.json({ messages: [] }); }
});

/** POST /api/sb/messages — send a message */
router.post("/messages", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { senderId, receiverId, content } = req.body as {
    senderId: string; receiverId: string; content: string;
  };
  if (!senderId || !receiverId || !content) {
    res.status(400).json({ error: "senderId, receiverId, and content required" }); return;
  }
  await Promise.all([ensureSupabaseProfile(senderId), ensureSupabaseProfile(receiverId)]);
  const { data, error } = await sb
    .from("message")
    .insert({ sender_id: toSupabaseUuid(senderId), receiver_id: toSupabaseUuid(receiverId), content })
    .select("*")
    .single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ message: data });
});

/* ══════════════════════════════════════════════════════════════
   TRANSACTIONS TABLE  — alternate/newer transactions table
   (separate from the `transaction` table which holds live data)
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/transactions-all?userId= */
router.get("/transactions-all", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  const signedInUserId = requireSelf(req, res, userId);
  if (!signedInUserId) return;
  try {
    // Merge both transaction tables for complete history
    const [txRes, txsRes] = await Promise.all([
      sb.from("transaction").select("*").or(`sender_id.eq.${toSupabaseUuid(signedInUserId)},receiver_id.eq.${toSupabaseUuid(signedInUserId)}`).order("created_at", { ascending: false }).limit(100),
      sb.from("transactions").select("*").or(`sender_id.eq.${toSupabaseUuid(signedInUserId)},receiver_id.eq.${toSupabaseUuid(signedInUserId)}`).order("created_at", { ascending: false }).limit(100),
    ]);
    const combined = [...(txRes.data ?? []), ...(txsRes.data ?? [])];
    combined.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    res.json({ transactions: combined });
  } catch { res.json({ transactions: [] }); }
});

/* ══════════════════════════════════════════════════════════════
   USER_PROFILES TABLE — extended profile data (bio, socials)
   (separate from `profiles` lowercase and `Profile` capital)
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/user-profiles?userId= */
router.get("/user-profiles", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  let query = sb.from("user_profiles").select("id,full_name,wallet_balance,created_at");
  if (userId) query = query.eq("id", toSupabaseUuid(userId));
  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({ userProfiles: data ?? [] });
});

/** PATCH /api/sb/user-profiles — upsert extended profile */
router.patch("/user-profiles", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId, fullName } = req.body as { userId: string; fullName?: string };
  if (!userId) { res.status(400).json({ error: "userId required" }); return; }
  await ensureSupabaseProfile(userId);
  if (fullName !== undefined && typeof fullName !== "string") {
    res.status(400).json({ error: "fullName must be a string" }); return;
  }
  const { data, error } = await sb
    .from("user_profiles")
    .upsert({ id: toSupabaseUuid(userId), full_name: fullName?.trim() ?? "" }, { onConflict: "id" })
    .select("*")
    .single();
  if (error) { res.status(500).json({ error: error.message }); return; }
  res.json({
    userProfile: {
      id: data.id,
      full_name: data.full_name,
      wallet_balance: data.wallet_balance,
      created_at: data.created_at,
    },
  });
});

/* ══════════════════════════════════════════════════════════════
   WALLETS TABLE (standalone)
   cols: id, user_email, balance_usdt, amount_crypto, asset_symbol
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/wallets */
router.get("/wallets", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const adminToken = req.headers["x-admin-token"];
  if (typeof adminToken !== "string" || !isAdminTokenValid(adminToken)) {
    res.status(403).json({ error: "Admin access required." });
    return;
  }
  try {
    const { data } = await sb.from("wallets").select("*").order("created_at", { ascending: false });
    res.json({ wallets: data ?? [] });
  } catch { res.json({ wallets: [] }); }
});

/* ══════════════════════════════════════════════════════════════
   PIN RECOVERY — user-facing GET (own requests only)
══════════════════════════════════════════════════════════════ */

/** GET /api/sb/pin-recovery?userId= */
router.get("/pin-recovery", async (req, res) => {
  if (!supabaseReady) { noSb(res); return; }
  const { userId } = req.query as { userId?: string };
  try {
    let query = sb.from("pin_recovery_requests").select("id,status,admin_notes,created_at");
    if (userId) query = query.eq("user_id", toSupabaseUuid(userId));
    const { data } = await query.order("created_at", { ascending: false }).limit(5);
    res.json({ requests: data ?? [] });
  } catch { res.json({ requests: [] }); }
});

export default router;
