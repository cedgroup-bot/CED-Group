-- Atomic claim and retry accounting for private administrator email delivery.
-- Apply after migration 20261217040000.
create or replace function public.claim_admin_notification_email_delivery(p_delivery_id uuid)
returns table (
  id uuid,
  notification_id uuid,
  recipient_ref text,
  provider text,
  attempt_count integer
)
language sql
security invoker
set search_path = ''
as $$
  update public.admin_notification_email_deliveries as delivery
  set status = 'sending',
      attempt_count = delivery.attempt_count + 1,
      last_error_code = null,
      updated_at = now()
  where delivery.id = p_delivery_id
    and (delivery.status = 'queued'
         or (delivery.status = 'sending' and delivery.updated_at < now() - interval '5 minutes'))
    and delivery.attempt_count < 5
  returning delivery.id, delivery.notification_id, delivery.recipient_ref,
            delivery.provider, delivery.attempt_count;
$$;
revoke all on function public.claim_admin_notification_email_delivery(uuid)
  from public, anon, authenticated;
grant execute on function public.claim_admin_notification_email_delivery(uuid)
  to service_role;
