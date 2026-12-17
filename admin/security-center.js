import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const nav = document.querySelector(".nav[aria-label='Admin navigation']");
const contentRoot = document.querySelector(".content");
if (nav && contentRoot && !document.getElementById("security-center-nav")) {
  const navButton = document.createElement("button");
  navButton.id = "security-center-nav";
  navButton.type = "button";
  navButton.innerHTML = '<span class="ico">⌁</span>Security Center';
  nav.append(navButton);

  const view = document.createElement("section");
  view.className = "section-view";
  view.id = "view-security-center";
  view.innerHTML = [
    '<div class="page-head"><div><div class="eyebrow">SECURITY OPERATIONS</div><h1>Security Center</h1><div class="sub">Investigate recorded security events and acknowledge reviewed incidents.</div></div><button class="action" id="security-refresh" type="button">↻ Refresh</button></div>',
    '<div class="grid" style="margin-bottom:16px"><article class="card"><div class="stat-top">Total events</div><div class="stat-value" id="security-total">—</div><div class="stat-note">Latest 100 records</div></article><article class="card"><div class="stat-top">Critical</div><div class="stat-value" id="security-critical">—</div><div class="stat-note">High-priority events</div></article><article class="card"><div class="stat-top">Warnings</div><div class="stat-value" id="security-warning">—</div><div class="stat-note">Events requiring review</div></article><article class="card"><div class="stat-top">Unreviewed</div><div class="stat-value" id="security-unread">—</div><div class="stat-note">Not yet acknowledged</div></article></div>',
    '<article class="card"><div class="toolbar"><select class="search" id="security-kind" aria-label="Filter by event type"><option value="all">All event types</option><option value="suspicious_activity">Suspicious activity</option><option value="blocked_submission">Blocked submission</option><option value="new_inquiry">New inquiry</option></select><select class="search" id="security-severity" aria-label="Filter by severity"><option value="all">All severities</option><option value="critical">Critical</option><option value="warning">Warning</option><option value="info">Info</option></select><select class="search" id="security-state" aria-label="Filter by review state"><option value="all">All states</option><option value="unread">Unreviewed</option><option value="read">Acknowledged</option></select></div><div id="security-feedback" class="sub" role="status" aria-live="polite">Connect the dedicated CED Group backend to load incidents.</div><div class="table-wrap"><table class="data-table"><thead><tr><th>TIME (PHT)</th><th>EVENT</th><th>SEVERITY</th><th>REVIEW</th><th>ACTION</th></tr></thead><tbody id="security-rows"><tr><td colspan="5" class="empty">No security data loaded.</td></tr></tbody></table></div></article>'
  ].join("");
  contentRoot.append(view);

  const byId = id => document.getElementById(id);
  const rows = byId("security-rows");
  const feedback = byId("security-feedback");
  const refresh = byId("security-refresh");
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const date = value => new Intl.DateTimeFormat("en-PH", {timeZone:"Asia/Manila",dateStyle:"medium",timeStyle:"short"}).format(new Date(value));
  let db;
  let events = [];

  async function connect() {
    if (db) return db;
    const config = await import("./config.js");
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.SUPABASE_URL || "") ||
        typeof config.SUPABASE_ANON_KEY !== "string" || config.SUPABASE_ANON_KEY.length < 20) {
      throw new Error("Dedicated CED Group Supabase configuration is missing.");
    }
    db = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
    const {data:{session},error} = await db.auth.getSession();
    if (error || !session?.access_token) throw new Error("Sign in as an administrator to investigate incidents.");
    const {data,error:userError} = await db.auth.getUser(session.access_token);
    if (userError || data.user?.app_metadata?.role !== "admin") throw new Error("Verified administrator access is required.");
    return db;
  }

  function render() {
    const kind = byId("security-kind").value;
    const severity = byId("security-severity").value;
    const state = byId("security-state").value;
    const filtered = events.filter(item =>
      (kind === "all" || item.kind === kind) &&
      (severity === "all" || item.severity === severity) &&
      (state === "all" || (state === "unread" ? !item.read_at : !!item.read_at))
    );
    rows.innerHTML = filtered.length ? filtered.map(item => {
      const action = item.read_at ? '<span class="pill">Acknowledged</span>' : '<button class="action security-ack" type="button">Acknowledge</button>';
      return '<tr data-id="' + esc(item.id) + '"><td>' + esc(date(item.created_at)) + '</td><td><b>' + esc(item.title) + '</b><small>' + esc(item.kind.replaceAll("_"," ")) + '</small></td><td><span class="pill ' + (item.severity === "critical" ? "gold" : "") + '">' + esc(item.severity) + '</span></td><td>' + (item.read_at ? "Reviewed" : "Needs review") + '</td><td>' + action + '</td></tr>';
    }).join("") : '<tr><td colspan="5" class="empty">No incidents match these filters.</td></tr>';
  }

  async function load() {
    refresh.disabled = true;
    feedback.textContent = "Verifying administrator access…";
    try {
      const client = await connect();
      const {data,error} = await client.from("admin_notifications")
        .select("id,kind,severity,title,message,created_at,read_at")
        .in("kind", ["suspicious_activity","blocked_submission"])
        .order("created_at", {ascending:false}).limit(100);
      if (error) throw new Error("Security events unavailable. Apply the admin notification migration and verify RLS.");
      events = data || [];
      byId("security-total").textContent = events.length.toLocaleString("en-PH");
      byId("security-critical").textContent = events.filter(x => x.severity === "critical").length.toLocaleString("en-PH");
      byId("security-warning").textContent = events.filter(x => x.severity === "warning").length.toLocaleString("en-PH");
      byId("security-unread").textContent = events.filter(x => !x.read_at).length.toLocaleString("en-PH");
      render();
      feedback.textContent = "Security event records loaded. Only event summaries are shown; visitor identifiers and raw request data are excluded.";
    } catch (error) {
      events = [];
      render();
      feedback.textContent = error.message || "Unable to load security events.";
    } finally {
      refresh.disabled = false;
    }
  }

  function activate() {
    document.querySelectorAll(".section-view").forEach(el => el.classList.toggle("active", el === view));
    document.querySelectorAll("[data-view]").forEach(el => el.classList.remove("active"));
    document.querySelectorAll("#admin-notifications-nav").forEach(el => el.classList.remove("active"));
    navButton.classList.add("active");
    byId("crumb").textContent = "Security Center";
    byId("sidebar")?.classList.remove("open");
    void load();
  }

  navButton.addEventListener("click", activate);
  refresh.addEventListener("click", load);
  ["security-kind","security-severity","security-state"].forEach(id => byId(id).addEventListener("change", render));
  rows.addEventListener("click", async event => {
    const button = event.target.closest(".security-ack");
    if (!button) return;
    const row = button.closest("tr");
    button.disabled = true;
    try {
      const client = await connect();
      const {error} = await client.from("admin_notifications").update({read_at:new Date().toISOString()}).eq("id",row.dataset.id);
      if (error) throw error;
      await load();
    } catch (_error) {
      button.disabled = false;
      feedback.textContent = "Could not acknowledge this event. Check administrator permissions.";
    }
  });
}
