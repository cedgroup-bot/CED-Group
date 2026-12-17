# CED Group administrator email delivery

Email alerts are optional. The private in-dashboard inbox and Supabase Realtime
continue to work when email is not configured.

## Required server-only secrets

Configure these in the dedicated CED Group Supabase project:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_NOTIFICATION_EMAIL`: the verified administrator recipient
- `CED_GROUP_EMAIL_FROM`: a sender identity verified with Resend
- `RESEND_API_KEY`

The service-role key, Resend key, recipient and sender must never be placed in
`admin/config.js`, public repository configuration, or frontend code.

## Deployment order

1. Apply migrations through `20261217050000` in timestamp order.
2. Set the server-only secrets above.
3. Deploy `submit-inquiry` and `deliver-admin-notification-email`.
4. Verify the sender domain with Resend before enabling the recipient.
5. Submit a test inquiry and confirm one inbox row and one email delivery row.

## Delivery behavior

- The inquiry function writes a deduplicated inbox event first.
- When all email secrets are present, it creates one delivery-ledger row per
  notification and invokes the delivery worker using the service-role token.
- The worker atomically claims queued rows, increments the attempt counter,
  and sends a minimal alert through Resend.
- Provider message IDs and coarse failure codes are retained. Raw provider
  response bodies, visitor IPs, inquiry emails and inquiry message content are
  not copied into the delivery ledger or email body.
- Email failure does not reject or roll back a successfully submitted inquiry.
- A worker invocation can be retried safely: an atomic database claim prevents
  concurrent sends, stale claims can be recovered after five minutes, and a
  stable Resend idempotency key protects retries after an ambiguous timeout.
  A unique constraint prevents duplicate queue rows.

## Manual retry

After investigating a failed delivery, an authorized operator may requeue it
from the Supabase SQL editor in the dedicated project:

```sql
update public.admin_notification_email_deliveries
set status = 'queued', last_error_code = null, updated_at = now()
where id = '<delivery-uuid>' and status = 'failed' and attempt_count < 5;
```

Then invoke the deployed function with a service-role bearer token and JSON
body `{"delivery_id":"<delivery-uuid>"}`. Never run this from a browser.

## Not activated by this repository change

No Supabase project, sender domain, Resend account, or secrets are provisioned
by these commits. Email remains inactive until the owner configures them.
