-- Skill proposals (ADR-049, spec 2026-11-16-skill-proposals): a freelancer may add a skill missing
-- from the catalog. It is a skills row with status 'pending' until an admin approves, merges or
-- rejects it. Matching and public reads use only 'approved' rows; existing rows are approved.
ALTER TABLE skills
    ADD COLUMN status      TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'pending', 'rejected')),
    ADD COLUMN proposed_by UUID REFERENCES accounts(id),
    ADD COLUMN proposed_at TIMESTAMPTZ,
    ADD COLUMN reviewed_by UUID REFERENCES accounts(id),
    ADD COLUMN reviewed_at TIMESTAMPTZ,
    ADD COLUMN merged_into UUID REFERENCES skills(id);

CREATE INDEX IF NOT EXISTS idx_skills_status_proposed ON skills (status, proposed_at);
CREATE INDEX IF NOT EXISTS idx_skills_proposed_by ON skills (proposed_by);
CREATE INDEX IF NOT EXISTS idx_skills_reviewed_by ON skills (reviewed_by);
CREATE INDEX IF NOT EXISTS idx_skills_merged_into ON skills (merged_into);

-- ADR-036: the admin query engine reads proposals through admin_read only.
CREATE OR REPLACE VIEW admin_read.skill_proposals AS
SELECT s.id, s.name, s.slug, s.category, s.status, s.proposed_by, s.proposed_at,
       s.reviewed_by, s.reviewed_at, s.merged_into,
       (SELECT count(*) FROM profile_skills ps WHERE ps.skill_id = s.id) AS used_by
  FROM skills s
 WHERE s.proposed_by IS NOT NULL;
GRANT SELECT ON admin_read.skill_proposals TO admin_reader;

-- RBAC: same shape as KYC_REVIEW (0014).
INSERT INTO functions (module_id, code, name, http_method, api_path)
SELECT id, 'SKILL_REVIEW', 'Duyệt danh mục kỹ năng', 'POST', '/api/v1/admin/skills/:id/review'
  FROM modules WHERE code = 'ADMIN'
ON CONFLICT (code) DO NOTHING;

INSERT INTO permissions (function_id, code, name, scope)
SELECT id, 'SKILL_CATALOG_MANAGE_ALL', 'Duyệt danh mục kỹ năng', 'ALL'
  FROM functions WHERE code = 'SKILL_REVIEW'
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT r.id, p.id
  FROM roles r JOIN permissions p ON p.code = 'SKILL_CATALOG_MANAGE_ALL'
 WHERE r.code IN ('ADMIN', 'SUPER_ADMIN')
ON CONFLICT DO NOTHING;
