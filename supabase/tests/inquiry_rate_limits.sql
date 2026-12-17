-- Manual SQL regression test. Run after the rate-limit migration in the
-- dedicated CED Group project, using the SQL editor as the database owner.
begin;

do $$
begin
  if has_function_privilege('anon', 'public.consume_inquiry_rate_limit(text,integer,integer)', 'EXECUTE') then
    raise exception 'anon must not execute the rate-limit RPC';
  end if;
  if has_function_privilege('authenticated', 'public.consume_inquiry_rate_limit(text,integer,integer)', 'EXECUTE') then
    raise exception 'authenticated must not execute the rate-limit RPC';
  end if;
  if not has_function_privilege('service_role', 'public.consume_inquiry_rate_limit(text,integer,integer)', 'EXECUTE') then
    raise exception 'service_role must execute the rate-limit RPC';
  end if;
  if has_function_privilege('anon', 'public.get_inquiry_abuse_metrics()', 'EXECUTE') then
    raise exception 'anon must not execute the abuse metrics RPC';
  end if;
  if not has_function_privilege('service_role', 'public.get_inquiry_abuse_metrics()', 'EXECUTE') then
    raise exception 'service_role must execute the abuse metrics RPC';
  end if;
end;
$$;

delete from private.inquiry_rate_limits
where email_digest = repeat('a', 64);

set local role service_role;

do $$
declare
  v_allowed boolean;
  v_retry integer;
  i integer;
begin
  for i in 1..3 loop
    select allowed, retry_after_seconds
      into v_allowed, v_retry
      from public.consume_inquiry_rate_limit(repeat('a', 64), 3, 900);
    if not v_allowed then
      raise exception 'request % should be allowed', i;
    end if;
  end loop;

  select allowed, retry_after_seconds
    into v_allowed, v_retry
    from public.consume_inquiry_rate_limit(repeat('a', 64), 3, 900);
  if v_allowed or v_retry <= 0 then
    raise exception 'fourth request should be blocked with a positive retry delay';
  end if;
  perform * from public.get_inquiry_abuse_metrics();
end;
$;

rollback;
