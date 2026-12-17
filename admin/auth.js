import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const gate = document.getElementById("auth-gate");
const form = document.getElementById("admin-login-form");
const message = document.getElementById("auth-message");
const app = document.querySelector(".shell");
const logout = document.getElementById("admin-logout");

function showMessage(text, isError = true) {
  message.textContent = text;
  message.dataset.state = isError ? "error" : "success";
}
function lockDashboard() {
  app.hidden = true;
  gate.hidden = false;
}
function unlockDashboard(user) {
  gate.hidden = true;
  app.hidden = false;
  const identity = document.getElementById("admin-identity");
  if (identity) identity.textContent = user.email || "Administrator";
}
function validConfig(config) {
  return /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config?.SUPABASE_URL || "") &&
    typeof config?.SUPABASE_ANON_KEY === "string" &&
    config.SUPABASE_ANON_KEY.length > 20;
}

lockDashboard();
let config;
try {
  config = await import("./config.js");
} catch (_error) {
  // A missing local config is expected until a dedicated project is created.
}
if (!validConfig(config)) {
  form.querySelectorAll("input,button").forEach(el => el.disabled = true);
  showMessage("Admin authentication is not configured. The dashboard remains locked. Create a dedicated CED Group Supabase project and configure admin/config.js.");
} else {
  const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });

  async function verifyAdministrator(session) {
    lockDashboard();
    if (!session?.access_token) return false;
    const { data, error } = await supabase.auth.getUser(session.access_token);
    if (error || !data?.user) return false;
    // Authorization comes only from trusted app_metadata set by a project
    // owner/server process. Never trust user_metadata or browser form values.
    if (data.user.app_metadata?.role !== "admin") {
      await supabase.auth.signOut();
      showMessage("This account is not authorized for CED Group administration.");
      return false;
    }
    unlockDashboard(data.user);
    return true;
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    showMessage("Signing in…", false);
    const values = new FormData(form);
    const email = values.get("email").toString().trim();
    const password = values.get("password").toString();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      showMessage("Sign-in failed. Check your credentials and try again.");
      button.disabled = false;
      return;
    }
    const ok = await verifyAdministrator(data.session);
    if (!ok) {
      lockDashboard();
      button.disabled = false;
      return;
    }
    showMessage("Authenticated.", false);
  });

  logout?.addEventListener("click", async () => {
    lockDashboard();
    await supabase.auth.signOut();
    form.reset();
    showMessage("You have been signed out.", false);
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    if (!session) {
      lockDashboard();
      return;
    }
    // Defer Auth API calls until after the auth-state callback releases its lock.
    setTimeout(() => { void verifyAdministrator(session); }, 0);
  });

  const { data: { session } } = await supabase.auth.getSession();
  if (session) await verifyAdministrator(session);
}
