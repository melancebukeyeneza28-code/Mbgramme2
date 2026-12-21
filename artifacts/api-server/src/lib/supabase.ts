import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { logger } from "./logger";

const supabaseUrl = process.env["SUPABASE_URL"];
const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
const anonKey = process.env["SUPABASE_ANON_KEY"];

if (!supabaseUrl || !serviceRoleKey || !anonKey) {
  logger.warn(
    "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY / SUPABASE_ANON_KEY not set — Supabase features disabled"
  );
}

// Admin client — service role key bypasses Row-Level Security.
// Use for server-side reads/writes and admin auth operations.
export const supabaseAdmin = createClient(
  supabaseUrl ?? "https://placeholder.supabase.co",
  serviceRoleKey ?? "placeholder",
  { auth: { persistSession: false, autoRefreshToken: false } }
);

// Auth client — anon key, used only for signInWithPassword so that
// Supabase validates the password properly.
export const supabaseAuth = createClient(
  supabaseUrl ?? "https://placeholder.supabase.co",
  anonKey ?? "placeholder",
  { auth: { persistSession: false, autoRefreshToken: false } }
);

export const supabaseReady = Boolean(supabaseUrl && serviceRoleKey && anonKey);

/**
 * Replit user IDs (nanoid-style strings like "OhS2uJKgets5k9EMtNxBt") are not
 * valid UUIDs, but most Supabase tables have `user_id`/`sender_id`/etc. typed
 * as `uuid`. This deterministically derives a stable UUID from any Replit
 * user id (or passes through an already-valid UUID unchanged), so the same
 * Replit user always maps to the same Supabase-compatible UUID.
 */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function toSupabaseUuid(id: string | null | undefined): string | null {
  if (!id) return null;
  if (UUID_RE.test(id)) return id;
  const hash = createHash("sha256").update(id).digest("hex");
  return [
    hash.slice(0, 8),
    hash.slice(8, 12),
    "5" + hash.slice(13, 16),
    ((parseInt(hash[16] ?? "0", 16) & 0x3) | 0x8).toString(16) + hash.slice(17, 20),
    hash.slice(20, 32),
  ].join("-");
}

/**
 * Some Supabase tables have foreign keys pointing at `Profile.id`, while
 * others (e.g. mb_ai_chats, mbgramme_cards) point directly at the built-in
 * `auth.users.id`. A Replit user's derived UUID (see toSupabaseUuid) will
 * fail those FK checks unless BOTH a matching `Profile` row and a matching
 * `auth.users` row exist. Call this before any insert that references a
 * Replit user id in a FK column, to just-in-time provision both.
 */
const ensuredProfileIds = new Set<string>();

async function ensureSupabaseAuthUser(uuid: string, email: string): Promise<void> {
  // @supabase/supabase-js admin API forwards `id` straight to GoTrue, which
  // accepts a caller-supplied UUID for user migration scenarios.
  const { error } = await supabaseAdmin.auth.admin.createUser({
    id: uuid,
    email,
    email_confirm: true,
    password: `Mbg_${uuid}_AutoUser!`,
  });
  // Ignore "already registered" — the auth user already exists, which is fine.
  if (error && !/already been registered|already exists/i.test(error.message)) {
    logger.warn(`ensureSupabaseAuthUser: failed to create auth user for ${uuid}: ${error.message}`);
  }
}

async function ensureLowercaseProfile(uuid: string, email: string): Promise<void> {
  // A separate `profiles` (lowercase) table is 1:1 with auth.users.id and is
  // the FK target for several tables (shops.owner_id, escrow_transactions.*).
  const { data: existing } = await supabaseAdmin.from("profiles").select("id").eq("id", uuid).maybeSingle();
  if (existing) return;
  // `enforce_pin_exists` check constraint requires transaction_pin_hash to be set.
  const { error } = await supabaseAdmin
    .from("profiles")
    .insert({ id: uuid, email, transaction_pin_hash: createHash("sha256").update(`${uuid}-default-pin`).digest("hex") });
  if (error) logger.warn(`ensureLowercaseProfile: failed to upsert profiles row for ${uuid}: ${error.message}`);
}

export async function ensureSupabaseProfile(
  replitUserId: string | null | undefined,
  extra?: { fullName?: string; email?: string }
): Promise<string | null> {
  if (!replitUserId || !supabaseReady) return null;
  const uuid = toSupabaseUuid(replitUserId);
  if (!uuid) return null;
  if (ensuredProfileIds.has(uuid)) return uuid;

  const email = extra?.email ?? `${uuid}@mbgramme.local`;

  const { data: existing } = await supabaseAdmin.from("Profile").select("id").eq("id", uuid).maybeSingle();
  if (existing) {
    await ensureSupabaseAuthUser(uuid, email);
    await ensureLowercaseProfile(uuid, email);
    ensuredProfileIds.add(uuid);
    return uuid;
  }

  await ensureSupabaseAuthUser(uuid, email);
  await ensureLowercaseProfile(uuid, email);

  const { error } = await supabaseAdmin.from("Profile").insert({
    id: uuid,
    full_name: extra?.fullName ?? "Mbgramme User",
    email,
    balance: 0,
    kyc_status: "none",
    role: "user",
    created_at: new Date().toISOString(),
  });
  if (!error) ensuredProfileIds.add(uuid);
  else logger.warn(`ensureSupabaseProfile: failed to upsert Profile for ${replitUserId}: ${error.message}`);
  return uuid;
}
