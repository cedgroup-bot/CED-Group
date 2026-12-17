# CED Group backend foundation

This repository contains the inquiry database migration and a public Edge Function for securely receiving website inquiries.

## Data and access model

- Stores submissions in `public.inquiries`.
- Visitors can insert only name, email, service, and project goal.
- Visitors cannot read, update, or delete submissions.
- Admin access uses trusted Supabase `app_metadata.role = "admin"`; never use user-editable `user_metadata` for authorization.
- The Edge Function uses the publishable/anon key for inquiry inserts under table RLS. A server-only service-role key is used only to call the restricted rate-limit RPC; no privileged key is exposed to the browser.

## Dedicated project required

Do not apply this migration or deploy this function to Omni, PeopleHub, Bluebook Lite, or another unrelated Supabase project. A dedicated CED Group Supabase project must be selected first. Confirm its organization and any quoted cost before creating it.

## Database setup

Apply all three migrations in timestamp order to the dedicated CED Group project: `20261217000000_ced_group_inquiries.sql`, `20261217010000_ced_group_content_projects_audit.sql`, and `20261217020000_ced_group_inquiry_rate_limits.sql`. Verify:

1. `public.inquiries` exists and RLS is enabled.
2. `anon` can insert the four allowed visitor columns.
3. `anon` cannot select, update, or delete inquiries.
4. An ordinary authenticated user cannot read inquiries.
5. An administrator with trusted `app_metadata.role = "admin"` can read inquiries and update only `status`, `admin_notes`, and `updated_at`.

Assign the admin role only through a trusted project-owner/admin process. Never let public signup or a profile form set this value. Existing sessions may need to refresh their JWT after the role is changed.

## Automated tests

Run the isolated validation suite locally with `deno test --deny-net supabase/functions/submit-inquiry/validation_test.ts`. GitHub Actions runs the same tests on changes to the inquiry function and type-checks the validation module. These tests do not call Cloudflare, Supabase, or a live database.

## Edge Function setup

The public function is `supabase/functions/submit-inquiry/index.ts`. Its platform JWT check is intentionally disabled because website visitors are not signed in; the handler enforces an exact configured origin and validates a Cloudflare Turnstile token before inserting through the anon key. The admin-only function is `supabase/functions/admin-abuse-metrics/index.ts`; platform JWT verification remains enabled, and the handler additionally verifies the user with Supabase Auth and checks trusted `app_metadata.role = "admin"` before returning aggregate-only metrics.

Set these Edge Function secrets in the dedicated CED Group project:

- `CED_GROUP_SITE_ORIGIN`: exact HTTPS origin serving the website (scheme and host, no path).
- `SUPABASE_URL`: the dedicated project's URL.
- `SUPABASE_ANON_KEY`: that project's publishable/anon key (not a secret key).
- `TURNSTILE_SECRET_KEY`: the secret for the website's Turnstile widget.
- `TURNSTILE_EXPECTED_HOSTNAME`: the exact hostname Cloudflare Turnstile should return.
- `SUPABASE_SERVICE_ROLE_KEY`: the dedicated project's service-role key, stored only as an Edge Function secret and used only for the rate-limit RPC.
- `INQUIRY_RATE_LIMIT_HMAC_SECRET`: a high-entropy random secret of at least 32 random bytes, used to create non-reversible email digests.

Create a Turnstile widget for the actual website hostname and put its public site key in `TURNSTILE_SITE_KEY` in the local `public-config.js`. The website form sends name, email, service, goal and the short-lived Turnstile token to `https://<project-ref>.supabase.co/functions/v1/submit-inquiry`; the browser never receives the Turnstile secret. The widget and server both require the Turnstile action `ced_group_inquiry`; the server also checks the exact hostname and that `challenge_ts` is within five minutes (allowing up to one minute of clock skew). The endpoint response must be HTTP 201 with `{ "ok": true }` before the form displays a received confirmation. Failed requests retain the entered fields and report that receipt was not confirmed. Deploy both functions only after the database migrations and secrets are configured. `supabase/config.toml` disables `verify_jwt` only for the public Turnstile-protected inquiry endpoint; `admin-abuse-metrics` explicitly requires JWT verification.

## Public website CMS connection

The static site loads `public-cms.js` as a read-only browser client. The site loads the committed empty `public-config.example.js` by default, so it has no missing-config request. To enable live reads, copy it to `public-config.js`, set the dedicated CED Group project's HTTPS URL and publishable/anon key, then change the config script reference in `index.html` from `public-config.example.js` to `public-config.js`. The local `public-config.js` is ignored by Git. The browser client reads only the published `home` row from `site_content` and active/completed rows from `projects`; RLS is the authorization boundary. If configuration or a read fails, the existing static website remains visible. The home row's optional JSON content keys are `hero_eyebrow`, `hero_copy`, `about_heading`, `about_copy`, `focus_heading`, `contact_heading`, and `meta_description`.

## Rate limiting and abuse monitoring

A private table stores HMAC-SHA256 email digests and aggregate counters, never raw email addresses; inactive digest rows are purged after 30 days. The server-only RPC permits three successfully Turnstile-verified submissions per normalized email address per 15-minute window. A blocked request receives HTTP 429 and a `Retry-After` header. Inactive digest rows are automatically purged after 30 days. Browser roles cannot access the private table or execute the RPC; only the service-role backend can call it. Inquiry rows are still inserted using the anon key under table RLS. Run `supabase/tests/inquiry_rate_limits.sql` in the dedicated project's SQL editor after applying the migration to verify the grants and the first three allowed / fourth blocked behavior. The `/admin/` Activity view calls the admin-only `admin-abuse-metrics` function and displays aggregate tracked-digest, blocked-attempt, active-window and last-activity counts only. It never returns or displays email digests, raw email addresses, visitor IPs or inquiry contents. This is per-email throttling, not per-IP throttling: someone using many distinct email addresses can distribute requests across limits.

## Current limitations

- Automated validation tests cover origin normalization, email shape, required fields, field limits, and Turnstile-token presence, Turnstile action/hostname matching, and challenge timestamp freshness. They do not replace a deployed browser-to-database integration test.
- No dedicated CED Group Supabase project has been provisioned, and this migration/function have not been deployed.
- Per-email rate limiting and the admin aggregate metrics panel are implemented in source but have not been deployed or live-tested. The SQL regression script is manual, not part of GitHub Actions. IP-based throttling and alert delivery are not implemented.
- Do not claim inquiry submission is live until the project is provisioned, migration and function are deployed, and a real browser-to-database test passes.

Never place a Supabase service-role or secret key in `index.html`, `script.js`, or any `NEXT_PUBLIC_*` variable.
