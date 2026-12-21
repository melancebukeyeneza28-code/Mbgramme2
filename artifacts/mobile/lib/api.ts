const DOMAIN = (process.env.EXPO_PUBLIC_DOMAIN || "").replace(/^https?:\/\//, "");
export const API_BASE = DOMAIN ? `https://${DOMAIN}/api` : "/api";
export const SOCKET_URL = DOMAIN ? `https://${DOMAIN}` : "";

export async function api<T = unknown>(
  path: string,
  init?: RequestInit
): Promise<T> {
  const url = `${API_BASE}${path.startsWith("/") ? path : `/${path}`}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`API ${res.status}: ${text || res.statusText}`);
  }
  return (await res.json()) as T;
}

export function mediaUrl(relativeOrAbs: string): string {
  if (!relativeOrAbs) return relativeOrAbs;
  if (relativeOrAbs.startsWith("http") || relativeOrAbs.startsWith("data:"))
    return relativeOrAbs;
  if (DOMAIN) return `https://${DOMAIN}${relativeOrAbs}`;
  return relativeOrAbs;
}
