DELETE FROM role_permissions WHERE permission_id IN (SELECT id FROM permissions WHERE code = 'SKILL_CATALOG_MANAGE_ALL');
DELETE FROM permissions WHERE code = 'SKILL_CATALOG_MANAGE_ALL';
DELETE FROM functions WHERE code = 'SKILL_REVIEW';

DROP VIEW IF EXISTS admin_read.skill_proposals;

-- Without a status column every row would read as approved: drop what was never approved.
DELETE FROM profile_skills WHERE skill_id IN (SELECT id FROM skills WHERE status <> 'approved');
UPDATE skills SET merged_into = NULL;
DELETE FROM skills WHERE status <> 'approved';

DROP INDEX IF EXISTS idx_skills_merged_into;
DROP INDEX IF EXISTS idx_skills_reviewed_by;
DROP INDEX IF EXISTS idx_skills_proposed_by;
DROP INDEX IF EXISTS idx_skills_status_proposed;
ALTER TABLE skills
    DROP COLUMN IF EXISTS merged_into,
    DROP COLUMN IF EXISTS reviewed_at,
    DROP COLUMN IF EXISTS reviewed_by,
    DROP COLUMN IF EXISTS proposed_at,
    DROP COLUMN IF EXISTS proposed_by,
    DROP COLUMN IF EXISTS status;
