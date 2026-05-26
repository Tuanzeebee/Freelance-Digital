-- Freelance Digital — initial RBAC schema.
--
-- Layout:
--   1. Account & wallet (Web2 + Web3 identities)
--   2. RBAC core (modules, functions, permissions, roles, links)
--   3. Blockchain bridge (sync_log + wallet_blockchain_state)
--   4. Audit log (partitioned monthly)
--   5. Session & security (refresh tokens, login history)

-- ================================================================
-- 1. ACCOUNT & WALLET
-- ================================================================

CREATE TABLE IF NOT EXISTS accounts (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username        VARCHAR(50)  UNIQUE NOT NULL,
    email           VARCHAR(255) UNIQUE NOT NULL,
    password_hash   VARCHAR(255),
    avatar_url      VARCHAR(500),
    display_name    VARCHAR(100),
    bio             TEXT,

    primary_wallet  VARCHAR(42),
    nonce           VARCHAR(100),

    is_active       BOOLEAN DEFAULT TRUE,
    is_banned       BOOLEAN DEFAULT FALSE,
    ban_reason      TEXT,
    ban_until       TIMESTAMPTZ,

    on_chain_banned BOOLEAN DEFAULT FALSE,
    violation_count INTEGER DEFAULT 0,
    stake_amount    NUMERIC(36,18) DEFAULT 0,

    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW(),
    last_login_at   TIMESTAMPTZ,
    deleted_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_accounts_email          ON accounts(email) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_accounts_primary_wallet ON accounts(primary_wallet);
CREATE INDEX IF NOT EXISTS idx_accounts_is_banned      ON accounts(is_banned) WHERE is_banned = TRUE;


CREATE TABLE IF NOT EXISTS account_wallets (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id      UUID         NOT NULL REFERENCES accounts(id),
    wallet_address  VARCHAR(42)  UNIQUE NOT NULL,
    wallet_type     VARCHAR(20)  DEFAULT 'metamask',
    is_primary      BOOLEAN      DEFAULT FALSE,
    verified_at     TIMESTAMPTZ,
    created_at      TIMESTAMPTZ  DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_account_wallets_account ON account_wallets(account_id);
CREATE INDEX IF NOT EXISTS idx_account_wallets_address ON account_wallets(wallet_address);


-- ================================================================
-- 2. RBAC CORE
-- ================================================================

CREATE TABLE IF NOT EXISTS modules (
    id          SERIAL PRIMARY KEY,
    code        VARCHAR(50) UNIQUE NOT NULL,
    name        VARCHAR(100)       NOT NULL,
    description TEXT,
    is_active   BOOLEAN DEFAULT TRUE,
    sort_order  INTEGER DEFAULT 0
);

INSERT INTO modules (code, name) VALUES
    ('ASSET',      'Quản lý tài sản số'),
    ('ESCROW',     'Quản lý giao dịch'),
    ('AI',         'AI Services'),
    ('DISPUTE',    'Tranh chấp & Vi phạm'),
    ('BLOCKCHAIN', 'Blockchain Operations'),
    ('PROFILE',    'Hồ sơ & Portfolio'),
    ('ADMIN',      'Quản trị hệ thống'),
    ('REPORT',     'Báo cáo & Analytics')
ON CONFLICT (code) DO NOTHING;


CREATE TABLE IF NOT EXISTS functions (
    id          SERIAL PRIMARY KEY,
    module_id   INTEGER       NOT NULL REFERENCES modules(id),
    code        VARCHAR(100)  UNIQUE NOT NULL,
    name        VARCHAR(200)  NOT NULL,
    http_method VARCHAR(10),
    api_path    VARCHAR(200),
    description TEXT,
    is_active   BOOLEAN DEFAULT TRUE
);

INSERT INTO functions (module_id, code, name, http_method, api_path) VALUES
    -- ASSET
    ((SELECT id FROM modules WHERE code='ASSET'),      'ASSET_VIEW',        'Xem danh sách asset',      'GET',    '/api/v1/assets'),
    ((SELECT id FROM modules WHERE code='ASSET'),      'ASSET_VIEW_DETAIL', 'Xem chi tiết asset',       'GET',    '/api/v1/assets/:id'),
    ((SELECT id FROM modules WHERE code='ASSET'),      'ASSET_CREATE',      'Đăng ký asset mới',        'POST',   '/api/v1/assets'),
    ((SELECT id FROM modules WHERE code='ASSET'),      'ASSET_UPDATE',      'Cập nhật thông tin asset', 'PUT',    '/api/v1/assets/:id'),
    ((SELECT id FROM modules WHERE code='ASSET'),      'ASSET_DELIST',      'Hủy niêm yết asset',       'DELETE', '/api/v1/assets/:id'),
    -- ESCROW
    ((SELECT id FROM modules WHERE code='ESCROW'),     'ESCROW_CREATE',     'Tạo escrow mua asset',     'POST',   '/api/v1/escrows'),
    ((SELECT id FROM modules WHERE code='ESCROW'),     'ESCROW_CONFIRM',    'Confirm nhận hàng',        'POST',   '/api/v1/escrows/:id/confirm'),
    ((SELECT id FROM modules WHERE code='ESCROW'),     'ESCROW_DISPUTE',    'Tạo tranh chấp',           'POST',   '/api/v1/escrows/:id/dispute'),
    ((SELECT id FROM modules WHERE code='ESCROW'),     'ESCROW_VIEW',       'Xem escrow của mình',      'GET',    '/api/v1/escrows'),
    -- DISPUTE
    ((SELECT id FROM modules WHERE code='DISPUTE'),    'DISPUTE_VIEW',      'Xem dispute của mình',     'GET',    '/api/v1/disputes'),
    ((SELECT id FROM modules WHERE code='DISPUTE'),    'DISPUTE_REPORT',    'Report vi phạm',           'POST',   '/api/v1/violations'),
    ((SELECT id FROM modules WHERE code='DISPUTE'),    'DISPUTE_RESOLVE',   'Giải quyết tranh chấp',    'POST',   '/api/v1/disputes/:id/resolve'),
    ((SELECT id FROM modules WHERE code='DISPUTE'),    'DISPUTE_SLASH',     'Slash seller',             'POST',   '/api/v1/violations/:id/slash'),
    -- AI
    ((SELECT id FROM modules WHERE code='AI'),         'AI_MATCH',          'AI matching freelancer',   'POST',   '/api/v1/ai/match'),
    ((SELECT id FROM modules WHERE code='AI'),         'AI_SIMILARITY',     'AI check similarity',      'POST',   '/api/v1/ai/similarity'),
    -- ADMIN
    ((SELECT id FROM modules WHERE code='ADMIN'),      'ADMIN_BAN_USER',    'Ban user',                 'POST',   '/api/v1/admin/users/:id/ban'),
    ((SELECT id FROM modules WHERE code='ADMIN'),      'ADMIN_VIEW_ALL',    'Xem tất cả dữ liệu',       'GET',    '/api/v1/admin/*'),
    ((SELECT id FROM modules WHERE code='ADMIN'),      'ADMIN_CONFIG',      'Cấu hình hệ thống',        'PUT',    '/api/v1/admin/config')
ON CONFLICT (code) DO NOTHING;


CREATE TABLE IF NOT EXISTS permissions (
    id          SERIAL PRIMARY KEY,
    function_id INTEGER       NOT NULL REFERENCES functions(id),
    code        VARCHAR(150)  UNIQUE NOT NULL,
    name        VARCHAR(200)  NOT NULL,
    scope       VARCHAR(20)   DEFAULT 'OWN',
    description TEXT
);

INSERT INTO permissions (function_id, code, name, scope) VALUES
    -- Asset
    ((SELECT id FROM functions WHERE code='ASSET_CREATE'),    'ASSET_CREATE_OWN',    'Tạo asset của mình',         'OWN'),
    ((SELECT id FROM functions WHERE code='ASSET_VIEW'),      'ASSET_VIEW_ALL',      'Xem tất cả asset (public)',  'ALL'),
    ((SELECT id FROM functions WHERE code='ASSET_DELIST'),    'ASSET_DELIST_OWN',    'Hủy asset của mình',         'OWN'),
    ((SELECT id FROM functions WHERE code='ASSET_DELIST'),    'ASSET_DELIST_ALL',    'Hủy bất kỳ asset (admin)',   'ALL'),
    -- Escrow
    ((SELECT id FROM functions WHERE code='ESCROW_CREATE'),   'ESCROW_CREATE_OWN',   'Tạo escrow (buyer)',         'OWN'),
    ((SELECT id FROM functions WHERE code='ESCROW_CONFIRM'),  'ESCROW_CONFIRM_OWN',  'Confirm delivery (buyer)',   'OWN'),
    ((SELECT id FROM functions WHERE code='ESCROW_DISPUTE'),  'ESCROW_DISPUTE_OWN',  'Raise dispute',              'OWN'),
    -- Dispute
    ((SELECT id FROM functions WHERE code='DISPUTE_REPORT'),  'DISPUTE_REPORT_OWN',  'Report vi phạm',             'OWN'),
    ((SELECT id FROM functions WHERE code='DISPUTE_RESOLVE'), 'DISPUTE_RESOLVE_ALL', 'Giải quyết tranh chấp',      'ALL'),
    ((SELECT id FROM functions WHERE code='DISPUTE_SLASH'),   'DISPUTE_SLASH_ALL',   'Slash seller',               'ALL'),
    -- Admin
    ((SELECT id FROM functions WHERE code='ADMIN_BAN_USER'),  'ADMIN_BAN_USER_ALL',  'Ban user',                   'ALL'),
    ((SELECT id FROM functions WHERE code='ADMIN_VIEW_ALL'),  'ADMIN_VIEW_ALL',      'Xem toàn bộ system',         'ALL')
ON CONFLICT (code) DO NOTHING;


CREATE TABLE IF NOT EXISTS roles (
    id          SERIAL PRIMARY KEY,
    code        VARCHAR(50) UNIQUE NOT NULL,
    name        VARCHAR(100)       NOT NULL,
    description TEXT,
    is_system   BOOLEAN DEFAULT FALSE,
    is_active   BOOLEAN DEFAULT TRUE,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);

INSERT INTO roles (code, name, description, is_system) VALUES
    ('GUEST',       'Khách',             'Chỉ xem, chưa đăng nhập',           TRUE),
    ('FREELANCER',  'Freelancer',        'Bán asset, nhận job',               TRUE),
    ('CLIENT',      'Client',            'Mua asset, đăng job',               TRUE),
    ('BOTH',        'Freelancer+Client', 'Vừa mua vừa bán',                   TRUE),
    ('MODERATOR',   'Moderator',         'Xử lý dispute, không có quyền admin', TRUE),
    ('ADMIN',       'Admin',             'Toàn quyền hệ thống',               TRUE),
    ('SUPER_ADMIN', 'Super Admin',       'Kể cả cấu hình system',             TRUE)
ON CONFLICT (code) DO NOTHING;


CREATE TABLE IF NOT EXISTS role_permissions (
    role_id       INTEGER NOT NULL REFERENCES roles(id),
    permission_id INTEGER NOT NULL REFERENCES permissions(id),
    granted_at    TIMESTAMPTZ DEFAULT NOW(),
    granted_by    UUID REFERENCES accounts(id),
    PRIMARY KEY (role_id, permission_id)
);

-- Default role -> permission mapping. Driven by codes so it's deterministic
-- regardless of insertion order / SERIAL values.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = ANY(ARRAY[
    'ASSET_CREATE_OWN', 'ASSET_VIEW_ALL', 'ASSET_DELIST_OWN',
    'ESCROW_CONFIRM_OWN', 'DISPUTE_REPORT_OWN'
])
WHERE r.code = 'FREELANCER'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = ANY(ARRAY[
    'ASSET_VIEW_ALL',
    'ESCROW_CREATE_OWN', 'ESCROW_CONFIRM_OWN', 'ESCROW_DISPUTE_OWN',
    'DISPUTE_REPORT_OWN'
])
WHERE r.code = 'CLIENT'
ON CONFLICT DO NOTHING;

-- BOTH role gets the union of FREELANCER + CLIENT permissions.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, rp.permission_id
FROM roles r
JOIN role_permissions rp ON rp.role_id IN (
    SELECT id FROM roles WHERE code IN ('FREELANCER', 'CLIENT')
)
WHERE r.code = 'BOTH'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = ANY(ARRAY[
    'ASSET_VIEW_ALL', 'DISPUTE_RESOLVE_ALL', 'DISPUTE_SLASH_ALL'
])
WHERE r.code = 'MODERATOR'
ON CONFLICT DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.code = ANY(ARRAY[
    'ASSET_VIEW_ALL', 'ASSET_DELIST_ALL',
    'DISPUTE_RESOLVE_ALL', 'DISPUTE_SLASH_ALL',
    'ADMIN_BAN_USER_ALL', 'ADMIN_VIEW_ALL'
])
WHERE r.code = 'ADMIN'
ON CONFLICT DO NOTHING;

-- SUPER_ADMIN gets every permission.
INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM roles r CROSS JOIN permissions p
WHERE r.code = 'SUPER_ADMIN'
ON CONFLICT DO NOTHING;


CREATE TABLE IF NOT EXISTS account_roles (
    account_id  UUID    NOT NULL REFERENCES accounts(id),
    role_id     INTEGER NOT NULL REFERENCES roles(id),
    assigned_at TIMESTAMPTZ DEFAULT NOW(),
    assigned_by UUID REFERENCES accounts(id),
    expires_at  TIMESTAMPTZ,
    is_active   BOOLEAN DEFAULT TRUE,
    PRIMARY KEY (account_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_account_roles_account ON account_roles(account_id) WHERE is_active = TRUE;


-- ================================================================
-- 3. BLOCKCHAIN BRIDGE
-- ================================================================

CREATE TABLE IF NOT EXISTS blockchain_sync_log (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_name      VARCHAR(100) NOT NULL,
    tx_hash         VARCHAR(66)  UNIQUE NOT NULL,
    block_number    BIGINT       NOT NULL,
    block_timestamp TIMESTAMPTZ  NOT NULL,
    contract_addr   VARCHAR(42)  NOT NULL,
    from_address    VARCHAR(42),
    to_address      VARCHAR(42),
    event_data      JSONB        NOT NULL,
    processed       BOOLEAN DEFAULT FALSE,
    processed_at    TIMESTAMPTZ,
    error           TEXT,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_blockchain_sync_tx        ON blockchain_sync_log(tx_hash);
CREATE INDEX IF NOT EXISTS idx_blockchain_sync_processed ON blockchain_sync_log(processed) WHERE processed = FALSE;
CREATE INDEX IF NOT EXISTS idx_blockchain_sync_event     ON blockchain_sync_log(event_name);


CREATE TABLE IF NOT EXISTS wallet_blockchain_state (
    wallet_address      VARCHAR(42) PRIMARY KEY REFERENCES account_wallets(wallet_address),
    on_chain_banned     BOOLEAN DEFAULT FALSE,
    violation_count     INTEGER DEFAULT 0,
    total_stake_matic   NUMERIC(36,18) DEFAULT 0,
    total_assets_owned  INTEGER DEFAULT 0,
    last_synced_block   BIGINT DEFAULT 0,
    last_synced_at      TIMESTAMPTZ
);


-- ================================================================
-- 4. AUDIT LOG (partitioned monthly)
-- ================================================================

CREATE TABLE IF NOT EXISTS audit_logs (
    id              BIGSERIAL,
    account_id      UUID REFERENCES accounts(id),
    wallet_address  VARCHAR(42),
    ip_address      INET,
    user_agent      TEXT,
    action          VARCHAR(100) NOT NULL,
    resource_type   VARCHAR(50),
    resource_id     VARCHAR(100),
    old_value       JSONB,
    new_value       JSONB,
    metadata        JSONB,
    tx_hash         VARCHAR(66),
    status          VARCHAR(20) DEFAULT 'SUCCESS',
    error_message   TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

-- Twelve monthly partitions for 2026.
CREATE TABLE IF NOT EXISTS audit_logs_2026_01 PARTITION OF audit_logs FOR VALUES FROM ('2026-01-01') TO ('2026-02-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_02 PARTITION OF audit_logs FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_03 PARTITION OF audit_logs FOR VALUES FROM ('2026-03-01') TO ('2026-04-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_04 PARTITION OF audit_logs FOR VALUES FROM ('2026-04-01') TO ('2026-05-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_05 PARTITION OF audit_logs FOR VALUES FROM ('2026-05-01') TO ('2026-06-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_06 PARTITION OF audit_logs FOR VALUES FROM ('2026-06-01') TO ('2026-07-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_07 PARTITION OF audit_logs FOR VALUES FROM ('2026-07-01') TO ('2026-08-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_08 PARTITION OF audit_logs FOR VALUES FROM ('2026-08-01') TO ('2026-09-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_09 PARTITION OF audit_logs FOR VALUES FROM ('2026-09-01') TO ('2026-10-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_10 PARTITION OF audit_logs FOR VALUES FROM ('2026-10-01') TO ('2026-11-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_11 PARTITION OF audit_logs FOR VALUES FROM ('2026-11-01') TO ('2026-12-01');
CREATE TABLE IF NOT EXISTS audit_logs_2026_12 PARTITION OF audit_logs FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');

CREATE INDEX IF NOT EXISTS idx_audit_account  ON audit_logs(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action   ON audit_logs(action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_resource ON audit_logs(resource_type, resource_id);
CREATE INDEX IF NOT EXISTS idx_audit_tx       ON audit_logs(tx_hash) WHERE tx_hash IS NOT NULL;


-- ================================================================
-- 5. SESSION & SECURITY
-- ================================================================

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id   UUID         NOT NULL REFERENCES accounts(id),
    token_hash   VARCHAR(64)  UNIQUE NOT NULL,
    device_info  JSONB,
    ip_address   INET,
    expires_at   TIMESTAMPTZ  NOT NULL,
    revoked_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_account ON refresh_tokens(account_id) WHERE revoked_at IS NULL;


CREATE TABLE IF NOT EXISTS login_history (
    id             BIGSERIAL PRIMARY KEY,
    account_id     UUID         NOT NULL REFERENCES accounts(id),
    login_method   VARCHAR(20)  NOT NULL,
    wallet_address VARCHAR(42),
    ip_address     INET         NOT NULL,
    country_code   VARCHAR(3),
    city           VARCHAR(100),
    device_info    JSONB,
    success        BOOLEAN      NOT NULL,
    fail_reason    TEXT,
    created_at     TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_history_account ON login_history(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_login_history_ip      ON login_history(ip_address, created_at DESC);
