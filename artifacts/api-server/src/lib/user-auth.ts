import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

function signingSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is required for user sessions");
  return secret;
}

function sign(payload: string): string {
  return createHmac("sha256", signingSecret()).update(payload).digest("hex");
}

export function createUserSessionToken(userId: string): string {
  const encodedId = Buffer.from(userId, "utf8").toString("base64url");
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = `user-session.${encodedId}.${expiresAt}`;
  return `${payload}.${sign(payload)}`;
}

export function getUserIdFromSessionToken(token: string | undefined): string | undefined {
  if (!token) return undefined;
  const [prefix, encodedId, expiresAt, provided] = token.split(".");
  if (prefix !== "user-session" || !encodedId || !expiresAt || !provided) return undefined;
  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) < Math.floor(Date.now() / 1000)) return undefined;

  const payload = `${prefix}.${encodedId}.${expiresAt}`;
  const expectedBuffer = Buffer.from(sign(payload), "hex");
  const providedBuffer = Buffer.from(provided, "hex");
  if (expectedBuffer.length !== providedBuffer.length || !timingSafeEqual(expectedBuffer, providedBuffer)) {
    return undefined;
  }

  try {
    const userId = Buffer.from(encodedId, "base64url").toString("utf8");
    if (!userId || Buffer.from(userId, "utf8").toString("base64url") !== encodedId) return undefined;
    return userId;
  } catch {
    return undefined;
  }
}
