-- ADR-060: Prova as an OAuth 2.1 authorization server for MCP clients.
-- Clients come from Dynamic Client Registration (kind 'dcr') or from a Client ID
-- Metadata Document cached here (kind 'cimd'). Public clients only: no secrets.
CREATE TABLE IF NOT EXISTS oauth_clients (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id          TEXT NOT NULL UNIQUE,
    kind               TEXT NOT NULL CHECK (kind IN ('dcr', 'cimd')),
    name               TEXT NOT NULL,
    redirect_uris      TEXT[] NOT NULL,
    metadata           JSONB NOT NULL DEFAULT '{}'::jsonb,
    fetched_at         TIMESTAMPTZ,
    ttl_seconds        INT,
    registered_ip_hash BYTEA,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_oauth_clients_kind_created ON oauth_clients(kind, created_at);

-- One authorization request between /oauth/authorize and the code exchange (10 minutes).
CREATE TABLE IF NOT EXISTS oauth_auth_requests (
    id               UUID PRIMARY KEY,
    client_id        TEXT NOT NULL,
    redirect_uri     TEXT NOT NULL,
    scopes           TEXT[] NOT NULL,
    state            TEXT NOT NULL DEFAULT '',
    nonce            TEXT NOT NULL DEFAULT '',
    response_mode    TEXT NOT NULL DEFAULT '',
    code_challenge   TEXT NOT NULL,
    account_id       UUID REFERENCES accounts(id),
    approved_scopes  TEXT[],
    grant_id         UUID,
    done             BOOLEAN NOT NULL DEFAULT FALSE,
    code_hash        BYTEA UNIQUE,
    auth_time        TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at       TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_oauth_auth_requests_expires ON oauth_auth_requests(expires_at);
CREATE INDEX IF NOT EXISTS idx_oauth_auth_requests_account ON oauth_auth_requests(account_id);

-- A connected app: what one account allowed one client to do.
CREATE TABLE IF NOT EXISTS oauth_grants (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id   UUID NOT NULL REFERENCES accounts(id),
    client_id    TEXT NOT NULL,
    scopes       TEXT[] NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_used_at TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_oauth_grants_active ON oauth_grants(account_id, client_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_oauth_grants_account ON oauth_grants(account_id);
CREATE INDEX IF NOT EXISTS idx_oauth_grants_client ON oauth_grants(client_id);

-- Opaque refresh tokens (SHA-256 stored), rotated within a family that never outlives family_expires_at.
CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id         UUID NOT NULL,
    grant_id          UUID NOT NULL REFERENCES oauth_grants(id),
    token_hash        BYTEA NOT NULL UNIQUE,
    parent_id         UUID REFERENCES oauth_refresh_tokens(id),
    status            TEXT NOT NULL CHECK (status IN ('active', 'rotated', 'revoked')),
    scopes            TEXT[] NOT NULL,
    auth_time         TIMESTAMPTZ NOT NULL,
    family_expires_at TIMESTAMPTZ NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    used_at           TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_oauth_refresh_family ON oauth_refresh_tokens(family_id);
CREATE INDEX IF NOT EXISTS idx_oauth_refresh_grant ON oauth_refresh_tokens(grant_id);
CREATE INDEX IF NOT EXISTS idx_oauth_refresh_parent ON oauth_refresh_tokens(parent_id);
