-- Rollback Module 02 Phase 1. citext is left installed — other schemas may
-- depend on the extension.

DROP TABLE IF EXISTS kyc_submissions;
DROP TABLE IF EXISTS portfolio_items;
DROP TABLE IF EXISTS review_eligibility;
DROP TABLE IF EXISTS reviews;
DROP TABLE IF EXISTS profile_skills;
DROP TABLE IF EXISTS skills;
DROP TABLE IF EXISTS profiles;
