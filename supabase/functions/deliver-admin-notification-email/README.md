# Administrator email delivery is optional and disabled until all four secrets are set:
# ADMIN_NOTIFICATION_EMAIL=admin@your-verified-domain.example
# CED_GROUP_EMAIL_FROM=CED Group <alerts@your-verified-domain.example>
# RESEND_API_KEY=<server-only Resend API key>
# SUPABASE_SERVICE_ROLE_KEY=<server-only Supabase service-role key>
#
# The submit-inquiry function enqueues an email delivery only when these values
# are configured. The delivery function accepts service-role-authenticated calls
# only. Never put these values in admin/config.js or any frontend build.
