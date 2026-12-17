import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const nav = document.querySelector(".nav[aria-label='Admin navigation']");
const content = document.querySelector(".content");
if (nav && content && !document.getElementById("admin-notifications-nav")) {
  const button = document.createElement("button");
  button.id = "admin-notifications-nav";
  button.type = "button";
  button.innerHTML = '<span class="ico">♢</span>Notifications <span id="admin-notification-badge" class="pill gold" style="margin-left:auto" hidden>0</span>';
  nav.append(button);

  const view = document.createElement("section");
  view.className = "section-view";
  view.id = "view-notifications";
  view.innerHTML = `
    <div class="page-head">
      <div><div class="eyebrow">SECURITY & OPERATIONS</div><h1>Notifications</h1>
      <div class="sub">Private administrator alerts for inquiries and security events.</div></div>
      <button class="action" id="notifications-refresh" type="button">↻ Refresh</button>
    </div>
    <article class="card">
      <div class="card-head"><h2>Administrator inbox</h2><span id="notifications-count">Waiting for connection</span></div>
      <div id="notifications-feedback" class="sub" role="status" aria-live="polite">Notifications require the dedicated CED Group backend.</div>
      <div id="notifications-list" class="activity" style="margin-top:12px"></div>
    </article>`;
  content.append(view);

  const badge = button.querySelector("#admin-notification-badge");
  const list = view.querySelector("#notifications-list");
  const count = view.querySelector("#notifications-count");
  const feedback = view.querySelector("#notifications-feedback");
  const refresh = view.querySelector("#notifications-refresh");
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
  }[c]));
  const date = value => new Intl.DateTimeFormat("en-PH", {
    timeZone:"Asia/Manila", dateStyle:"medium", timeStyle:"short"
  }).format(new Date(value));
  let db;
  let realtimeChannel;
  let refreshPending = false;

  function activate() {
    document.querySelectorAll(".section-view").forEach(el => el.classList.toggle("active", el === view));
    document.querySelectorAll("[data-view]").forEach(el => el.classList.remove("active"));
    button.classList.add("active");
    const crumb = document.getElementById("crumb");
    if (crumb) crumb.textContent = "Notifications";
    document.getElementById("sidebar")?.classList.remove("open");
    void load();
  }

  async function connect() {
    if (db) return db;
    const config = await import("./config.js");
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.SUPABASE_URL || "") ||
        typeof config.SUPABASE_ANON_KEY !== "string" || config.SUPABASE_ANON_KEY.length < 20) {
      throw new Error("Dedicated CED Group Supabase configuration is missing.");
    }
    db = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
    const { data:{session}, error } = await db.auth.getSession();
    if (error || !session?.access_token) throw new Error("Sign in as an administrator to view notifications.");
    const { data, error: userError } = await db.auth.getUser(session.access_token);
    if (userError || data.user?.app_metadata?.role !== "admin") {
      throw new Error("Verified administrator access is required.");
    }
    return db;
  }

  async function load() {
    refresh.disabled = true;
    feedback.textContent = "Verifying administrator access…";
    try {
      const client = await connect();
      const { data, error } = await client.from("admin_notifications")
        .select("id,kind,severity,title,message,details,created_at,read_at")
        .order("created_at", { ascending:false }).limit(100);
      if (error) throw new Error("Notification inbox unavailable. Apply the notification migration and verify RLS.");
      const unread = data.filter(item => !item.read_at).length;
      badge.hidden = unread === 0;
      badge.textContent = unread > 99 ? "99+" : String(unread);
      count.textContent = `${unread} unread · ${data.length} recent`;
      list.innerHTML = data.length ? data.map(item => `
        <div class="activity-row" data-id="${esc(item.id)}" style="${item.read_at ? "opacity:.68" : ""}">
          <span class="activity-icon">${item.kind === "new_inquiry" ? "✉" : item.kind === "blocked_submission" ? "⊘" : "!"}</span>
          <div style="min-width:0"><b>${esc(item.title)} <span class="pill ${item.severity === "critical" ? "gold" : ""}">${esc(item.severity)}</span></b>
          <small>${esc(item.message)}</small><small>${esc(date(item.created_at))} · ${esc(item.kind.replaceAll("_"," "))}</small>
          ${item.read_at ? "" : '<button class="action notification-read" type="button" style="margin-top:8px">Mark as read</button>'}</div>
        </div>`).join("") : '<div class="empty">No notifications yet. New inquiry and security events will appear here.</div>';
      feedback.textContent = "Live updates enabled. Event details contain no raw visitor IP addresses or email addresses.";
      if (!realtimeChannel) {
        realtimeChannel = client.channel("ced-admin-notifications")
          .on("postgres_changes", {
            event: "INSERT", schema: "public", table: "admin_notifications",
          }, () => {
            if (refreshPending) return;
            refreshPending = true;
            window.setTimeout(() => {
              refreshPending = false;
              if (view.classList.contains("active")) void load();
            }, 250);
          })
          .subscribe(status => {
            if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
              feedback.textContent = "Live connection unavailable. Manual refresh remains available.";
              realtimeChannel = null;
            }
          });
      }
    } catch (error) {
      badge.hidden = true;
      count.textContent = "Unavailable";
      list.innerHTML = '<div class="empty">Notifications are unavailable until the dedicated backend and migration are configured.</div>';
      feedback.textContent = error.message || "Unable to load administrator notifications.";
    } finally {
      refresh.disabled = false;
    }
  }

  button.addEventListener("click", activate);
  refresh.addEventListener("click", load);
  list.addEventListener("click", async event => {
    const action = event.target.closest(".notification-read");
    if (!action) return;
    const row = action.closest("[data-id]");
    action.disabled = true;
    try {
      const client = await connect();
      const { error } = await client.from("admin_notifications")
        .update({ read_at:new Date().toISOString() }).eq("id", row.dataset.id);
      if (error) throw error;
      await load();
    } catch (_error) {
      action.disabled = false;
      feedback.textContent = "Could not update this notification. Check administrator permissions.";
    }
  });

  // Realtime delivers new rows immediately; this low-frequency refresh is a
  // recovery path for missed events or temporary WebSocket disconnects.
  window.setInterval(() => {
    if (view.classList.contains("active") && document.visibilityState === "visible") void load();
  }, 60000);
}
