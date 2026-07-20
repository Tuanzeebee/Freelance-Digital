-- Module 02 Profile & Portfolio (Phase 1) — 02_PROFILE_PORTFOLIO.md §2,
-- adapted by CP0 decision D0: profile lives in user-service's DB (schema
-- public), profiles.id = accounts.id (1-1) with a real FK, and the profile row
-- is created in the SAME transaction as the account instead of via an
-- auth.account.registered consumer.

CREATE EXTENSION IF NOT EXISTS citext;

-- ================================================================
-- 1. PROFILES (profile-1, profile-2, profile-4)
-- ================================================================

CREATE TABLE IF NOT EXISTS profiles (
    id               UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
    username         CITEXT UNIQUE NOT NULL,
    -- D5: the default username may be changed exactly once, then is immutable.
    username_changed BOOLEAN NOT NULL DEFAULT FALSE,
    display_name     TEXT,
    avatar_url       TEXT,                      -- object-storage key, not a full URL
    cover_url        TEXT,
    bio              TEXT CHECK (char_length(bio) <= 1000),
    headline         TEXT CHECK (char_length(headline) <= 160),
    country          TEXT,                      -- ISO 3166-1 alpha-2
    languages        TEXT[] NOT NULL DEFAULT '{}',
    hourly_rate      NUMERIC(12,2),             -- D2: stored in USD; conversion is a client concern
    rate_currency    TEXT NOT NULL DEFAULT 'USD',
    availability     TEXT CHECK (availability IN ('available','busy','not_available')),
    email_verified   BOOLEAN NOT NULL DEFAULT FALSE,  -- denormalized from accounts.email_verified_at
    kyc_status       TEXT NOT NULL DEFAULT 'none'
                     CHECK (kyc_status IN ('none','pending','approved','rejected')),
    visibility       TEXT NOT NULL DEFAULT 'public'
                     CHECK (visibility IN ('public','unlisted','private')),
    -- rating rollup, denormalized from reviews inside the same transaction (§4.3)
    rating_avg       NUMERIC(3,2) NOT NULL DEFAULT 0,
    rating_count     INTEGER NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profiles_rating
    ON profiles(rating_avg DESC) WHERE visibility = 'public';

-- Backfill: every pre-existing account gets a profile row (DoD: no account
-- without a profile). Accounts created before this migration may lack a
-- username (wallet-only) — those get the spec §4.1 default handle. The LAST
-- 8 hex chars are used, not the first: ids are uuid v7, whose leading bits
-- are a timestamp shared by every account created in the same ~65s window.
INSERT INTO profiles (id, username, display_name, avatar_url, bio, email_verified, created_at, updated_at)
SELECT id,
       COALESCE(NULLIF(LOWER(username), ''), 'user-' || RIGHT(REPLACE(id::text, '-', ''), 8)),
       display_name, avatar_url, bio,
       email_verified_at IS NOT NULL,
       created_at, NOW()
FROM accounts
ON CONFLICT (id) DO NOTHING;

-- ================================================================
-- 2. SKILLS catalog + PROFILE_SKILLS (profile-5)
-- ================================================================

CREATE TABLE IF NOT EXISTS skills (
    id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug      TEXT UNIQUE NOT NULL,
    name      TEXT NOT NULL,
    category  TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS profile_skills (
    profile_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    skill_id   UUID NOT NULL REFERENCES skills(id),
    level      TEXT CHECK (level IN ('beginner','intermediate','expert')),
    years      SMALLINT CHECK (years BETWEEN 0 AND 50),
    PRIMARY KEY (profile_id, skill_id)
);

-- reverse lookup for AI matching (ListSkills by skill)
CREATE INDEX IF NOT EXISTS idx_profile_skills_skill ON profile_skills(skill_id);

-- Seed catalog (admin-managed; users may only pick from it — no free text).
INSERT INTO skills (slug, name, category) VALUES
    ('react',            'React',              'frontend'),
    ('nextjs',           'Next.js',            'frontend'),
    ('vue',              'Vue.js',             'frontend'),
    ('angular',          'Angular',            'frontend'),
    ('tailwindcss',      'TailwindCSS',        'frontend'),
    ('golang',           'Go',                 'backend'),
    ('nodejs',           'Node.js',            'backend'),
    ('python',           'Python',             'backend'),
    ('java',             'Java',               'backend'),
    ('postgresql',       'PostgreSQL',         'backend'),
    ('solidity',         'Solidity',           'blockchain'),
    ('smart-contract-audit', 'Smart Contract Audit', 'blockchain'),
    ('web3-integration', 'Web3 Integration',   'blockchain'),
    ('hardhat',          'Hardhat',            'blockchain'),
    ('flutter',          'Flutter',            'mobile'),
    ('react-native',     'React Native',       'mobile'),
    ('kotlin',           'Kotlin',             'mobile'),
    ('swift',            'Swift',              'mobile'),
    ('ui-ux',            'UI/UX Design',       'design'),
    ('figma',            'Figma',              'design'),
    ('graphic-design',   'Graphic Design',     'design'),
    ('motion-design',    'Motion Design',      'design'),
    ('machine-learning', 'Machine Learning',   'data-ai'),
    ('data-engineering', 'Data Engineering',   'data-ai'),
    ('content-writing',  'Content Writing',    'content'),
    ('seo',              'SEO',                'content')
ON CONFLICT (slug) DO NOTHING;

-- ================================================================
-- 3. REVIEWS + REVIEW_ELIGIBILITY (profile-7)
-- ================================================================

CREATE TABLE IF NOT EXISTS reviews (
    id               UUID PRIMARY KEY,
    escrow_id        UUID NOT NULL,              -- escrow-service id; gate lives in review_eligibility
    reviewer_id      UUID NOT NULL REFERENCES accounts(id),
    reviewee_id      UUID NOT NULL REFERENCES accounts(id),
    role_of_reviewer TEXT NOT NULL CHECK (role_of_reviewer IN ('buyer','seller')),
    rating           SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment          TEXT CHECK (char_length(comment) <= 2000),
    is_hidden        BOOLEAN NOT NULL DEFAULT FALSE,   -- moderation (D4)
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (escrow_id, reviewer_id)               -- one review per side per escrow
);

CREATE INDEX IF NOT EXISTS idx_reviews_reviewee ON reviews(reviewee_id) WHERE is_hidden = FALSE;
CREATE INDEX IF NOT EXISTS idx_reviews_reviewer ON reviews(reviewer_id);

-- Gate table written ONLY by the escrow.completed consumer; POST /reviews
-- checks this and nothing the client sends (§4.4).
CREATE TABLE IF NOT EXISTS review_eligibility (
    escrow_id       UUID PRIMARY KEY,
    buyer_id        UUID NOT NULL REFERENCES accounts(id),
    seller_id       UUID NOT NULL REFERENCES accounts(id),
    completed_at    TIMESTAMPTZ NOT NULL,
    buyer_reviewed  BOOLEAN NOT NULL DEFAULT FALSE,
    seller_reviewed BOOLEAN NOT NULL DEFAULT FALSE,
    review_deadline TIMESTAMPTZ NOT NULL          -- completed_at + REVIEW_WINDOW (D3: 14d)
);

CREATE INDEX IF NOT EXISTS idx_review_elig_buyer  ON review_eligibility(buyer_id);
CREATE INDEX IF NOT EXISTS idx_review_elig_seller ON review_eligibility(seller_id);

-- ================================================================
-- 4. PORTFOLIO_ITEMS (profile-3) — materialized by event consumers/indexer,
--    NEVER by an RPC call in the request path (§6.1)
-- ================================================================

CREATE TABLE IF NOT EXISTS portfolio_items (
    id            UUID PRIMARY KEY,
    profile_id    UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    kind          TEXT NOT NULL CHECK (kind IN ('nft_owned','asset_sold','asset_listed')),
    asset_id      UUID,
    nft_contract  TEXT,
    token_id      TEXT,
    title         TEXT,
    thumbnail_url TEXT,
    tx_hash       TEXT,
    chain_id      BIGINT,                         -- D1: 43113 Fuji / 43114 Avalanche mainnet
    occurred_at   TIMESTAMPTZ,                    -- block time
    metadata      JSONB NOT NULL DEFAULT '{}'
);

-- DEVIATION from spec §2.5 (single UNIQUE(profile_id, kind, nft_contract,
-- token_id)): with NULL nft_contract that constraint never fires for asset
-- rows, so idempotency is split into two partial unique indexes — one for
-- on-chain NFTs, one for platform assets (integration test 16 relies on this).
CREATE UNIQUE INDEX IF NOT EXISTS uq_portfolio_nft
    ON portfolio_items(profile_id, kind, nft_contract, token_id)
    WHERE nft_contract IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_portfolio_asset
    ON portfolio_items(profile_id, kind, asset_id)
    WHERE asset_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_portfolio_profile ON portfolio_items(profile_id, occurred_at DESC);

-- ================================================================
-- 5. KYC_SUBMISSIONS (profile-6) — most sensitive PII in the system.
--    Images live in a separate private encrypted bucket; only storage keys
--    are stored here, originals are deleted after review (§6.4).
-- ================================================================

CREATE TABLE IF NOT EXISTS kyc_submissions (
    id             UUID PRIMARY KEY,
    profile_id     UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
    doc_type       TEXT NOT NULL CHECK (doc_type IN ('cccd','cmnd','passport')),
    front_key      TEXT NOT NULL,
    back_key       TEXT,
    selfie_key     TEXT,
    ocr_result     JSONB,                        -- redacted before ever reaching a client
    ocr_confidence NUMERIC(4,3),
    status         TEXT NOT NULL DEFAULT 'pending'
                   CHECK (status IN ('pending','ai_passed','ai_flagged','approved','rejected')),
    reviewed_by    UUID REFERENCES accounts(id),
    reject_reason  TEXT,
    submitted_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_kyc_profile ON kyc_submissions(profile_id, submitted_at DESC);
