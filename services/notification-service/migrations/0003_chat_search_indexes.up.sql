-- Prefix search uses built-in SP-GiST text_ops; no extension/dependency is needed.
CREATE INDEX chat_accounts_username_search ON accounts USING spgist (lower(username) text_ops)
 WHERE deleted_at IS NULL AND is_active AND NOT is_banned;
CREATE INDEX chat_accounts_display_name_search ON accounts USING spgist (lower(display_name) text_ops)
 WHERE deleted_at IS NULL AND is_active AND NOT is_banned;
