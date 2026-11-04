-- Accounts created by email have no username until onboarding. username||' '||display_name was
-- then NULL, so such people could not be found by name. Same index, NULL-safe expression.
DROP INDEX IF EXISTS chat_accounts_words;
CREATE INDEX chat_accounts_words ON accounts USING gin
 (to_tsvector('simple',chat.normalized_search(COALESCE(username,'')||' '||COALESCE(display_name,''))))
 WHERE deleted_at IS NULL AND is_active AND NOT is_banned;
