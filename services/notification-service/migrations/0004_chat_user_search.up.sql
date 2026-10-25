-- Word/prefix name search, including Vietnamese names typed without accents. No extension required.
CREATE FUNCTION chat.normalized_search(text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT translate(lower(COALESCE($1,'')),
 'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ',
 repeat('a',17)||repeat('e',11)||repeat('i',5)||repeat('o',17)||repeat('u',11)||repeat('y',5)||'d')
$$;
CREATE INDEX chat_accounts_words ON accounts USING gin
 (to_tsvector('simple',chat.normalized_search(username||' '||COALESCE(display_name,''))))
 WHERE deleted_at IS NULL AND is_active AND NOT is_banned;
CREATE INDEX chat_wallet_address_search ON account_wallets USING spgist(lower(wallet_address) text_ops);
