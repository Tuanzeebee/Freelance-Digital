DROP INDEX IF EXISTS chat_accounts_words;
CREATE INDEX chat_accounts_words ON accounts USING gin
 (to_tsvector('simple',chat.normalized_search(username||' '||COALESCE(display_name,''))))
 WHERE deleted_at IS NULL AND is_active AND NOT is_banned;
