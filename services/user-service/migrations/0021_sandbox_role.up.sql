-- ADR-054: admin-granted access to the testnet wallet module.
INSERT INTO roles (code, name, description, is_system)
VALUES ('SANDBOX', 'Sandbox', 'Dùng thử ví testnet (ADR-054)', TRUE)
ON CONFLICT (code) DO NOTHING;
