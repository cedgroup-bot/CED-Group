# CED Group backend foundation

This repository contains the inquiry database migration and a public Edge Function for securely receiving website inquiries.

## Data and access model

- Stores submissions in `public.inquiries`.
- Visitors can insert only name, email, service, and project goal.
- Visitors cannot read, update, or delete submissions.
- Admin access uses trusted Supabase `app_metadata.role = "admin"`; never use user-editable `user_metadata` for authorization.
- The Edge Function uses only the project's publishable/anon key and relies on the table's RLS policy. No service-role or secret API key is exposed to the browser.

## Dedicated project required

Do not apply this migration or deploy this function to Omni, PeopleHub, Bluebook Lite, or another unrelated Supabase project. A dedicated CED Group Supabase project must be selected first. Confirm its organization and any quoted cost before creating it.

## Database setup

Apply `supabase/migrations/20261217000000_ced_group_inquiries.sql` to the dedicated CED Group project. Verify:

1. `public.inquiries` exists and RLS is enabled.
2. `anon` can insert the four allowed visitor columns.
3. `anon` cannot select, update, or delete inquiries.
4. An ordinary authenticated user cannot read inquiries.
5. An administrator with trusted `app_metadata.role = "admin"` can read inquiries and update only `status`, `admin_notes`, and `updated_at`.

Assign the admin role only through a trusted project-owner/admin process. Never let public signup or a profile form set this value. Existing sessions may need to refresh their JWT after the role is changed.

## Automated tests

Run the isolated validation suite locally with `deno test --deny-net supabase/functions/submit-inquiry/validation_test.ts`. GitHub Actions runs the same tests on changes to the inquiry function and type-checks the validation module. These tests do not call Cloudflare, Supabase, or a live database.

## Edge Function setup

The function is `supabase/functions/submit-inquiry/index.ts`. Its platform JWT check is intentionally disabled because website visitors are not signed in; the handler enforces an exact configured origin and validates a Cloudflare Turnstile token before inserting through the anon key. The function fails closed if required configuration is missing.

Set these Edge Function secrets in the dedicated CED Group project:

- `CED_GROUP_SITE_ORIGIN`: exact HTTPS origin serving the website (scheme and host, no path).
- `SUPABASE_URL`: the dedicated project's URL.
- `SUPABASE_ANON_KEY`: that project's publishable/anon key (not a secret key).
- `TURNSTILE_SECRET_KEY`: the secret for the website's Turnstile widget.
- `TURNSTILE_EXPECTED_HOSTNAME`: the exact hostname Cloudflare Turnstile should return.

Create a Turnstile widget for the actual website hostname and put its public site key in `TURNSTILE_SITE_KEY` in the local `public-config.js`. The website form sends name, email, service, goal and the short-lived Turnstile token to `https://<project-ref>.supabase.co/functions/v1/submit-inquiry`; the browser never receives the Turnstile secret. The widget and server both require the Turnstile action `ced_group_inquiry`; the server also checks the exact hostname and that `challenge_ts` is within five minutes (allowing up to one minute of clock skew). The endpoint response must be HTTP 201 with `{ "ok": true }` before the form displays a received confirmation. Failed requests retain the entered fields and report that receipt was not confirmed. Deploy the function only after the database migration and secrets are configured. The function configuration in `supabase/config.toml` sets `verify_jwt = false` only for this endpoint; the handler still requires the configured origin and successful Turnstile verification.

## Public website CMS connection

The static site loads `public-cms.js` as a read-only browser client. The site loads the committed empty `public-config.example.js` by default, so it has no missing-config request. To enable live reads, copy it to `public-config.js`, set the dedicated CED Group project's HTTPS URL and publishable/anon key, then change the config script reference in `index.html` from `public-config.example.js` to `public-config.js`. The local `public-config.js` is ignored by Git. The browser client reads only the published `home` row from `site_content` and active/completed rows from `projects`; RLS is the authorization boundary. If configuration or a read fails, the existing static website remains visible. The home row's optional JSON content keys are `hero_eyebrow`, `hero_copy`, `about_heading`, `about_copy`, `focus_heading`, `contact_heading`, and `meta_description`.

## Current limitations

- Automated validation tests cover origin normalization, email shape, required fields, field limits, and Turnstile-token presence, Turnstile action/hostname matching, and challenge timestamp freshness. They do not replace a deployed browser-to-database integration test.
- No dedicated CED Group Supabase project has been provisioned, and this migration/function have not been deployed.
- Persistent rate limiting and a private admin dashboard are not implemented yet. Turnstile and strict validation are abuse controls, but they are not a substitute for server-side rate limiting.
- Do not claim inquiry submission is live until the project is provisioned, migration and function are deployed, and a real browser-to-database test passes.

Never place a Supabase service-role or secret key in `index.html`, `script.js`, or any `NEXT_PUBLIC_*` variable.
