import { normalizeOrigin, validTurnstileResult, validateInquiry } from "./validation.ts";
import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const encoder = new TextEncoder();
const MAX_BODY_BYTES = 8_192;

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

  if (!supabaseUrl || !anonKey || !turnstileSecret || !expectedHostname) {
    console.error("Inquiry endpoint configuration is incomplete.");
    return json(503, { error: "Inquiry service is not configured yet." }, corsHeaders);
  }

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
    return json(400, { error: "Security verification failed. Please try again." }, corsHeaders);
  }

  // Use only the public/anon key. The database RLS policy permits inserts
  // for the four visitor fields and denies public reads and modifications.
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

  return json(201, { ok: true, message: "Your inquiry has been received." }, corsHeaders);
});
