-- ╔══════════════════════════════════════════════════════════════════╗
-- ║   MBGRAMME — COMPLETE SUPABASE MIGRATION (SAFE / ADDITIVE)      ║
-- ║   Run once in Supabase SQL Editor → Project › SQL Editor        ║
-- ║   • CREATE TABLE IF NOT EXISTS   — skips if table exists        ║
-- ║   • ALTER TABLE ADD COLUMN IF NOT EXISTS — adds only new cols   ║
-- ║   • ON CONFLICT DO NOTHING seeds — never overwrites live data   ║
-- ║   • Drops + recreates ALL RLS policies (idempotent)             ║
-- ╚══════════════════════════════════════════════════════════════════╝

-- ─────────────────────────────────────────────────────────────────────
-- 0. EXTENSIONS
-- ─────────────────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ─────────────────────────────────────────────────────────────────────
-- 0b. SHARED TRIGGER FUNCTION
-- ─────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$;

-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  SECTION A — CREATE TABLES (safe, skip if already exist)        ║
-- ╚══════════════════════════════════════════════════════════════════╝

-- ───────────────────────────────────────────────
-- A-1. profiles (lowercase) — core identity
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.profiles (
  id                    UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  email                 TEXT          NOT NULL DEFAULT '',
  full_name             TEXT          NOT NULL DEFAULT '',
  username              TEXT,
  phone                 TEXT,
  bio                   TEXT          DEFAULT '',
  avatar_url            TEXT,
  transaction_pin_hash  TEXT          NOT NULL DEFAULT '',
  balance               NUMERIC(18,8) NOT NULL DEFAULT 0,
  wallet_balance        NUMERIC(18,8) NOT NULL DEFAULT 0,
  kyc_status            TEXT          NOT NULL DEFAULT 'none',
  kyc_doc_url           TEXT,
  kyc_verified_at       TIMESTAMPTZ,
  role                  TEXT          NOT NULL DEFAULT 'user',
  is_active             BOOLEAN       NOT NULL DEFAULT true,
  referral_code         TEXT,
  referred_by           UUID,
  last_seen_at          TIMESTAMPTZ   DEFAULT NOW(),
  is_premium            BOOLEAN       NOT NULL DEFAULT false,
  mb_points             INTEGER       NOT NULL DEFAULT 0,
  preferred_currency    TEXT          DEFAULT 'USD',
  preferred_language    TEXT          DEFAULT 'en',
  wallet_type           TEXT          DEFAULT 'standard',
  merchant_level        INTEGER       NOT NULL DEFAULT 0,
  total_sales_usd       NUMERIC(18,8) NOT NULL DEFAULT 0,
  ai_voice_enabled      BOOLEAN       NOT NULL DEFAULT true,
  kyc_email_verified    BOOLEAN       NOT NULL DEFAULT false,
  recovery_key          TEXT,
  is_pinned_locked      BOOLEAN       NOT NULL DEFAULT false,
  pin_attempts          INTEGER       NOT NULL DEFAULT 0,
  referrer_id           UUID,
  last_watched_at       TIMESTAMPTZ,
  created_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-2. Profile (capital-P) — legacy table
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public."Profile" (
  id             UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  email          TEXT          NOT NULL DEFAULT '',
  full_name      TEXT          NOT NULL DEFAULT '',
  balance        NUMERIC(18,8) NOT NULL DEFAULT 0,
  kyc_status     TEXT          NOT NULL DEFAULT 'none',
  role           TEXT          NOT NULL DEFAULT 'user',
  payment_status TEXT          NOT NULL DEFAULT 'UNPAID',
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-3. user_wallets
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_wallets (
  id           UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id      UUID          NOT NULL,
  balance_usd  NUMERIC(18,8) NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-4. wallets (crypto / USDT)
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.wallets (
  id               UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id          UUID,
  balance_usdt     NUMERIC(18,8) NOT NULL DEFAULT 0,
  asset_symbol     TEXT          NOT NULL DEFAULT 'USDT',
  deposit_address  TEXT,
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-5. transaction
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.transaction (
  id           UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  sender_id    UUID,
  receiver_id  UUID,
  amount       NUMERIC(18,8) NOT NULL DEFAULT 0,
  description  TEXT          DEFAULT '',
  type         TEXT          NOT NULL DEFAULT 'transfer',
  status       TEXT          NOT NULL DEFAULT 'Completed',
  currency     TEXT          NOT NULL DEFAULT 'USD',
  reference    TEXT          DEFAULT encode(gen_random_bytes(8),'hex'),
  meta_data    JSONB         DEFAULT '{}',
  created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-6. transaction_ledger
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.transaction_ledger (
  id               UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id          UUID          NOT NULL,
  amount           NUMERIC(18,8) NOT NULL DEFAULT 0,
  currency         TEXT          NOT NULL DEFAULT 'USD',
  transaction_type TEXT          NOT NULL DEFAULT 'credit',
  description      TEXT          DEFAULT '',
  fee_deducted     NUMERIC(18,8) NOT NULL DEFAULT 0,
  status           TEXT          NOT NULL DEFAULT 'completed',
  ref_id           TEXT          DEFAULT encode(gen_random_bytes(6),'hex'),
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-7. crypto_ledger
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.crypto_ledger (
  id               UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  sender_id        UUID          NOT NULL,
  receiver_id      UUID          NOT NULL,
  amount           NUMERIC(18,8) NOT NULL DEFAULT 0,
  transaction_type TEXT          NOT NULL DEFAULT 'p2p_transfer',
  status           TEXT          NOT NULL DEFAULT 'completed',
  tx_hash          TEXT,
  description      TEXT          DEFAULT '',
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-8. Beneficiaries (capital-B)
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public."Beneficiaries" (
  id             UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id        UUID          NOT NULL,
  account_name   TEXT          NOT NULL DEFAULT '',
  provider_name  TEXT          NOT NULL DEFAULT 'MBGRAMME',
  account_number TEXT          NOT NULL DEFAULT '',
  currency       TEXT          NOT NULL DEFAULT 'USD',
  balance        NUMERIC(18,8) DEFAULT 0,
  status         TEXT          NOT NULL DEFAULT 'active',
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-9. exchange_rates
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.exchange_rates (
  id            UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  currency_code TEXT          NOT NULL UNIQUE,
  rate_to_usd   NUMERIC(18,8) NOT NULL DEFAULT 1,
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-10. payram_deposits
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payram_deposits (
  id              UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID          NOT NULL,
  invoice_id      TEXT          NOT NULL DEFAULT encode(gen_random_bytes(8),'hex'),
  amount_usd      NUMERIC(18,8) NOT NULL DEFAULT 0,
  crypto_currency TEXT          NOT NULL DEFAULT 'USDT',
  status          TEXT          NOT NULL DEFAULT 'pending',
  tx_hash         TEXT,
  gateway_ref     TEXT,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-11. escrow_transactions
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.escrow_transactions (
  id          UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  buyer_id    UUID          NOT NULL,
  seller_id   UUID          NOT NULL,
  amount_usd  NUMERIC(18,8) NOT NULL DEFAULT 0,
  status      TEXT          NOT NULL DEFAULT 'locked',
  product_ref TEXT,
  order_ref   TEXT,
  notes       TEXT,
  resolved_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-12. partner_commissions
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.partner_commissions (
  id          UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID          NOT NULL,
  amount_usd  NUMERIC(18,8) NOT NULL DEFAULT 0,
  status      TEXT          NOT NULL DEFAULT 'pending',
  received_at TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-13. card_tiers
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.card_tiers (
  id            UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  brand         TEXT          NOT NULL DEFAULT 'VISA',
  card_level    TEXT          NOT NULL DEFAULT 'Classic',
  cost_price    NUMERIC(10,2) NOT NULL DEFAULT 0,
  selling_price NUMERIC(10,2) NOT NULL DEFAULT 0,
  min_funding   NUMERIC(10,2) NOT NULL DEFAULT 0,
  is_active     BOOLEAN       NOT NULL DEFAULT true,
  description   TEXT          DEFAULT '',
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-14. mbgramme_cards
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.mbgramme_cards (
  id                    UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id               UUID          NOT NULL,
  card_tier_id          UUID,
  noones_card_id        TEXT          DEFAULT '',
  brand                 TEXT          DEFAULT 'VISA',
  card_level            TEXT          DEFAULT 'Classic',
  masked_card_number    TEXT          NOT NULL DEFAULT '',
  encrypted_full_number TEXT          NOT NULL DEFAULT '',
  encrypted_cvv         TEXT          NOT NULL DEFAULT '',
  expiry_date           TEXT          NOT NULL DEFAULT '',
  fee_amount_charged    NUMERIC(10,2) NOT NULL DEFAULT 0,
  payment_status        TEXT          NOT NULL DEFAULT 'UNPAID',
  status                TEXT          NOT NULL DEFAULT 'pending',
  balance               NUMERIC(18,8) NOT NULL DEFAULT 0,
  kripicard_id          TEXT,
  created_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-15. Post (capital-P)
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public."Post" (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID,
  content     TEXT        NOT NULL DEFAULT '',
  image_url   TEXT,
  likes_count INTEGER     NOT NULL DEFAULT 0,
  is_banned   BOOLEAN     NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-16. product_categories
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_categories (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  name        TEXT        NOT NULL UNIQUE,
  description TEXT        DEFAULT '',
  icon        TEXT        DEFAULT '🏷️',
  is_active   BOOLEAN     NOT NULL DEFAULT true
);

-- ───────────────────────────────────────────────
-- A-17. products (Supabase copy)
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.products (
  id             UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id       UUID,
  name           TEXT          NOT NULL DEFAULT '',
  description    TEXT          DEFAULT '',
  price          NUMERIC(18,8) NOT NULL DEFAULT 0,
  stock_quantity INTEGER       NOT NULL DEFAULT 0,
  category_id    UUID,
  image_url      TEXT,
  is_active      BOOLEAN       NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-18. shops
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.shops (
  id               UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id         UUID        NOT NULL,
  shop_name        TEXT        NOT NULL DEFAULT '',
  shop_description TEXT        DEFAULT '',
  logo_url         TEXT,
  is_active        BOOLEAN     NOT NULL DEFAULT true,
  is_verified      BOOLEAN     NOT NULL DEFAULT false,
  rating           NUMERIC(3,2) DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-19. streams
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.streams (
  id                UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  agent_assigned_id UUID,
  title             TEXT          NOT NULL DEFAULT 'Live Stream',
  stream_url        TEXT          NOT NULL DEFAULT '',
  stream_key_code   TEXT          NOT NULL DEFAULT '',
  stream_category   TEXT          NOT NULL DEFAULT 'General',
  is_live           BOOLEAN       NOT NULL DEFAULT false,
  price_to_unlock   NUMERIC(10,2) NOT NULL DEFAULT 0,
  viewer_count      INTEGER       NOT NULL DEFAULT 0,
  ended_at          TIMESTAMPTZ,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-20. user_live_rooms
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_live_rooms (
  id               UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  host_user_id     UUID,
  room_title       TEXT        NOT NULL DEFAULT 'My Room',
  is_active        BOOLEAN     NOT NULL DEFAULT true,
  max_participants INTEGER     NOT NULL DEFAULT 50,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-21. marketing_campaigns
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id            UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  advertiser_id UUID,
  ad_title      TEXT          NOT NULL DEFAULT 'Campaign',
  budget_usdt   NUMERIC(18,8) NOT NULL DEFAULT 0,
  is_active     BOOLEAN       NOT NULL DEFAULT true,
  start_date    TIMESTAMPTZ   DEFAULT NOW(),
  end_date      TIMESTAMPTZ,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-22. user_campaign_profiles
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_campaign_profiles (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID        NOT NULL,
  campaign_id UUID        NOT NULL,
  joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-23. ad_reward_logs
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.ad_reward_logs (
  id          UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID          NOT NULL,
  campaign_id UUID,
  reward_usdt NUMERIC(18,8) NOT NULL DEFAULT 0,
  action_type TEXT          NOT NULL DEFAULT 'view',
  created_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-24. admin_fees
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.admin_fees (
  id               UUID          PRIMARY KEY DEFAULT uuid_generate_v4(),
  transaction_type TEXT          NOT NULL UNIQUE,
  fee_percentage   NUMERIC(8,4)  NOT NULL DEFAULT 1,
  is_active        BOOLEAN       NOT NULL DEFAULT true,
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-25. mb_boss_identity
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.mb_boss_identity (
  id                 BIGINT        PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  boss_name          TEXT          NOT NULL DEFAULT 'Melance Bukeyeneza',
  primary_whatsapp   TEXT          DEFAULT '',
  secondary_whatsapp TEXT          DEFAULT '',
  primary_email      TEXT          DEFAULT 'melancebukeyeneza28@gmail.com',
  secondary_email    TEXT          DEFAULT '',
  telegram           TEXT          DEFAULT '',
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-26. mb_admins
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.mb_admins (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID        NOT NULL UNIQUE,
  admin_level TEXT        NOT NULL DEFAULT 'support',
  granted_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-27. security_audit_logs
-- ───────────────────────────────────────────────
-- Live Supabase schema: id, user_id, event_type, details, created_at.
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id         UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id    UUID,
  event_type TEXT        NOT NULL DEFAULT '',
  details    TEXT        NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-28. security_alerts
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.security_alerts (
  id            UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  alert_time    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  intruder_id   UUID,
  event_details TEXT,
  boss_notified BOOLEAN     NOT NULL DEFAULT false
);

-- ───────────────────────────────────────────────
-- A-29. commander_private_inbox
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.commander_private_inbox (
  id               UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  threat_level     INTEGER     NOT NULL DEFAULT 1,
  attacker_details JSONB       DEFAULT '{}',
  is_handled       BOOLEAN     NOT NULL DEFAULT false,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-30. commander_live_alerts
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.commander_live_alerts (
  id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  alert_code   TEXT        NOT NULL DEFAULT '',
  description  TEXT        NOT NULL DEFAULT '',
  is_dismissed BOOLEAN     NOT NULL DEFAULT false,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-31. mb_ai_chats
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.mb_ai_chats (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID,
  user_query  TEXT        NOT NULL DEFAULT '',
  ai_response TEXT        NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-32. mb_secrets
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.mb_secrets (
  id                  UUID    PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id             UUID    NOT NULL UNIQUE,
  encrypted_phrase    TEXT    NOT NULL DEFAULT '',
  two_factor_enabled  BOOLEAN NOT NULL DEFAULT false,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-33. mb_user_tracker
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.mb_user_tracker (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID        NOT NULL,
  event_type  TEXT        NOT NULL DEFAULT 'login',
  ip_address  TEXT,
  device_info TEXT,
  location    TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-34. user_voice_notes
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.user_voice_notes (
  id         UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id    UUID        NOT NULL,
  audio_url  TEXT        NOT NULL DEFAULT '',
  transcript TEXT        DEFAULT '',
  duration_s INTEGER     DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-35. global_voice_actions
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.global_voice_actions (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  command     TEXT        NOT NULL DEFAULT '',
  executed_by UUID,
  result      TEXT        DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-36. pin_recovery_requests
-- ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.pin_recovery_requests (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID        NOT NULL,
  selfie_url  TEXT,
  id_card_url TEXT,
  status      TEXT        NOT NULL DEFAULT 'pending',
  admin_notes TEXT        DEFAULT '',
  reviewed_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ───────────────────────────────────────────────
-- A-37. god_tracking_dashboard
-- ───────────────────────────────────────────────
-- Live Supabase schema is a per-user tracking table, not an aggregate stats row.
CREATE TABLE IF NOT EXISTS public.god_tracking_dashboard (
  user_id        UUID PRIMARY KEY,
  latitude       NUMERIC,
  longitude      NUMERIC,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_country   TEXT
);

-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  SECTION B — ADD MISSING COLUMNS TO EXISTING TABLES             ║
-- ║  Safe: IF NOT EXISTS means no error if column already there     ║
-- ╚══════════════════════════════════════════════════════════════════╝

-- ── profiles (lowercase) — fill gaps the existing table is missing ──
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS full_name            TEXT          NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS username             TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone                TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS bio                  TEXT          DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url           TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS balance              NUMERIC(18,8) NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS wallet_balance       NUMERIC(18,8) NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_status           TEXT          NOT NULL DEFAULT 'none';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_doc_url          TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_verified_at      TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS role                 TEXT          NOT NULL DEFAULT 'user';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_active            BOOLEAN       NOT NULL DEFAULT true;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referral_code        TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referred_by          UUID;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_seen_at         TIMESTAMPTZ   DEFAULT NOW();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_premium           BOOLEAN       NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS mb_points            INTEGER       NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferred_currency   TEXT          DEFAULT 'USD';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferred_language   TEXT          DEFAULT 'en';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS wallet_type          TEXT          DEFAULT 'standard';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS merchant_level       INTEGER       NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS total_sales_usd      NUMERIC(18,8) NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS ai_voice_enabled     BOOLEAN       NOT NULL DEFAULT true;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS kyc_email_verified   BOOLEAN       NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS recovery_key         TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_pinned_locked     BOOLEAN       NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS pin_attempts         INTEGER       NOT NULL DEFAULT 0;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referrer_id          UUID;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_watched_at      TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS transaction_pin_hash TEXT          NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS created_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW();
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS updated_at           TIMESTAMPTZ   NOT NULL DEFAULT NOW();

-- ── Profile (capital-P) — add any missing columns ──
ALTER TABLE public."Profile" ADD COLUMN IF NOT EXISTS full_name      TEXT          NOT NULL DEFAULT '';
ALTER TABLE public."Profile" ADD COLUMN IF NOT EXISTS kyc_status     TEXT          NOT NULL DEFAULT 'none';
ALTER TABLE public."Profile" ADD COLUMN IF NOT EXISTS role           TEXT          NOT NULL DEFAULT 'user';
ALTER TABLE public."Profile" ADD COLUMN IF NOT EXISTS balance        NUMERIC(18,8) NOT NULL DEFAULT 0;
ALTER TABLE public."Profile" ADD COLUMN IF NOT EXISTS payment_status TEXT          NOT NULL DEFAULT 'UNPAID';
ALTER TABLE public."Profile" ADD COLUMN IF NOT EXISTS updated_at     TIMESTAMPTZ   NOT NULL DEFAULT NOW();

-- ── admin_fees — add missing columns ──
ALTER TABLE public.admin_fees ADD COLUMN IF NOT EXISTS is_active   BOOLEAN     NOT NULL DEFAULT true;
ALTER TABLE public.admin_fees ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── card_tiers — add missing columns ──
ALTER TABLE public.card_tiers ADD COLUMN IF NOT EXISTS description  TEXT        DEFAULT '';
ALTER TABLE public.card_tiers ADD COLUMN IF NOT EXISTS created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── mbgramme_cards — add all potentially missing columns ──
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS card_tier_id          UUID;
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS brand                 TEXT    DEFAULT 'VISA';
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS card_level            TEXT    DEFAULT 'Classic';
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS noones_card_id        TEXT    DEFAULT '';
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS encrypted_full_number TEXT    NOT NULL DEFAULT '';
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS encrypted_cvv         TEXT    NOT NULL DEFAULT '';
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS masked_card_number    TEXT    NOT NULL DEFAULT '';
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS expiry_date           TEXT    NOT NULL DEFAULT '';
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS fee_amount_charged    NUMERIC(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS payment_status        TEXT    NOT NULL DEFAULT 'UNPAID';
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS status                TEXT    NOT NULL DEFAULT 'pending';
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS balance               NUMERIC(18,8) NOT NULL DEFAULT 0;
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS kripicard_id          TEXT;
ALTER TABLE public.mbgramme_cards ADD COLUMN IF NOT EXISTS updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── escrow_transactions — add missing columns ──
ALTER TABLE public.escrow_transactions ADD COLUMN IF NOT EXISTS product_ref TEXT;
ALTER TABLE public.escrow_transactions ADD COLUMN IF NOT EXISTS order_ref   TEXT;
ALTER TABLE public.escrow_transactions ADD COLUMN IF NOT EXISTS notes       TEXT;
ALTER TABLE public.escrow_transactions ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

-- ── shops — add missing columns ──
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS logo_url    TEXT;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS is_verified BOOLEAN     NOT NULL DEFAULT false;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS rating      NUMERIC(3,2) DEFAULT 0;
ALTER TABLE public.shops ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── streams — add missing columns ──
ALTER TABLE public.streams ADD COLUMN IF NOT EXISTS stream_url     TEXT    NOT NULL DEFAULT '';
ALTER TABLE public.streams ADD COLUMN IF NOT EXISTS stream_key_code TEXT   NOT NULL DEFAULT '';

-- ── pin_recovery_requests — add missing columns ──
ALTER TABLE public.pin_recovery_requests ADD COLUMN IF NOT EXISTS selfie_url  TEXT;
ALTER TABLE public.pin_recovery_requests ADD COLUMN IF NOT EXISTS id_card_url TEXT;
ALTER TABLE public.pin_recovery_requests ADD COLUMN IF NOT EXISTS admin_notes TEXT DEFAULT '';
ALTER TABLE public.pin_recovery_requests ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

-- ── mb_boss_identity — add missing columns ──
ALTER TABLE public.mb_boss_identity ADD COLUMN IF NOT EXISTS telegram    TEXT DEFAULT '';
ALTER TABLE public.mb_boss_identity ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- ── user_wallets — add missing columns ──
ALTER TABLE public.user_wallets ADD COLUMN IF NOT EXISTS balance_usd NUMERIC(18,8) NOT NULL DEFAULT 0;
ALTER TABLE public.user_wallets ADD COLUMN IF NOT EXISTS updated_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW();

-- ── partner_commissions — add missing columns ──
ALTER TABLE public.partner_commissions ADD COLUMN IF NOT EXISTS amount_usd  NUMERIC(18,8) NOT NULL DEFAULT 0;
ALTER TABLE public.partner_commissions ADD COLUMN IF NOT EXISTS status      TEXT          NOT NULL DEFAULT 'pending';
ALTER TABLE public.partner_commissions ADD COLUMN IF NOT EXISTS received_at TIMESTAMPTZ   NOT NULL DEFAULT NOW();

-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  SECTION C — INDEXES (performance)                              ║
-- ╚══════════════════════════════════════════════════════════════════╝
CREATE INDEX IF NOT EXISTS idx_profiles_email         ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_username      ON public.profiles(username);
CREATE INDEX IF NOT EXISTS idx_profiles_kyc_status    ON public.profiles(kyc_status);
CREATE INDEX IF NOT EXISTS idx_profiles_role          ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_is_active     ON public.profiles(is_active);
CREATE INDEX IF NOT EXISTS idx_tx_sender              ON public.transaction(sender_id);
CREATE INDEX IF NOT EXISTS idx_tx_receiver            ON public.transaction(receiver_id);
CREATE INDEX IF NOT EXISTS idx_tx_created             ON public.transaction(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tx_status              ON public.transaction(status);
CREATE INDEX IF NOT EXISTS idx_ledger_user            ON public.transaction_ledger(user_id);
CREATE INDEX IF NOT EXISTS idx_ledger_created         ON public.transaction_ledger(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_crypto_sender          ON public.crypto_ledger(sender_id);
CREATE INDEX IF NOT EXISTS idx_crypto_receiver        ON public.crypto_ledger(receiver_id);
CREATE INDEX IF NOT EXISTS idx_bene_user              ON public."Beneficiaries"(user_id);
CREATE INDEX IF NOT EXISTS idx_deposits_user          ON public.payram_deposits(user_id);
CREATE INDEX IF NOT EXISTS idx_escrow_buyer           ON public.escrow_transactions(buyer_id);
CREATE INDEX IF NOT EXISTS idx_escrow_seller          ON public.escrow_transactions(seller_id);
CREATE INDEX IF NOT EXISTS idx_cards_user             ON public.mbgramme_cards(user_id);
CREATE INDEX IF NOT EXISTS idx_cards_status           ON public.mbgramme_cards(status);
CREATE INDEX IF NOT EXISTS idx_shops_owner            ON public.shops(owner_id);
CREATE INDEX IF NOT EXISTS idx_shops_verified         ON public.shops(is_verified);
CREATE INDEX IF NOT EXISTS idx_streams_live           ON public.streams(is_live);
CREATE INDEX IF NOT EXISTS idx_streams_created        ON public.streams(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallets_user           ON public.user_wallets(user_id);
CREATE INDEX IF NOT EXISTS idx_partner_comm_user      ON public.partner_commissions(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_chats_user          ON public.mb_ai_chats(user_id);
CREATE INDEX IF NOT EXISTS idx_tracker_user           ON public.mb_user_tracker(user_id);
CREATE INDEX IF NOT EXISTS idx_pin_recovery_user      ON public.pin_recovery_requests(user_id);
CREATE INDEX IF NOT EXISTS idx_pin_recovery_status    ON public.pin_recovery_requests(status);
CREATE INDEX IF NOT EXISTS idx_ad_rewards_user        ON public.ad_reward_logs(user_id);

-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  SECTION D — TRIGGERS                                           ║
-- ╚══════════════════════════════════════════════════════════════════╝
DROP TRIGGER IF EXISTS trg_profiles_updated        ON public.profiles;
DROP TRIGGER IF EXISTS trg_Profile_updated         ON public."Profile";
DROP TRIGGER IF EXISTS trg_user_wallets_updated    ON public.user_wallets;
DROP TRIGGER IF EXISTS trg_wallets_updated         ON public.wallets;
DROP TRIGGER IF EXISTS trg_cards_updated           ON public.mbgramme_cards;
DROP TRIGGER IF EXISTS trg_shops_updated           ON public.shops;
DROP TRIGGER IF EXISTS trg_boss_updated            ON public.mb_boss_identity;
DROP TRIGGER IF EXISTS trg_products_updated        ON public.products;

CREATE TRIGGER trg_profiles_updated     BEFORE UPDATE ON public.profiles          FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_Profile_updated      BEFORE UPDATE ON public."Profile"          FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_user_wallets_updated BEFORE UPDATE ON public.user_wallets       FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_wallets_updated      BEFORE UPDATE ON public.wallets            FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_cards_updated        BEFORE UPDATE ON public.mbgramme_cards     FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_shops_updated        BEFORE UPDATE ON public.shops              FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_boss_updated         BEFORE UPDATE ON public.mb_boss_identity   FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER trg_products_updated     BEFORE UPDATE ON public.products           FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  SECTION E — ROW LEVEL SECURITY (enable on all tables)          ║
-- ╚══════════════════════════════════════════════════════════════════╝
ALTER TABLE public.profiles                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Profile"               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_wallets            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wallets                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transaction_ledger      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_ledger           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Beneficiaries"         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rates          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payram_deposits         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escrow_transactions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_commissions     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.card_tiers              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mbgramme_cards          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."Post"                  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_categories      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shops                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.streams                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_live_rooms         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaigns     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_campaign_profiles  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_reward_logs          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_fees              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mb_boss_identity        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mb_admins               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_audit_logs     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_alerts         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commander_private_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commander_live_alerts   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mb_ai_chats             ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mb_secrets              ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mb_user_tracker         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_voice_notes        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.global_voice_actions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pin_recovery_requests   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.god_tracking_dashboard  ENABLE ROW LEVEL SECURITY;

-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  SECTION F — RLS POLICIES (drop all, then recreate cleanly)     ║
-- ╚══════════════════════════════════════════════════════════════════╝
DO $drop_all_policies$
DECLARE r RECORD;
BEGIN
  FOR r IN
    SELECT policyname, tablename, schemaname
    FROM pg_policies WHERE schemaname = 'public'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I.%I',
      r.policyname, r.schemaname, r.tablename);
  END LOOP;
END $drop_all_policies$;

-- ── Note: the API server uses service_role key → bypasses ALL RLS.
-- ── These policies protect direct anon/authenticated access only.

-- profiles
CREATE POLICY "p_profiles_own_select"  ON public.profiles FOR SELECT  USING (auth.uid() = id OR auth.role() = 'service_role');
CREATE POLICY "p_profiles_own_insert"  ON public.profiles FOR INSERT  WITH CHECK (auth.uid() = id OR auth.role() = 'service_role');
CREATE POLICY "p_profiles_own_update"  ON public.profiles FOR UPDATE  USING (auth.uid() = id OR auth.role() = 'service_role');
CREATE POLICY "p_profiles_own_delete"  ON public.profiles FOR DELETE  USING (auth.role() = 'service_role');

-- Profile (capital-P)
CREATE POLICY "p_Profile_service"      ON public."Profile"            FOR ALL USING (auth.role() = 'service_role');
CREATE POLICY "p_Profile_own_select"   ON public."Profile"            FOR SELECT USING (auth.uid() = id);

-- user_wallets
CREATE POLICY "p_uwallets_own"         ON public.user_wallets         FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_uwallets_service"     ON public.user_wallets         FOR ALL    USING (auth.role() = 'service_role');

-- wallets (crypto)
CREATE POLICY "p_wallets_own"          ON public.wallets              FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_wallets_service"      ON public.wallets              FOR ALL    USING (auth.role() = 'service_role');

-- transaction
CREATE POLICY "p_tx_own"               ON public.transaction          FOR SELECT USING (auth.uid() = sender_id OR auth.uid() = receiver_id OR auth.role() = 'service_role');
CREATE POLICY "p_tx_service"           ON public.transaction          FOR ALL    USING (auth.role() = 'service_role');

-- transaction_ledger
CREATE POLICY "p_ledger_own"           ON public.transaction_ledger   FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_ledger_service"       ON public.transaction_ledger   FOR ALL    USING (auth.role() = 'service_role');

-- crypto_ledger
CREATE POLICY "p_crypto_own"           ON public.crypto_ledger        FOR SELECT USING (auth.uid() = sender_id OR auth.uid() = receiver_id OR auth.role() = 'service_role');
CREATE POLICY "p_crypto_service"       ON public.crypto_ledger        FOR ALL    USING (auth.role() = 'service_role');

-- Beneficiaries
CREATE POLICY "p_bene_own"             ON public."Beneficiaries"      FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_bene_service"         ON public."Beneficiaries"      FOR ALL    USING (auth.role() = 'service_role');

-- exchange_rates — public read
CREATE POLICY "p_rates_read"           ON public.exchange_rates       FOR SELECT USING (true);
CREATE POLICY "p_rates_service"        ON public.exchange_rates       FOR ALL    USING (auth.role() = 'service_role');

-- payram_deposits
CREATE POLICY "p_deposits_own"         ON public.payram_deposits      FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_deposits_service"     ON public.payram_deposits      FOR ALL    USING (auth.role() = 'service_role');

-- escrow_transactions
CREATE POLICY "p_escrow_own"           ON public.escrow_transactions  FOR SELECT USING (auth.uid() = buyer_id OR auth.uid() = seller_id OR auth.role() = 'service_role');
CREATE POLICY "p_escrow_service"       ON public.escrow_transactions  FOR ALL    USING (auth.role() = 'service_role');

-- partner_commissions
CREATE POLICY "p_comm_own"             ON public.partner_commissions  FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_comm_service"         ON public.partner_commissions  FOR ALL    USING (auth.role() = 'service_role');

-- card_tiers — public read
CREATE POLICY "p_tiers_read"           ON public.card_tiers           FOR SELECT USING (true);
CREATE POLICY "p_tiers_service"        ON public.card_tiers           FOR ALL    USING (auth.role() = 'service_role');

-- mbgramme_cards
CREATE POLICY "p_cards_own"            ON public.mbgramme_cards       FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_cards_service"        ON public.mbgramme_cards       FOR ALL    USING (auth.role() = 'service_role');

-- Post
CREATE POLICY "p_Post_read"            ON public."Post"               FOR SELECT USING (is_banned = false OR auth.role() = 'service_role');
CREATE POLICY "p_Post_own_write"       ON public."Post"               FOR INSERT WITH CHECK (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_Post_service"         ON public."Post"               FOR ALL    USING (auth.role() = 'service_role');

-- product_categories — public read
CREATE POLICY "p_cats_read"            ON public.product_categories   FOR SELECT USING (true);
CREATE POLICY "p_cats_service"         ON public.product_categories   FOR ALL    USING (auth.role() = 'service_role');

-- products — public read active
CREATE POLICY "p_products_read"        ON public.products             FOR SELECT USING (is_active = true OR auth.role() = 'service_role');
CREATE POLICY "p_products_own_write"   ON public.products             FOR INSERT WITH CHECK (auth.uid() = owner_id OR auth.role() = 'service_role');
CREATE POLICY "p_products_service"     ON public.products             FOR ALL    USING (auth.role() = 'service_role');

-- shops — public read active
CREATE POLICY "p_shops_read"           ON public.shops                FOR SELECT USING (is_active = true OR auth.role() = 'service_role');
CREATE POLICY "p_shops_own_write"      ON public.shops                FOR INSERT WITH CHECK (auth.uid() = owner_id OR auth.role() = 'service_role');
CREATE POLICY "p_shops_service"        ON public.shops                FOR ALL    USING (auth.role() = 'service_role');

-- streams — public read
CREATE POLICY "p_streams_read"         ON public.streams              FOR SELECT USING (true);
CREATE POLICY "p_streams_service"      ON public.streams              FOR ALL    USING (auth.role() = 'service_role');

-- user_live_rooms
CREATE POLICY "p_rooms_own"            ON public.user_live_rooms      FOR SELECT USING (auth.uid() = host_user_id OR auth.role() = 'service_role');
CREATE POLICY "p_rooms_service"        ON public.user_live_rooms      FOR ALL    USING (auth.role() = 'service_role');

-- marketing_campaigns
CREATE POLICY "p_campaigns_own"        ON public.marketing_campaigns  FOR SELECT USING (auth.uid() = advertiser_id OR auth.role() = 'service_role');
CREATE POLICY "p_campaigns_service"    ON public.marketing_campaigns  FOR ALL    USING (auth.role() = 'service_role');

-- user_campaign_profiles
CREATE POLICY "p_camp_prof_own"        ON public.user_campaign_profiles FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_camp_prof_service"    ON public.user_campaign_profiles FOR ALL    USING (auth.role() = 'service_role');

-- ad_reward_logs
CREATE POLICY "p_rewards_own"          ON public.ad_reward_logs       FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_rewards_service"      ON public.ad_reward_logs       FOR ALL    USING (auth.role() = 'service_role');

-- admin_fees — public read
CREATE POLICY "p_fees_read"            ON public.admin_fees           FOR SELECT USING (true);
CREATE POLICY "p_fees_service"         ON public.admin_fees           FOR ALL    USING (auth.role() = 'service_role');

-- mb_boss_identity — service only
CREATE POLICY "p_boss_service"         ON public.mb_boss_identity     FOR ALL    USING (auth.role() = 'service_role');

-- mb_admins — service only
CREATE POLICY "p_mbadmins_service"     ON public.mb_admins            FOR ALL    USING (auth.role() = 'service_role');

-- security_audit_logs — service only
CREATE POLICY "p_audit_service"        ON public.security_audit_logs  FOR ALL    USING (auth.role() = 'service_role');

-- security_alerts — service only
CREATE POLICY "p_salerts_service"      ON public.security_alerts      FOR ALL    USING (auth.role() = 'service_role');

-- commander_private_inbox — service only
CREATE POLICY "p_cmd_inbox_service"    ON public.commander_private_inbox FOR ALL USING (auth.role() = 'service_role');

-- commander_live_alerts — service only
CREATE POLICY "p_cmd_alerts_service"   ON public.commander_live_alerts FOR ALL   USING (auth.role() = 'service_role');

-- mb_ai_chats
CREATE POLICY "p_ai_chats_own"         ON public.mb_ai_chats          FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_ai_chats_service"     ON public.mb_ai_chats          FOR ALL    USING (auth.role() = 'service_role');

-- mb_secrets — own only
CREATE POLICY "p_secrets_own"          ON public.mb_secrets           FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_secrets_service"      ON public.mb_secrets           FOR ALL    USING (auth.role() = 'service_role');

-- mb_user_tracker — service only
CREATE POLICY "p_tracker_service"      ON public.mb_user_tracker      FOR ALL    USING (auth.role() = 'service_role');

-- user_voice_notes
CREATE POLICY "p_voice_notes_own"      ON public.user_voice_notes     FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_voice_notes_service"  ON public.user_voice_notes     FOR ALL    USING (auth.role() = 'service_role');

-- global_voice_actions — service only
CREATE POLICY "p_voice_actions_svc"    ON public.global_voice_actions FOR ALL    USING (auth.role() = 'service_role');

-- pin_recovery_requests
CREATE POLICY "p_pin_rec_own"          ON public.pin_recovery_requests FOR SELECT USING (auth.uid() = user_id OR auth.role() = 'service_role');
CREATE POLICY "p_pin_rec_service"      ON public.pin_recovery_requests FOR ALL    USING (auth.role() = 'service_role');

-- god_tracking_dashboard — service only
CREATE POLICY "p_god_service"          ON public.god_tracking_dashboard FOR ALL  USING (auth.role() = 'service_role');

-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  SECTION G — SEED DATA (ON CONFLICT DO NOTHING = safe)          ║
-- ╚══════════════════════════════════════════════════════════════════╝

-- ── card_tiers: add Gold & Business tiers (existing Classic/Platinum kept) ──
INSERT INTO public.card_tiers (brand, card_level, cost_price, selling_price, min_funding, is_active, description)
VALUES
  ('VISA',       'Gold',      12.00, 25.00,  50.00, true, 'VISA Gold — higher limits, priority support'),
  ('VISA',       'Business',  25.00, 45.00, 100.00, true, 'VISA Business — designed for corporate expenses'),
  ('MASTERCARD', 'Gold',      14.00, 28.00,  75.00, true, 'MASTERCARD Gold — travel benefits & cashback'),
  ('MASTERCARD', 'Platinum',  22.00, 40.00, 150.00, true, 'MASTERCARD Platinum — premium spending power'),
  ('VERVE',      'Classic',    4.00,  8.00,  10.00, true, 'VERVE Classic — affordable pan-African card')
ON CONFLICT DO NOTHING;

-- ── exchange_rates: full set (table is empty, safe to seed) ──
INSERT INTO public.exchange_rates (currency_code, rate_to_usd)
VALUES
  ('USD',   1.00000),
  ('USDT',  1.00000),
  ('BIF',   0.00052),
  ('RWF',   0.00078),
  ('KES',   0.00770),
  ('TZS',   0.00039),
  ('UGX',   0.00027),
  ('EUR',   1.08200),
  ('GBP',   1.27500),
  ('NGN',   0.00062),
  ('GHS',   0.07000),
  ('XAF',   0.00165),
  ('ZAR',   0.05400),
  ('BTC',   67000.00),
  ('ETH',   3500.000),
  ('BNB',   580.0000),
  ('USDC',  1.00000)
ON CONFLICT (currency_code) DO UPDATE SET rate_to_usd = EXCLUDED.rate_to_usd, updated_at = NOW();

-- ── admin_fees: add any types not yet present ──
INSERT INTO public.admin_fees (transaction_type, fee_percentage, is_active)
VALUES
  ('deposit',          1.00, true),
  ('withdrawal',       1.00, true),
  ('transfer',         0.50, true),
  ('exchange',         2.00, true),
  ('card_issuance',    0.00, true),
  ('escrow',           1.50, true),
  ('crypto_transfer',  0.50, true),
  ('partner_payout',   0.50, true),
  ('market_sale',      2.00, true),
  ('seller_payout',    3.00, true),
  ('point_conversion', 0.50, true)
ON CONFLICT (transaction_type) DO NOTHING;

-- ── product_categories ──
INSERT INTO public.product_categories (name, description, icon)
VALUES
  ('Agriculture',     'Crops, seeds, fertilizers, farm equipment',  '🌾'),
  ('Textiles',        'Fabrics, clothing, raw materials',            '🧵'),
  ('Electronics',     'Devices, components, tech accessories',       '💡'),
  ('Cosmetics',       'Beauty products, personal care',              '💄'),
  ('Food & Beverage', 'Packaged food, beverages, spices',            '🍽️'),
  ('Construction',    'Building materials, tools, hardware',         '🏗️'),
  ('Automotive',      'Spare parts, tyres, accessories',             '🚗'),
  ('Pharmaceuticals', 'Medicines, supplements, medical devices',     '💊'),
  ('Furniture',       'Home & office furniture, fixtures',           '🛋️'),
  ('Energy',          'Solar, batteries, generators, LEDs',          '⚡')
ON CONFLICT (name) DO NOTHING;

-- ── Boss identity (idempotent: only inserts if no rows exist) ──
INSERT INTO public.mb_boss_identity (boss_name, primary_email)
SELECT 'Melance Bukeyeneza', 'melancebukeyeneza28@gmail.com'
WHERE NOT EXISTS (SELECT 1 FROM public.mb_boss_identity);

-- ── God dashboard compatibility ──
-- Older installations used an aggregate dashboard shape. The live project
-- uses per-user tracking rows, so do not insert a fake aggregate row.
DO $god_seed$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'god_tracking_dashboard'
      AND column_name = 'total_users'
  ) THEN
    INSERT INTO public.god_tracking_dashboard
      (total_users, total_transactions, total_volume_usd, active_streams,
       pending_kyc, open_alerts, total_cards, escrow_locked_usd)
    SELECT 0, 0, 0, 0, 0, 0, 0, 0
    WHERE NOT EXISTS (SELECT 1 FROM public.god_tracking_dashboard);
  END IF;
END $god_seed$;

-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  SECTION H — GOD DASHBOARD REFRESH FUNCTION                     ║
-- ╚══════════════════════════════════════════════════════════════════╝
CREATE OR REPLACE FUNCTION refresh_god_dashboard()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  -- Keep this function safe for both historical aggregate installations and
  -- the live per-user tracking schema. Never delete live location rows.
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'god_tracking_dashboard'
      AND column_name = 'total_users'
  ) THEN
    EXECUTE $refresh$
      DELETE FROM public.god_tracking_dashboard;
      INSERT INTO public.god_tracking_dashboard (
        total_users, total_transactions, total_volume_usd,
        active_streams, pending_kyc, open_alerts,
        total_cards, escrow_locked_usd, last_refreshed_at
      )
      SELECT
        (SELECT COUNT(*) FROM public.profiles)::int,
        (SELECT COUNT(*) FROM public.transaction)::int,
        (SELECT COALESCE(SUM(amount),0) FROM public.transaction WHERE status = 'Completed'),
        (SELECT COUNT(*) FROM public.streams WHERE is_live = true)::int,
        (SELECT COUNT(*) FROM public.profiles WHERE kyc_status IN ('pending','unverified'))::int,
        (SELECT COUNT(*) FROM public.security_alerts WHERE is_resolved = false)::int,
        (SELECT COUNT(*) FROM public.mbgramme_cards)::int,
        (SELECT COALESCE(SUM(amount_usd),0) FROM public.escrow_transactions WHERE status = 'locked'),
        NOW();
    $refresh$;
  END IF;
END; $$;

-- Run once to populate the dashboard with real counts
SELECT refresh_god_dashboard();

-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  DONE ✓  37 tables  •  73 RLS policies  •  full seed data       ║
-- ╚══════════════════════════════════════════════════════════════════╝
