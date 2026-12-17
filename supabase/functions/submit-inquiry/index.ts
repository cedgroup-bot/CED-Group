import { hashRateLimitKey, normalizeOrigin, validTurnstileResult, validateInquiry } from "./validation.ts";
import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const encoder = new TextEncoder();
const MAX_BODY_BYTES = 8_192;

async function notifyAdmins(client: any, event: {
  kind: "new_inquiry" | "blocked_submission" | "suspicious_activity";
  severity: "info" | "warning" | "critical";
  title: string;
  message: string;
  details?: Record<string, unknown>;
  dedupeKey: string;
}) {
  const { dedupeKey, ...notification } = event;
  try {
    const { error } = await client.from("admin_notifications").upsert({
      ...notification,
      dedupe_key: dedupeKey,
      details: notification.details ?? {},
    }, { onConflict: "dedupe_key", ignoreDuplicates: true });
    if (error) {
      console.error("Admin notification write failed:", error.code ?? "unknown");
      return;
    }

    const { data: saved, error: lookupError } = await client
      .from("admin_notifications")
      .select("id")
      .eq("dedupe_key", dedupeKey)
      .maybeSingle();
    if (lookupError || !saved?.id) return;

    // Email is strictly opt-in through server-only secrets. Realtime inbox
    // notifications continue to work when email delivery is not configured.
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const adminEmail = Deno.env.get("ADMIN_NOTIFICATION_EMAIL");
    const fromEmail = Deno.env.get("CED_GROUP_EMAIL_FROM");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!resendKey || !adminEmail || !fromEmail || !supabaseUrl || !serviceRoleKey) return;

    const { error: queueError } = await client
      .from("admin_notification_email_deliveries")
      .upsert({
        notification_id: saved.id,
        recipient_ref: "primary_admin",
        provider: "resend",
        status: "queued",
      }, { onConflict: "notification_id,recipient_ref,provider", ignoreDuplicates: true });
    if (queueError) {
      console.error("Admin email queue write failed:", queueError.code ?? "unknown");
      return;
    }

    const { data: delivery, error: deliveryError } = await client
      .from("admin_notification_email_deliveries")
      .select("id,status")
      .eq("notification_id", saved.id)
      .eq("recipient_ref", "primary_admin")
      .eq("provider", "resend")
      .maybeSingle();
    if (deliveryError || !delivery?.id || delivery.status !== "queued") return;

    try {
      const response = await fetch(`${supabaseUrl}/functions/v1/deliver-admin-notification-email`, {
        method: "POST",
        headers: {
          "authorization": `Bearer ${serviceRoleKey}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ delivery_id: delivery.id }),
        signal: AbortSignal.timeout(9_000),
      });
      if (!response.ok) console.error("Admin email worker returned:", response.status);
    } catch {
      // The queued row remains durable and can be retried by an operator.
      console.error("Admin email worker invocation failed.");
    }
  } catch {
    // Notification delivery must never turn a successful inquiry into a failure.
    console.error("Admin notification delivery encountered an unexpected error.");
  }
}

function json(status: number, body: Record<string, unknown>, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

Deno.serve(async (req: Request) => {
  const allowedOrigin = normalizeOrigin(Deno.env.get("CED_GROUP_SITE_ORIGIN") ?? null);
  const requestOrigin = normalizeOrigin(req.headers.get("origin"));
  const corsHeaders: Record<string, string> = {
    "vary": "Origin",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  };

  if (allowedOrigin && requestOrigin === allowedOrigin) {
    corsHeaders["access-control-allow-origin"] = allowedOrigin;
    corsHeaders["access-control-allow-methods"] = "POST, OPTIONS";
    corsHeaders["access-control-allow-headers"] = "content-type";
  }

  if (req.method === "OPTIONS") {
    if (!allowedOrigin || requestOrigin !== allowedOrigin) {
      return new Response(null, { status: 403, headers: corsHeaders });
    }
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json(405, { error: "Method not allowed." }, { ...corsHeaders, allow: "POST, OPTIONS" });
  }

  if (!allowedOrigin || requestOrigin !== allowedOrigin) {
    return json(403, { error: "Request origin is not allowed." }, corsHeaders);
  }

  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return json(415, { error: "Content-Type must be application/json." }, corsHeaders);
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return json(413, { error: "Request is too large." }, corsHeaders);
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
    if (encoder.encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return json(413, { error: "Request is too large." }, corsHeaders);
    }
  } catch {
    return json(400, { error: "Invalid request body." }, corsHeaders);
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid");
    body = parsed as Record<string, unknown>;
  } catch {
    return json(400, { error: "Invalid JSON." }, corsHeaders);
  }

  const inquiry = validateInquiry(body);
  if (!inquiry) {
    return json(400, { error: "Please check the inquiry details and security verification." }, corsHeaders);
  }
  const { name, email, service, goal, turnstileToken } = inquiry;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const turnstileSecret = Deno.env.get("TURNSTILE_SECRET_KEY");
  const expectedHostname = Deno.env.get("TURNSTILE_EXPECTED_HOSTNAME");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const rateLimitSecret = Deno.env.get("INQUIRY_RATE_LIMIT_HMAC_SECRET");

  if (!supabaseUrl || !anonKey || !turnstileSecret || !expectedHostname || !serviceRoleKey || !rateLimitSecret || new TextEncoder().encode(rateLimitSecret).byteLength < 32) {
    console.error("Inquiry endpoint configuration is incomplete.");
    return json(503, { error: "Inquiry service is not configured yet." }, corsHeaders);
  }

  const adminEventClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const formData = new FormData();
  formData.set("secret", turnstileSecret);
  formData.set("response", turnstileToken);
  const clientIp = req.headers.get("cf-connecting-ip");
  if (clientIp) formData.set("remoteip", clientIp);

  let verification: { success?: boolean; hostname?: string; action?: string; challenge_ts?: string };
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: formData,
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error("Turnstile verification unavailable");
    verification = await response.json();
  } catch {
    return json(503, { error: "Security verification is temporarily unavailable. Please try again." }, corsHeaders);
  }

  if (!validTurnstileResult(verification, expectedHostname)) {
    await notifyAdmins(adminEventClient, {
      kind: "suspicious_activity", severity: "warning",
      title: "Security verification rejected",
      message: "A project inquiry was blocked because its Turnstile verification was invalid.",
      details: { reason: "turnstile_rejected" },
      dedupeKey: `turnstile:${await hashRateLimitKey(turnstileToken, rateLimitSecret)}`,
    });
    return json(400, { error: "Security verification failed. Please try again." }, corsHeaders);
  }

  // The server-only service-role client may call only the restricted rate-limit RPC.
  // Inquiry rows are still inserted with the anon key and table RLS.
  const emailDigest = await hashRateLimitKey(email, rateLimitSecret);
  const { data: rateLimitRows, error: rateLimitError } = await adminEventClient.rpc("consume_inquiry_rate_limit", {
    p_email_digest: emailDigest,
    p_limit: 3,
    p_window_seconds: 900,
  });
  const rateLimit = Array.isArray(rateLimitRows) ? rateLimitRows[0] : null;
  if (rateLimitError || !rateLimit || typeof rateLimit.allowed !== "boolean") {
    console.error("Inquiry rate-limit check failed:", rateLimitError?.code ?? "invalid response");
    return json(503, { error: "Inquiry service is temporarily unavailable. Please try again later." }, corsHeaders);
  }
  if (!rateLimit.allowed) {
    const retryAfter = Math.max(1, Math.min(900, Number(rateLimit.retry_after_seconds) || 900));
    await notifyAdmins(adminEventClient, {
      kind: "blocked_submission", severity: "warning",
      title: "Inquiry rate limit blocked a submission",
      message: "A verified inquiry was blocked after exceeding the per-email submission limit.",
      details: { reason: "rate_limit", retry_after_seconds: retryAfter },
      dedupeKey: `rate-limit:${emailDigest}:${Math.floor(Date.now() / 900_000)}`,
    });
    return json(429, { error: "Too many inquiries from this email address. Please try again later." }, {
      ...corsHeaders,
      "retry-after": String(retryAfter),
    });
  }

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const { error } = await supabase.from("inquiries").insert({
    name,
    email,
    service,
    goal,
  });

  if (error) {
    console.error("Inquiry insert failed:", error.code ?? "unknown");
    return json(500, { error: "We could not submit your inquiry. Please try again later." }, corsHeaders);
  }

  await notifyAdmins(adminEventClient, {
    kind: "new_inquiry", severity: "info",
    title: "New website inquiry received",
    message: "A new verified inquiry is available in the administrator enquiries inbox.",
    details: { service },
    dedupeKey: `inquiry:${await hashRateLimitKey(`${emailDigest}:${service}:${goal}:${Math.floor(Date.now() / 60_000)}`, rateLimitSecret)}`,
  });

  return json(201, { ok: true, message: "Your inquiry has been received." }, corsHeaders);
});
