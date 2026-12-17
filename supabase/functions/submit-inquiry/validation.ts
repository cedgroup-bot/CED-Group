export type ValidInquiry = {
  name: string;
  email: string;
  service: string;
  goal: string;
  turnstileToken: string;
};

export function normalizeOrigin(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password) return null;
    if (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "localhost")) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function validEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function validateInquiry(body: Record<string, unknown>): ValidInquiry | null {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const service = typeof body.service === "string" ? body.service.trim() : "";
  const goal = typeof body.goal === "string" ? body.goal.trim() : "";
  const turnstileToken = typeof body.turnstileToken === "string" ? body.turnstileToken : "";

  if (name.length < 2 || name.length > 120 ||
      !validEmail(email) ||
      service.length < 2 || service.length > 120 ||
      goal.length < 10 || goal.length > 5_000 ||
      turnstileToken.length < 10 || turnstileToken.length > 2_048) return null;

  return { name, email, service, goal, turnstileToken };
}

export type TurnstileResult = {
  success?: boolean;
  hostname?: string;
  action?: string;
  challenge_ts?: string;
};

export function validTurnstileResult(
  result: TurnstileResult,
  expectedHostname: string,
  nowMs = Date.now(),
): boolean {
  if (result.success !== true ||
      result.hostname !== expectedHostname ||
      result.action !== "ced_group_inquiry" ||
      typeof result.challenge_ts !== "string") return false;

  const challengeTime = Date.parse(result.challenge_ts);
  const ageMs = nowMs - challengeTime;
  return Number.isFinite(challengeTime) && ageMs >= -60_000 && ageMs <= 5 * 60_000;
}

export async function hashRateLimitKey(email: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(email.trim().toLowerCase()),
  );
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
