ALTER TABLE accounts ADD COLUMN onboarding_completed_at timestamptz;
-- Accounts that exist before this release are past their first sign-in.
UPDATE accounts SET onboarding_completed_at = created_at;

-- Answers of the first-sign-in survey; a row exists only when someone submitted it.
CREATE TABLE account_onboarding (
    account_id   uuid PRIMARY KEY REFERENCES accounts(id),
    persona      text NOT NULL CHECK (persona IN ('client','freelancer','creator','enterprise')),
    source       text NOT NULL CHECK (source IN ('youtube','tiktok','facebook_x','google','friend_referral','tech_news','other')),
    domains      text[] NOT NULL CHECK (cardinality(domains) BETWEEN 1 AND 12),
    primary_goal text NOT NULL CHECK (primary_goal IN ('smart_escrow','ai_matching','nft_copyright','instant_payout')),
    created_at   timestamptz NOT NULL DEFAULT now()
);
