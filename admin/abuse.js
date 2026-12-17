import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const button = document.getElementById("abuse-refresh");
if (button) {
  const tracked = document.getElementById("abuse-tracked");
  const blocked = document.getElementById("abuse-blocked");
  const active = document.getElementById("abuse-active");
  const last = document.getElementById("abuse-last");
  const feedback = document.getElementById("abuse-feedback");
  const say = (message, error = false) => {
    feedback.textContent = message;
    feedback.style.color = error ? "#a24f3d" : "#778087";
  };

  async function loadMetrics() {
    button.disabled = true;
    say("Verifying administrator access…");
    try {
      const config = await import("./config.js");
      if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.SUPABASE_URL || "") ||
          typeof config.SUPABASE_ANON_KEY !== "string") {
        throw new Error("Dedicated CED Group database is not configured.");
      }
      const db = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
      const { data: { session }, error: sessionError } = await db.auth.getSession();
      if (sessionError || !session?.access_token) throw new Error("Sign in as an administrator first.");
      const { data: auth, error: authError } = await db.auth.getUser(session.access_token);
      if (authError || auth.user?.app_metadata?.role !== "admin") {
        throw new Error("Administrator authorization could not be verified.");
      }
      const { data, error } = await db.functions.invoke("admin-abuse-metrics", { body: {} });
      if (error) throw new Error("Abuse metrics are unavailable. Verify the Edge Function deployment and database migration.");
      tracked.textContent = Number(data.trackedAddresses || 0).toLocaleString("en-PH");
      blocked.textContent = Number(data.blockedAttempts || 0).toLocaleString("en-PH");
      active.textContent = Number(data.activeWindows || 0).toLocaleString("en-PH");
      last.textContent = data.lastActivity
        ? new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }).format(new Date(data.lastActivity))
        : "No activity";
      say("Aggregate abuse metrics loaded. No visitor identifiers are exposed.");
    } catch (error) {
      say(error.message || "Unable to load abuse metrics.", true);
    } finally {
      button.disabled = false;
    }
  }
  button.addEventListener("click", loadMetrics);
  loadMetrics();
}
