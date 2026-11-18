DELETE FROM account_roles WHERE role_id IN (SELECT id FROM roles WHERE code = 'SANDBOX');
DELETE FROM roles WHERE code = 'SANDBOX';
