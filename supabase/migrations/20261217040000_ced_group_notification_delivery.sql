-- Realtime delivery, event idempotency, and optional email delivery ledger.
-- Apply only to the dedicated CED Group Supabase project after migration 0300.

alter table public.admin_notifications
  add column if not exists dedupe_key text;

create unique index if not exists admin_notifications_dedupe_key_uidx
  on public.admin_notifications (dedupe_key)
  where dedupe_key is not null;

-- A durable ledger for a future configured email provider worker.
-- No email is sent until a provider and recipient are explicitly configured.
create table if not exists public.admin_notification_email_deliveries (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.admin_notifications(id) on delete cascade,
  recipient_ref text not null,
  provider text not null check (provider in ('resend')),
  status text not null default 'queued'
    check (status in ('queued','sending','sent','failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  provider_message_id text,
  last_error_code text,
  queued_at timestamptz not null default now(),
  sent_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (notification_id, recipient_ref, provider)
);

create index if not exists admin_notification_email_queue_idx
  on public.admin_notification_email_deliveries (queued_at)
  where status in ('queued','failed');

alter table public.admin_notification_email_deliveries enable row level security;
revoke all on public.admin_notification_email_deliveries from public, anon, authenticated;
grant select, insert, update on public.admin_notification_email_deliveries to service_role;

-- Enable row-level filtered Postgres Changes delivery for authenticated admins.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'admin_notifications'
     ) then
    alter publication supabase_realtime add table public.admin_notifications;
  end if;
end $$;

comment on column public.admin_notifications.dedupe_key is
  'Optional deterministic event key used by trusted server functions to prevent duplicate notifications.';
comment on table public.admin_notification_email_deliveries is
  'Private delivery ledger for optional provider-backed administrator email alerts; service role only.';
