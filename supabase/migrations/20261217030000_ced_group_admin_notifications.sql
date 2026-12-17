-- Secure CED Group administrator notifications.
-- Apply only to the dedicated CED Group Supabase project after the existing
-- admin/RLS foundation migrations.
create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('new_inquiry','blocked_submission','suspicious_activity')),
  severity text not null default 'info' check (severity in ('info','warning','critical')),
  title text not null check (char_length(title) between 1 and 180),
  message text not null check (char_length(message) between 1 and 1000),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists admin_notifications_inbox_idx
  on public.admin_notifications (created_at desc);
create index if not exists admin_notifications_unread_idx
  on public.admin_notifications (created_at desc)
  where read_at is null;

alter table public.admin_notifications enable row level security;
revoke all on public.admin_notifications from public, anon, authenticated;
grant select on public.admin_notifications to authenticated;
grant update (read_at) on public.admin_notifications to authenticated;
grant insert on public.admin_notifications to service_role;

drop policy if exists "CED admins read notifications" on public.admin_notifications;
create policy "CED admins read notifications"
  on public.admin_notifications for select to authenticated
  using ((select public.ced_is_admin()));

drop policy if exists "CED admins mark notifications read" on public.admin_notifications;
create policy "CED admins mark notifications read"
  on public.admin_notifications for update to authenticated
  using ((select public.ced_is_admin()))
  with check ((select public.ced_is_admin()));

comment on table public.admin_notifications is
  'Private administrator inbox. Events are inserted by trusted Edge Functions; browser admins can only read and mark them as read.';
