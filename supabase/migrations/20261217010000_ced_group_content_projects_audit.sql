-- CED Group CMS, project register and admin audit trail.
-- Apply only to the dedicated CED Group Supabase project.
-- Public reads are limited to published records. All writes are admin-only.

create or replace function public.ced_is_admin()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin', false);
$$;

revoke all on function public.ced_is_admin() from public;
grant execute on function public.ced_is_admin() to anon, authenticated;

create table if not exists public.site_content (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  title text not null check (char_length(trim(title)) between 1 and 180),
  content jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  seo_title text check (seo_title is null or char_length(seo_title) <= 180),
  seo_description text check (seo_description is null or char_length(seo_description) <= 320),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists site_content_public_idx
  on public.site_content (status, published_at desc);

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null check (char_length(trim(name)) between 2 and 180),
  summary text not null default '' check (char_length(summary) <= 1000),
  description jsonb not null default '{}'::jsonb,
  category text not null default 'General' check (char_length(category) <= 80),
  cover_image_url text,
  status text not null default 'draft' check (status in ('draft','active','completed','archived')),
  featured boolean not null default false,
  sort_order integer not null default 0,
  started_on date,
  completed_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists projects_public_idx
  on public.projects (status, featured desc, sort_order, updated_at desc);

create table if not exists public.admin_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('INSERT','UPDATE','DELETE')),
  table_name text not null,
  record_id text,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists admin_audit_logs_created_idx
  on public.admin_audit_logs (created_at desc);
create index if not exists admin_audit_logs_actor_idx
  on public.admin_audit_logs (actor_id, created_at desc);

alter table public.site_content enable row level security;
alter table public.projects enable row level security;
alter table public.admin_audit_logs enable row level security;

-- Remove broad table privileges before assigning the minimum grants.
revoke all on public.site_content, public.projects, public.admin_audit_logs from anon, authenticated;
grant select on public.site_content, public.projects to anon, authenticated;
grant insert, update, delete on public.site_content, public.projects to authenticated;
grant select on public.admin_audit_logs to authenticated;

drop policy if exists "Public can read published site content" on public.site_content;
create policy "Public can read published site content"
  on public.site_content for select to anon, authenticated
  using (status = 'published');

drop policy if exists "CED admins manage site content" on public.site_content;
create policy "CED admins manage site content"
  on public.site_content for all to authenticated
  using ((select public.ced_is_admin()))
  with check ((select public.ced_is_admin()));

drop policy if exists "Public can read published projects" on public.projects;
create policy "Public can read published projects"
  on public.projects for select to anon, authenticated
  using (status in ('active','completed'));

drop policy if exists "CED admins manage projects" on public.projects;
create policy "CED admins manage projects"
  on public.projects for all to authenticated
  using ((select public.ced_is_admin()))
  with check ((select public.ced_is_admin()));

drop policy if exists "CED admins can read audit logs" on public.admin_audit_logs;
create policy "CED admins can read audit logs"
  on public.admin_audit_logs for select to authenticated
  using ((select public.ced_is_admin()));

-- Audit rows are written only by this trigger function, never by browser clients.
create or replace function public.ced_write_admin_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_id text;
begin
  if tg_op = 'INSERT' then
    v_after := to_jsonb(new);
    v_id := v_after ->> 'id';
  elsif tg_op = 'UPDATE' then
    v_before := to_jsonb(old);
    v_after := to_jsonb(new);
    v_id := v_after ->> 'id';
  else
    v_before := to_jsonb(old);
    v_id := v_before ->> 'id';
  end if;

  insert into public.admin_audit_logs(actor_id, action, table_name, record_id, before_data, after_data)
  values (auth.uid(), tg_op, tg_table_name, v_id, v_before, v_after);

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

revoke all on function public.ced_write_admin_audit() from public, anon, authenticated;

drop trigger if exists audit_site_content_changes on public.site_content;
create trigger audit_site_content_changes
after insert or update or delete on public.site_content
for each row execute function public.ced_write_admin_audit();

drop trigger if exists audit_project_changes on public.projects;
create trigger audit_project_changes
after insert or update or delete on public.projects
for each row execute function public.ced_write_admin_audit();

create or replace function public.ced_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  if tg_table_name = 'site_content' and new.status = 'published' and old.status is distinct from 'published' then
    new.published_at = now();
  end if;
  return new;
end;
$$;

revoke all on function public.ced_set_updated_at() from public, anon, authenticated;

drop trigger if exists set_site_content_updated_at on public.site_content;
create trigger set_site_content_updated_at
before update on public.site_content
for each row execute function public.ced_set_updated_at();

drop trigger if exists set_projects_updated_at on public.projects;
create trigger set_projects_updated_at
before update on public.projects
for each row execute function public.ced_set_updated_at();

-- Audit history is append-only from the application's perspective:
-- no INSERT, UPDATE or DELETE grants/policies are given to browser roles.
