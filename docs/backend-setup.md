# CED Group backend foundation

This repository contains the first database migration for a dedicated CED Group inquiry backend.

## Scope

- Stores website inquiries in `public.inquiries`.
- Allows visitors to insert only their name, email, selected service, and project goal.
- Keeps inquiry reads private to administrators.
- Lets administrators update workflow status and private notes.
- Uses trusted Supabase `app_metadata.role = "admin"` for authorization.
- Does not use `user_metadata` for privileges.
- Does not expose a service-role key or secret key to the website.

## Important: dedicated project required

Do not apply this migration to Omni, PeopleHub, Bluebook Lite, or another unrelated Supabase project. Create or select a dedicated CED Group Supabase project first. Confirm its organization and any quoted cost before creating it.

## Apply the migration

Apply `supabase/migrations/20261217000000_ced_group_inquiries.sql` to the dedicated CED Group project using its SQL migration workflow. Then verify:

1. `public.inquiries` exists and Row Level Security is enabled.
2. `anon` can insert the allowed inquiry columns.
3. `anon` cannot select, update, or delete inquiries.
4. An ordinary authenticated user cannot read inquiries.
5. An administrator with trusted `app_metadata.role = "admin"` can read inquiries and update only `status`, `admin_notes`, and `updated_at`.

Assign the admin role only through a trusted project-owner/admin process. Never let public signup or a profile form set this value. Existing sessions may need to refresh their JWT after the role is changed.

## Not yet connected

The current static GitHub Pages website does not submit the project brief to this database yet. This migration is the secured storage foundation, not a live inquiry endpoint or admin dashboard. The next implementation step is a server-side/Edge Function submission endpoint with input validation, abuse controls (rate limiting and CAPTCHA/Turnstile), and an authenticated admin interface.

Never place a Supabase service-role or secret key in `index.html`, `script.js`, or any `NEXT_PUBLIC_*` variable.
