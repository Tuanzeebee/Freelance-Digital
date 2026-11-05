-- Only this service's objects: schema admin_read and role admin_reader are
-- shared with the views of other services (ADR-036 D2) and stay.
DROP TABLE IF EXISTS admin_dashboards;
DROP VIEW IF EXISTS admin_read.kyc_submissions;
DROP VIEW IF EXISTS admin_read.user_roles;
DROP VIEW IF EXISTS admin_read.users;
