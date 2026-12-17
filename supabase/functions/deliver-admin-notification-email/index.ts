import { createClient } from "npm:@supabase/supabase-js@2.95.0";

const encoder = new TextEncoder();

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function safeEqual(left: string, right: string): boolean {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]!);
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });

  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const authorization = req.headers.get("authorization") ?? "";
  if (!serviceRoleKey || !safeEqual(authorization, `Bearer ${serviceRoleKey}`)) {
    return json(401, { error: "Unauthorized." });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const adminEmail = Deno.env.get("ADMIN_NOTIFICATION_EMAIL");
  const resendKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail = Deno.env.get("CED_GROUP_EMAIL_FROM");
  if (!supabaseUrl || !adminEmail || !resendKey || !fromEmail) {
    return json(503, { error: "Administrator email delivery is not configured." });
  }
  if (adminEmail.length > 254 || fromEmail.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail) ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
    return json(503, { error: "Administrator email configuration is invalid." });
  }

  let body: { delivery_id?: unknown };
  try {
    body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("invalid");
  } catch {
    return json(400, { error: "Invalid JSON body." });
  }
  const deliveryId = typeof body.delivery_id === "string" ? body.delivery_id : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(deliveryId)) {
    return json(400, { error: "A valid delivery_id is required." });
  }

  const db = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  // Atomic claim prevents two invocations from sending the same queued email.
  const { data: claimed, error: claimError } = await db
    .from("admin_notification_email_deliveries")
    .update({
      status: "sending",
      attempt_count: 1, // overwritten below using the previously selected count
      last_error_code: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", deliveryId)
    .eq("status", "queued")
    .select("id,notification_id,attempt_count")
    .maybeSingle();

  if (claimError) return json(500, { error: "Could not claim email delivery." });
  if (!claimed) return json(200, { ok: true, status: "already_processed" });

  // Load the trusted notification content only after the delivery has been claimed.
  const { data: notification, error: notificationError } = await db
    .from("admin_notifications")
    .select("kind,severity,title,message,created_at,details")
    .eq("id", claimed.notification_id)
    .maybeSingle();

  if (notificationError || !notification) {
    await db.from("admin_notification_email_deliveries").update({
      status: "failed", last_error_code: "notification_not_found",
      updated_at: new Date().toISOString(),
    }).eq("id", deliveryId);
    return json(500, { error: "Notification record unavailable." });
  }

  const subject = `[CED Group] ${notification.severity.toUpperCase()}: ${notification.title}`;
  const html = `<!doctype html><html><body style="font-family:Arial,sans-serif;color:#17212b">
    <h2>${escapeHtml(notification.title)}</h2>
    <p>${escapeHtml(notification.message)}</p>
    <p><strong>Type:</strong> ${escapeHtml(notification.kind.replaceAll("_", " "))}</p>
    <p><strong>Severity:</strong> ${escapeHtml(notification.severity)}</p>
    <p><strong>Received:</strong> ${escapeHtml(notification.created_at)}</p>
    <p style="color:#68737d;font-size:12px">CED Group administrator alert. Sign in to the private admin dashboard to review details.</p>
  </body></html>`;

  let providerMessageId: string | null = null;
  let failureCode: string | null = null;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "authorization": `Bearer ${resendKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ from: fromEmail, to: [adminEmail], subject, html }),
      signal: AbortSignal.timeout(8_000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      failureCode = `resend_http_${response.status}`;
    } else if (typeof result.id === "string") {
      providerMessageId = result.id;
    } else {
      failureCode = "resend_missing_message_id";
    }
  } catch {
    failureCode = "resend_network_error";
  }

  const now = new Date().toISOString();
  if (failureCode) {
    await db.from("admin_notification_email_deliveries").update({
      status: "failed",
      last_error_code: failureCode,
      updated_at: now,
    }).eq("id", deliveryId);
    return json(502, { ok: false, status: "failed", error: failureCode });
  }

  const { error: updateError } = await db.from("admin_notification_email_deliveries").update({
    status: "sent",
    provider_message_id: providerMessageId,
    last_error_code: null,
    sent_at: now,
    updated_at: now,
  }).eq("id", deliveryId);
  if (updateError) return json(500, { ok: false, status: "sent_but_unrecorded" });
  return json(200, { ok: true, status: "sent" });
});
