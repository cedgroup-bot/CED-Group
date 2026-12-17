import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const statusLabels = { new: "New", in_review: "In review", contacted: "Contacted", closed: "Closed" };
const statusClass = { new: "new", in_review: "review", contacted: "contacted", closed: "closed" };
const root = document.getElementById("inquiry-workspace");
if (root) boot();

async function boot() {
  const statusFilter = document.getElementById("inquiry-filter");
  const searchInput = document.getElementById("inquiry-search");
  const refreshButton = document.getElementById("inquiry-refresh");
  const rows = document.getElementById("inquiry-rows");
  const feedback = document.getElementById("inquiry-feedback");
  const detail = document.getElementById("inquiry-detail");
  const listCount = document.getElementById("inquiry-count");
  let client;
  let records = [];
  let selected = null;

  const say = (message, error = false) => {
    feedback.textContent = message;
    feedback.dataset.state = error ? "error" : "success";
  };
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
  const dateLabel = value => new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short"
  }).format(new Date(value));

  try {
    const config = await import("./config.js");
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.SUPABASE_URL || "") ||
        typeof config.SUPABASE_ANON_KEY !== "string" || config.SUPABASE_ANON_KEY.length < 20) {
      throw new Error("Dedicated CED Group project configuration is missing.");
    }
    client = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
  } catch (_error) {
    say("Inbox unavailable. Configure admin/config.js for the dedicated CED Group project.", true);
    rows.innerHTML = '<tr><td colspan="5" class="empty">No database connection configured.</td></tr>';
    return;
  }

  async function requireAdmin() {
    const { data: { session }, error } = await client.auth.getSession();
    if (error || !session) throw new Error("Your administrator session has expired. Sign in again.");
    const { data, error: userError } = await client.auth.getUser(session.access_token);
    if (userError || data.user?.app_metadata?.role !== "admin") {
      throw new Error("Administrator authorization could not be verified.");
    }
  }

  function filteredRecords() {
    const status = statusFilter.value;
    const query = searchInput.value.trim().toLowerCase();
    return records.filter(item => (status === "all" || item.status === status) &&
      (!query || [item.name, item.email, item.service, item.goal].some(v => String(v || "").toLowerCase().includes(query))));
  }

  function renderRows() {
    const filtered = filteredRecords();
    listCount.textContent = `${filtered.length} shown · ${records.length} total`;
    if (!filtered.length) {
      rows.innerHTML = '<tr><td colspan="5" class="empty">No enquiries match this view.</td></tr>';
      return;
    }
    rows.innerHTML = filtered.map(item => `
      <tr class="inquiry-row ${selected === item.id ? "selected" : ""}" data-id="${escapeHtml(item.id)}" tabindex="0">
        <td><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.email)}</small></td>
        <td>${escapeHtml(item.service)}</td>
        <td><span class="inquiry-status ${statusClass[item.status] || ""}">${statusLabels[item.status] || "Unknown"}</span></td>
        <td>${escapeHtml(dateLabel(item.created_at))}</td>
        <td><button type="button" class="row-open" data-open="${escapeHtml(item.id)}">View</button></td>
      </tr>`).join("");
    rows.querySelectorAll("[data-open]").forEach(button => button.addEventListener("click", () => openRecord(button.dataset.open)));
    rows.querySelectorAll(".inquiry-row").forEach(row => {
      row.addEventListener("click", event => { if (!event.target.closest("button")) openRecord(row.dataset.id); });
      row.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openRecord(row.dataset.id); } });
    });
  }

  function openRecord(id) {
    const item = records.find(record => record.id === id);
    if (!item) return;
    selected = id;
    detail.hidden = false;
    document.getElementById("detail-name").textContent = item.name;
    document.getElementById("detail-email").textContent = item.email;
    document.getElementById("detail-email").href = `mailto:${encodeURIComponent(item.email)}`;
    document.getElementById("detail-service").textContent = item.service;
    document.getElementById("detail-date").textContent = dateLabel(item.created_at);
    document.getElementById("detail-goal").textContent = item.goal;
    document.getElementById("detail-status").value = item.status;
    document.getElementById("detail-notes").value = item.admin_notes || "";
    renderRows();
  }

  async function load() {
    refreshButton.disabled = true;
    say("Loading enquiries…", false);
    try {
      await requireAdmin();
      const { data, error } = await client.from("inquiries")
        .select("id,name,email,service,goal,status,admin_notes,created_at,updated_at")
        .order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      records = data || [];
      renderRows();
      document.getElementById("new-enquiry-stat").textContent = records.filter(x => x.status === "new").length;
      document.getElementById("total-enquiry-stat").textContent = records.length;
      say("Inbox updated just now.", false);
      if (selected) {
        const current = records.find(x => x.id === selected);
        if (current) openRecord(selected);
        else { selected = null; detail.hidden = true; }
      }
    } catch (error) {
      records = [];
      renderRows();
      say(error.message || "Unable to load enquiries. Check the database connection and RLS policies.", true);
    } finally {
      refreshButton.disabled = false;
    }
  }

  document.getElementById("detail-save").addEventListener("click", async () => {
    if (!selected) return;
    const save = document.getElementById("detail-save");
    save.disabled = true;
    say("Saving changes…", false);
    try {
      await requireAdmin();
      const status = document.getElementById("detail-status").value;
      const admin_notes = document.getElementById("detail-notes").value.trim().slice(0, 5000);
      const { data, error } = await client.from("inquiries").update({ status, admin_notes }).eq("id", selected).select("id").maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("No enquiry was updated. Refresh the inbox and verify administrator permissions.");
      const item = records.find(x => x.id === selected);
      if (item) { item.status = status; item.admin_notes = admin_notes; }
      renderRows();
      say("Enquiry updated.", false);
    } catch (error) {
      say(error.message || "Update failed. Verify administrator access and RLS.", true);
    } finally {
      save.disabled = false;
    }
  });

  document.getElementById("detail-close").addEventListener("click", () => {
    selected = null;
    detail.hidden = true;
    renderRows();
  });
  statusFilter.addEventListener("change", renderRows);
  searchInput.addEventListener("input", renderRows);
  refreshButton.addEventListener("click", load);
  await load();
  client.auth.onAuthStateChange((_event, session) => {
    if (!session) {
      records = [];
      selected = null;
      detail.hidden = true;
      rows.innerHTML = '<tr><td colspan="5" class="empty">Sign in to view enquiries.</td></tr>';
      say("Signed out. Inbox access is locked.", true);
    }
  });
}
