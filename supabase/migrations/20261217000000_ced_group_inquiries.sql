-- CED Group inquiry storage foundation.
-- Apply only to a dedicated CED Group Supabase project.
-- Public visitors may submit an inquiry, but cannot read or modify submissions.
-- Admin authorization is based on trusted app_metadata, never user_metadata.

create table if not exists public.inquiries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  email text not null check (char_length(email) between 5 and 254),
  service text not null check (char_length(trim(service)) between 2 and 120),
  goal text not null check (char_length(trim(goal)) between 10 and 5000),
  status text not null default 'new'
    check (status in ('new', 'in_review', 'contacted', 'closed')),
  admin_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists inquiries_created_at_idx
  on public.inquiries (created_at desc);
create index if not exists inquiries_status_created_at_idx
  on public.inquiries (status, created_at desc);

alter table public.inquiries enable row level security;

-- Public and signed-in visitors can create a new inquiry only.
-- Column-level grants prevent callers from setting status or admin notes.
grant usage on schema public to anon, authenticated;
-- Remove any broad default table grants before applying least-privilege grants.
revoke all on public.inquiries from anon, authenticated;
grant insert (name, email, service, goal)
  on public.inquiries to anon, authenticated;

drop policy if exists "Visitors can submit inquiries" on public.inquiries;
create policy "Visitors can submit inquiries"
  on public.inquiries
  for insert
  to anon, authenticated
  with check (status = 'new' and admin_notes is null);

-- Only an administrator explicitly assigned in trusted app_metadata can view
-- inquiries. Do not assign roles using user-editable user_metadata.
grant select on public.inquiries to authenticated;
drop policy if exists "CED admins can read inquiries" on public.inquiries;
create policy "CED admins can read inquiries"
  on public.inquiries
  for select
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Admins may update workflow status and internal notes, but cannot rewrite
-- the original visitor identity, email, service, or inquiry text.
grant update (status, admin_notes, updated_at)
  on public.inquiries to authenticated;
drop policy if exists "CED admins can update inquiry workflow" on public.inquiries;
create policy "CED admins can update inquiry workflow"
  on public.inquiries
  for update
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

-- Keep the updated_at value current on admin workflow changes.
create or replace function public.set_inquiry_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_inquiry_updated_at on public.inquiries;
create trigger set_inquiry_updated_at
before update on public.inquiries
for each row execute function public.set_inquiry_updated_at();

-- Intentionally no public SELECT, UPDATE, or DELETE policy.
