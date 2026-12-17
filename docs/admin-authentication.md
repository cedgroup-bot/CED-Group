# CED Group admin authentication

## What is implemented

The static admin route now fails closed:

- The dashboard is hidden by default.
- Sign-in uses Supabase Auth password authentication.
- The browser calls `auth.getUser()` to validate the current user with Supabase.
- Access is granted only when the verified user's trusted `app_metadata.role` is exactly `admin`.
- A non-admin session is signed out and the dashboard remains hidden.
- Sign-out hides the dashboard before ending the session.
- If project configuration is missing, the login form stays disabled and the dashboard stays locked.

This is an authentication gate for the interface. It is not a replacement for server-side authorization: every future database query and mutation must be protected by Supabase Row Level Security (RLS).

## Dedicated project boundary

Use a new, dedicated CED Group Supabase project only. Do not reuse credentials or databases from Omni, PeopleHub, Bluebook Lite, or any other project. The current repository does not provision a Supabase project, apply migrations, deploy functions, or store credentials.

Before creating the project, confirm the correct Supabase organization and any applicable plan cost.

## Configure the browser client

1. Create or select the dedicated CED Group Supabase project.
2. Copy `admin/config.example.js` to `admin/config.js`.
3. Set `SUPABASE_URL` to the project's HTTPS URL.
4. Set `SUPABASE_ANON_KEY` to that project's publishable/anon key.
5. Keep `admin/config.js` local; it is ignored by Git.
6. Never put a service-role key or secret key in this file, HTML, or browser JavaScript.

The publishable/anon key is intended to be public. It does not grant admin access by itself; RLS and trusted role claims must enforce permissions.

## Create the first administrator

1. In the dedicated project's Supabase Auth dashboard, create the administrator user with a verified email and a strong password. Disable public sign-ups if the project is intended for administrators only.
2. Obtain that user's Auth UUID from the project's Auth user list.
3. Assign the role using a trusted project-owner process, for example the SQL editor in that dedicated project:

```sql
update auth.users
set raw_app_meta_data =
  coalesce(raw_app_meta_data, '{}'::jsonb) ||
  jsonb_build_object('role', 'admin')
where id = 'REPLACE-WITH-THE-ADMIN-USER-UUID';
```

4. Verify exactly one intended account received the role. Do not accept role assignment from a public signup form, user-editable profile, browser storage, or `user_metadata`.
5. Sign out and sign back in so the session obtains a fresh JWT, then test both the administrator and a normal non-admin account.

Never paste a service-role key into this repository or browser. Use only the project owner dashboard/SQL editor for this one-time role assignment.

## Required RLS before connecting data

- Apply the CED Group inquiry migration only to the dedicated CED Group project.
- Verify RLS is enabled on every table.
- Visitors must not be able to select, update, or delete enquiries.
- Only authenticated users with trusted `app_metadata.role = "admin"` may read or update admin records.
- Keep column-level grants narrow and test anonymous, ordinary-user, and administrator access separately.

## Enquiries inbox

The admin page includes an enquiries inbox module that reads the latest 200 records from `public.inquiries`, filters/searches them, and allows an authorized admin to update only workflow status and private admin notes. It re-verifies the signed-in user and relies on database RLS for every query and update. It does not delete records. The public website contact form is not connected to this inbox yet, and the migration has not been applied to a project.

## Current status

- Admin sign-in gate and enquiries inbox UI/code: committed on the feature branch.
- Supabase project: not provisioned or connected.
- Local `admin/config.js`: not created.
- Admin user and trusted role: not created.
- Database migrations: not applied.
- Deployment: not performed.

Until the dedicated project is configured and the access tests pass, the dashboard intentionally remains locked. No production admin access is claimed.
