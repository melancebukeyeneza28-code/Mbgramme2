---
name: Supabase schema reality
description: The actual live Supabase tables differ significantly from assumptions. Key findings from live probing.
---

## Actual `profiles` (lowercase) columns discovered live
Existing columns: `id, wallet_balance, is_premium, last_watched_at, mb_points, preferred_currency, preferred_language, wallet_type, kyc_status, transaction_pin_hash, email, recovery_key, is_pinned_locked, pin_attempts, merchant_level, total_sales_usd, referrer_id, referral_code, kyc_email_verified, ai_voice_enabled`

Missing (added by migration ALTER TABLE): `full_name, username, role, is_active, last_seen_at, kyc_verified_at, created_at, updated_at, bio, phone, avatar_url, referred_by`

**Why:** The Supabase project was set up separately with a different schema than what the app code expects. The migration SQL patches the gap with ADD COLUMN IF NOT EXISTS.

**How to apply:** `scripts/supabase_complete_migration.sql` — run in Supabase SQL Editor (Project › SQL Editor › Run). Cannot be run from shell (DNS not reachable from container).

## kyc_status values
`profiles` (lowercase) uses `'unverified'` (not `'none'`). `Profile` (capital-P) uses `'none'`. Admin queries must include both: `.in("kyc_status", ["pending","verified","unverified"])`.

## admin_fees
Table exists with 6 rows using WHOLE-NUMBER percentages (1 = 1%, 2 = 2%). Missing `is_active` and `updated_at` columns — added by migration. Do NOT overwrite existing fee values (ON CONFLICT DO NOTHING for existing types).

## exchange_rates
Table exists but is completely empty. Migration seeds all 17 currencies.

## mb_boss_identity
Uses BIGINT GENERATED ALWAYS AS IDENTITY for `id` (not UUID). Already has real data (boss phone numbers, emails).

## What already has live data (do not drop/recreate)
card_tiers (3 rows), transaction (3 rows), user_wallets ($16.94 total), shops (2), streams (1 live), escrow_transactions (1), pin_recovery_requests (2 pending), mbgramme_cards (1), mb_boss_identity (1 with real contact info).

## Service role key
The `SUPABASE_SERVICE_ROLE_KEY` secret is valid and works for REST API (PostgREST). Earlier "service role invalid" finding was incorrect or stale.

## Live-schema migration guardrails
`security_alerts` is a notification log (`alert_time, intruder_id, event_details, boss_notified`), while `god_tracking_dashboard` is per-user location data (`user_id, latitude, longitude, last_active_at, last_country`). The migration must not seed an aggregate dashboard row or delete tracking rows. `message` and `transactions` are separate live tables from the older `transaction` table.

**Why:** Running the historical aggregate dashboard SQL against the live table would either fail on missing columns or erase location data.

**How to apply:** Keep compatibility logic dynamic/conditional in SQL, and make API selects match the live OpenAPI schema instead of relying on `CREATE TABLE IF NOT EXISTS` to alter an existing table.
