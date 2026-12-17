import { createClient } from "npm:@supabase/supabase-js@2.95.0";

function json(status: number, body: Record<string, unknown>, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

Deno.serve(async (req: Request) => {
  const allowedOrigin = Deno.env.get("CED_GROUP_SITE_ORIGIN") ?? "";
  const origin = req.headers.get("origin") ?? "";
  const cors: Record<string, string> = { vary: "Origin", "x-content-type-options": "nosniff" };
  if (allowedOrigin && origin === allowedOrigin) {
    cors["access-control-allow-origin"] = allowedOrigin;
    cors["access-control-allow-methods"] = "POST, OPTIONS";
    cors["access-control-allow-headers"] = "authorization, apikey, content-type";
  }
  if (req.method === "OPTIONS") {
    return new Response(null, { status: allowedOrigin && origin === allowedOrigin ? 204 : 403, headers: cors });
  }
  if (req.method !== "POST") return json(405, { error: "Method not allowed." }, cors);
  if (!allowedOrigin || origin !== allowedOrigin) return json(403, { error: "Origin not allowed." }, cors);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = req.headers.get("authorization") ?? "";
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!url || !anonKey || !serviceKey || !token) return json(401, { error: "Administrator authentication required." }, cors);

  const authClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await authClient.auth.getUser(token);
  if (error || data.user?.app_metadata?.role !== "admin") {
    return json(403, { error: "Administrator access is required." }, cors);
  }

  const serviceClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: metrics, error: metricsError } = await serviceClient.rpc("get_inquiry_abuse_metrics");
  if (metricsError || !Array.isArray(metrics) || !metrics[0]) {
    console.error("Abuse metrics query failed:", metricsError?.code ?? "invalid response");
    return json(503, { error: "Abuse monitoring is not available yet." }, cors);
  }
  const row = metrics[0] as Record<string, unknown>;
  return json(200, {
    trackedAddresses: Number(row.tracked_addresses) || 0,
    blockedAttempts: Number(row.blocked_attempts) || 0,
    activeWindows: Number(row.active_windows) || 0,
    lastActivity: typeof row.last_activity === "string" ? row.last_activity : null,
  }, cors);
});
