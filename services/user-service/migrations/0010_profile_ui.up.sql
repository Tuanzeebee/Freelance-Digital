-- Extend the existing profile/gate records; reviews, portfolios and audit history already exist.
ALTER TABLE profiles
 ADD COLUMN location TEXT NOT NULL DEFAULT '' CHECK(char_length(location)<=120),
 ADD COLUMN timezone TEXT NOT NULL DEFAULT '',
 ADD COLUMN contact_email TEXT NOT NULL DEFAULT '' CHECK(char_length(contact_email)<=254),
 ADD COLUMN github TEXT NOT NULL DEFAULT '' CHECK(char_length(github)<=100),
 ADD COLUMN twitter TEXT NOT NULL DEFAULT '' CHECK(char_length(twitter)<=100),
 ADD COLUMN telegram TEXT NOT NULL DEFAULT '' CHECK(char_length(telegram)<=100),
 ADD COLUMN portfolio_url TEXT NOT NULL DEFAULT '' CHECK(char_length(portfolio_url)<=2000);
ALTER TABLE review_eligibility
 ADD COLUMN currency TEXT CHECK(currency IN ('VND','AVAX_WEI')),
 ADD COLUMN amount NUMERIC(78,0) CHECK(amount>=0),
 ADD COLUMN seller_net NUMERIC(78,0) CHECK(seller_net>=0);
-- Backfill the local event projection only when the source service schema is present.
DO $$ BEGIN
 IF to_regclass('escrow.orders') IS NOT NULL THEN
  UPDATE review_eligibility e SET currency=o.currency,amount=o.amount,seller_net=o.seller_net
  FROM escrow.orders o WHERE o.id=e.escrow_id AND o.status='COMPLETED';
 END IF;
END $$;
CREATE INDEX idx_profile_audit_history ON audit_logs(account_id,created_at DESC,id DESC)
 WHERE action LIKE 'PROFILE_%';
-- Reuse the audit log for durable portfolio history, including ownership that later leaves.
CREATE FUNCTION audit_profile_portfolio() RETURNS trigger AS $$
DECLARE r portfolio_items; act text;
BEGIN
 IF TG_OP='DELETE' THEN r:=OLD;act:='PROFILE_PORTFOLIO_REMOVED';
 ELSE r:=NEW;act:='PROFILE_PORTFOLIO_ADDED'; END IF;
 INSERT INTO audit_logs(account_id,action,resource_type,resource_id,metadata,tx_hash,created_at)
 VALUES(r.profile_id,act,'portfolio',r.id::text,
 jsonb_build_object('kind',r.kind,'title',r.title,'token_id',r.token_id,'chain_id',r.chain_id),r.tx_hash,
 CASE WHEN TG_OP='DELETE' THEN now() ELSE COALESCE(r.occurred_at,now()) END);
 RETURN r;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER profile_portfolio_history AFTER INSERT OR DELETE ON portfolio_items
 FOR EACH ROW EXECUTE FUNCTION audit_profile_portfolio();
INSERT INTO audit_logs(account_id,action,resource_type,resource_id,metadata,tx_hash,created_at)
 SELECT profile_id,'PROFILE_PORTFOLIO_ADDED','portfolio',id::text,
 jsonb_build_object('kind',kind,'title',title,'token_id',token_id,'chain_id',chain_id),tx_hash,COALESCE(occurred_at,now()) FROM portfolio_items;
CREATE FUNCTION audit_profile_edit() RETURNS trigger AS $$
BEGIN
 IF (to_jsonb(NEW)-ARRAY['rating_avg','rating_count','updated_at']) IS DISTINCT FROM
    (to_jsonb(OLD)-ARRAY['rating_avg','rating_count','updated_at']) THEN
  INSERT INTO audit_logs(account_id,action,resource_type,resource_id) VALUES(NEW.id,'PROFILE_UPDATED','profile',NEW.id::text);
 END IF;
 RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER profile_edit_history AFTER UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION audit_profile_edit();
