import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const config = await import("./config.js").catch(() => null);
const valid = config && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(config.SUPABASE_URL || "") &&
  typeof config.SUPABASE_ANON_KEY === "string" && config.SUPABASE_ANON_KEY.length > 20;
if (valid) {
  const db = createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
  const escape = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const slugify = s => s.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
  async function admin() {
    const {data:{session}} = await db.auth.getSession();
    if (!session) throw new Error("Sign in as an administrator to manage records.");
    const {data,error} = await db.auth.getUser(session.access_token);
    if (error || data.user?.app_metadata?.role !== "admin") throw new Error("Administrator access could not be verified.");
  }
  async function mount(kind) {
    const isProject = kind === "projects";
    const root = document.getElementById(isProject ? "projects-workspace" : "content-workspace");
    if (!root) return;
    const table = isProject ? "projects" : "site_content";
    const statusValues = isProject ? ["draft","active","completed","archived"] : ["draft","published","archived"];
    const statusLabel = s => s.replace("_"," ").replace(/^./,c=>c.toUpperCase());
    const list = root.querySelector("[data-record-list]");
    const form = root.querySelector("form");
    const feedback = root.querySelector("[data-feedback]");
    let currentId = null;
    const say = (m,err=false) => { feedback.textContent=m; feedback.dataset.state=err?"error":"success"; };
    async function load() {
      try {
        await admin();
        const {data,error}=await db.from(table).select("*").order("updated_at",{ascending:false}).limit(200);
        if(error) throw error;
        list.innerHTML = data.length ? data.map(row=>`
          <button type="button" class="cms-record ${row.id===currentId?"selected":""}" data-id="${escape(row.id)}">
            <span><b>${escape(isProject?row.name:row.title)}</b><small>/${escape(row.slug)} · ${escape(statusLabel(row.status))}</small></span><span>›</span>
          </button>`).join("") : '<div class="empty">No records yet. Create your first item.</div>';
        list.querySelectorAll("[data-id]").forEach(btn=>btn.addEventListener("click",()=>edit(data.find(x=>x.id===btn.dataset.id))));
        say(`${data.length} record(s) loaded.`);
      } catch(e) { list.innerHTML='<div class="empty">Records unavailable. Check project setup and RLS.</div>'; say(e.message,true); }
    }
    function edit(row) {
      currentId=row?.id||null;
      form.elements.slug.dataset.edited="";
      form.elements.title.value=isProject?(row?.name||""):(row?.title||"");
      form.elements.slug.value=row?.slug||"";
      form.elements.status.value=row?.status||(isProject?"draft":"draft");
      form.elements.summary.value=isProject?(row?.summary||""):(row?.seo_description||"");
      form.elements.body.value=JSON.stringify(isProject?(row?.description||{}):(row?.content||{}),null,2);
      if(isProject) {
        form.elements.category.value=row?.category||"General";
        form.elements.featured.checked=!!row?.featured;
      } else {
        form.elements.seo_title.value=row?.seo_title||"";
      }
      form.querySelector("[data-save]").textContent=currentId?"Save changes":"Create record";
      form.querySelector("[data-delete]").hidden=!currentId;
      say(currentId?"Editing selected record.":"Creating a new record.");
      loadSelectionStyle();
    }
    function loadSelectionStyle(){list.querySelectorAll("[data-id]").forEach(b=>b.classList.toggle("selected",b.dataset.id===currentId));}
    form.elements.title.addEventListener("input",()=>{if(!currentId||!form.elements.slug.dataset.edited) form.elements.slug.value=slugify(form.elements.title.value);});
    form.elements.slug.addEventListener("input",()=>{form.elements.slug.dataset.edited="true";form.elements.slug.value=slugify(form.elements.slug.value);});
    form.querySelector("[data-new]").addEventListener("click",()=>{currentId=null;form.reset();form.elements.status.value="draft";form.elements.slug.dataset.edited="";form.querySelector("[data-save]").textContent="Create record";form.querySelector("[data-delete]").hidden=true;say("New record.");loadSelectionStyle();});
    form.addEventListener("submit",async e=>{
      e.preventDefault();
      const save=form.querySelector("[data-save]");save.disabled=true;
      try {
        await admin();
        let body;
        try { body=JSON.parse(form.elements.body.value||"{}"); } catch { throw new Error("Content/description must be valid JSON."); }
        if(!body||Array.isArray(body)||typeof body!=="object") throw new Error("Content/description must be a JSON object.");
        const title=form.elements.title.value.trim(),slug=slugify(form.elements.slug.value);
        if(!title||!slug) throw new Error("Title and URL slug are required.");
        const payload=isProject?{name:title,slug,status:form.elements.status.value,summary:form.elements.summary.value.trim(),description:body,category:form.elements.category.value.trim()||"General",featured:form.elements.featured.checked}:{title,slug,status:form.elements.status.value,seo_description:form.elements.summary.value.trim()||null,seo_title:form.elements.seo_title.value.trim()||null,content:body};
        const query=currentId?db.from(table).update(payload).eq("id",currentId):db.from(table).insert(payload);
        const {data,error}=await query.select("id").maybeSingle();
        if(error) throw error;
        if(!data) throw new Error("No record saved. Refresh and verify administrator permissions.");
        currentId=data.id;form.elements.slug.dataset.edited="";say("Saved successfully. Changes are recorded in the admin audit trail.");await load();
      } catch(e){say(e.message||"Save failed.",true);} finally{save.disabled=false;}
    });
    form.querySelector("[data-delete]").addEventListener("click",async()=>{
      if(!currentId||!confirm("Permanently delete this record? This action is recorded.")) return;
      const del=form.querySelector("[data-delete]");del.disabled=true;
      try {await admin();const {error}=await db.from(table).delete().eq("id",currentId);if(error)throw error;currentId=null;form.reset();form.querySelector("[data-delete]").hidden=true;say("Record deleted.");await load();}
      catch(e){say(e.message||"Delete failed.",true);}finally{del.disabled=false;}
    });
    await load();
  }
  await Promise.all([mount("content"),mount("projects")]);
} else {
  for (const id of ["content-workspace","projects-workspace"]) {
    const root=document.getElementById(id);
    if(root){const feedback=root.querySelector("[data-feedback]");if(feedback){feedback.textContent="Configure admin/config.js for the dedicated CED Group Supabase project.";feedback.dataset.state="error";}}
  }
}
