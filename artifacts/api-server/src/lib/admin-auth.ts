import { createHmac, timingSafeEqual } from "node:crypto";

const ADMIN_EMAIL = "melancebukeyeneza28@gmail.com";
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 30;

function signingSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is required for admin authentication");
  return secret;
}

function signature(payload: string): string {
  return createHmac("sha256", signingSecret()).update(payload).digest("hex");
}

export function createAdminToken(userId: string): string {
  const expiresAt = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS;
  const payload = `${userId}.${expiresAt}`;
  return `${payload}.${signature(payload)}`;
}

export function isAdminTokenValid(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [userId, expiresAt, provided] = parts;
  if (!userId || !expiresAt || !provided || Number(expiresAt) < Math.floor(Date.now() / 1000)) return false;

  const expected = signature(`${userId}.${expiresAt}`);
  const expectedBuffer = Buffer.from(expected, "hex");
  const providedBuffer = Buffer.from(provided, "hex");
  return expectedBuffer.length === providedBuffer.length && timingSafeEqual(expectedBuffer, providedBuffer);
}

export function isAdminEmail(email: string | undefined): boolean {
  return email?.toLowerCase().trim() === ADMIN_EMAIL;
}

export function isConfiguredAdminPassword(password: string): boolean {
  const configured = process.env.MBGRAMME_ADMIN_PASSWORD;
  if (!configured) return false;
  const passwordBuffer = Buffer.from(password);
  const configuredBuffer = Buffer.from(configured);
  return passwordBuffer.length === configuredBuffer.length
    && timingSafeEqual(passwordBuffer, configuredBuffer);
}