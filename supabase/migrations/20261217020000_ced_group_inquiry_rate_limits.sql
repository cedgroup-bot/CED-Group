-- CED Group inquiry rate limiting. Raw email addresses are never stored.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to service_role;

create table if not exists private.inquiry_rate_limits (
  email_digest text primary key check (email_digest ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  request_count integer not null default 0 check (request_count between 0 and 11),
  blocked_count bigint not null default 0 check (blocked_count >= 0),
  updated_at timestamptz not null default now()
);
create index if not exists inquiry_rate_limits_updated_at_idx
  on private.inquiry_rate_limits (updated_at);
alter table private.inquiry_rate_limits enable row level security;
revoke all on private.inquiry_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on private.inquiry_rate_limits to service_role;

create or replace function public.consume_inquiry_rate_limit(
  p_email_digest text, p_limit integer default 3, p_window_seconds integer default 900
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_row private.inquiry_rate_limits%rowtype;
begin
  if p_email_digest is null or p_email_digest !~ '^[0-9a-f]{64}$'
     or p_limit is null or p_limit < 1 or p_limit > 10
     or p_window_seconds is null or p_window_seconds < 60 or p_window_seconds > 86400 then
    raise exception 'Invalid rate-limit arguments';
  end if;

  delete from private.inquiry_rate_limits
    where updated_at < v_now - interval '30 days';

  insert into private.inquiry_rate_limits as existing_row (
    email_digest, window_started_at, request_count, blocked_count, updated_at
  ) values (p_email_digest, v_now, 1, 0, v_now)
  on conflict (email_digest) do update set
    window_started_at = case
      when existing_row.window_started_at <= v_now - make_interval(secs => p_window_seconds)
      then v_now else existing_row.window_started_at end,
    request_count = case
      when existing_row.window_started_at <= v_now - make_interval(secs => p_window_seconds)
      then 1 else least(existing_row.request_count + 1, p_limit + 1) end,
    blocked_count = case
      when existing_row.window_started_at > v_now - make_interval(secs => p_window_seconds)
           and existing_row.request_count >= p_limit
      then existing_row.blocked_count + 1 else existing_row.blocked_count end,
    updated_at = v_now
  returning * into v_row;

  return query select
    (v_row.request_count <= p_limit),
    case when v_row.request_count <= p_limit then 0
         else greatest(1, ceil(extract(epoch from
           (v_row.window_started_at + make_interval(secs => p_window_seconds) - v_now)
         )))::integer end;
end;
$$;
revoke all on function public.consume_inquiry_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.consume_inquiry_rate_limit(text, integer, integer)
  to service_role;

create or replace function public.get_inquiry_abuse_metrics()
returns table (tracked_addresses bigint, blocked_attempts bigint, active_windows bigint, last_activity timestamptz)
language sql
security invoker
set search_path = ''
as $$
  select count(*)::bigint,
         coalesce(sum(blocked_count), 0)::bigint,
         count(*) filter (where window_started_at > now() - interval '15 minutes')::bigint,
         max(updated_at)
  from private.inquiry_rate_limits;
$$;
revoke all on function public.get_inquiry_abuse_metrics() from public, anon, authenticated;
grant execute on function public.get_inquiry_abuse_metrics() to service_role;

comment on table private.inquiry_rate_limits is
  'Private per-email HMAC rate-limit counters; no raw email address is stored.';
