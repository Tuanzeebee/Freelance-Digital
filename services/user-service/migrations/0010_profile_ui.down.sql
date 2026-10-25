DROP TRIGGER profile_edit_history ON profiles;
DROP FUNCTION audit_profile_edit();
DROP TRIGGER profile_portfolio_history ON portfolio_items;
DROP FUNCTION audit_profile_portfolio();
DROP INDEX idx_profile_audit_history;
ALTER TABLE review_eligibility DROP COLUMN seller_net,DROP COLUMN amount,DROP COLUMN currency;
ALTER TABLE profiles DROP COLUMN location,DROP COLUMN timezone,DROP COLUMN contact_email,DROP COLUMN github,DROP COLUMN twitter,DROP COLUMN telegram,DROP COLUMN portfolio_url;
