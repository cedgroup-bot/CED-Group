import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const root=document.getElementById("view-activity");
if(root) {
  const rows=document.getElementById("audit-rows");
  const feedback=document.getElementById("audit-feedback");
  const count=document.getElementById("audit-count");
  const button=document.getElementById("audit-refresh");
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const say=(m,err=false)=>{feedback.textContent=m;feedback.style.color=err?"#a24f3d":"#778087";};
  async function load(){
    button.disabled=true;
    try{
      const config=await import("./config.js");
      if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.SUPABASE_URL||""))throw new Error("Dedicated CED Group database is not configured.");
      const db=createClient(config.SUPABASE_URL,config.SUPABASE_ANON_KEY);
      const {data:{session}}=await db.auth.getSession();
      if(!session)throw new Error("Sign in as an administrator to view audit history.");
      const {data:user,error:userError}=await db.auth.getUser(session.access_token);
      if(userError||user.user?.app_metadata?.role!=="admin")throw new Error("Administrator authorization could not be verified.");
      const {data,error}=await db.from("admin_audit_logs").select("id,actor_id,action,table_name,record_id,created_at").order("created_at",{ascending:false}).limit(100);
      if(error)throw error;
      rows.innerHTML=data.length?data.map(item=>`<tr><td>${esc(new Intl.DateTimeFormat("en-PH",{timeZone:"Asia/Manila",dateStyle:"medium",timeStyle:"short"}).format(new Date(item.created_at)))}</td><td><code>${esc(item.actor_id||"System")}</code></td><td>${esc(item.action)}</td><td>${esc(item.table_name)}</td><td><code>${esc(item.record_id)}</code></td></tr>`).join(""):'<tr><td colspan="5" class="empty">No administrative changes recorded yet.</td></tr>';
      count.textContent=`${data.length} recent events`;
      say("Audit history loaded. Entries are read-only.");
    }catch(e){rows.innerHTML='<tr><td colspan="5" class="empty">Audit history unavailable. Verify the dedicated project migration and RLS.</td></tr>';count.textContent="Unavailable";say(e.message||"Unable to load audit history.",true);}
    finally{button.disabled=false;}
  }
  button.addEventListener("click",load);
  load();
}
