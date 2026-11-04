-- Only this service's view; schema admin_read and role admin_reader are shared (ADR-036 D2).
DROP VIEW IF EXISTS admin_read.assets;
