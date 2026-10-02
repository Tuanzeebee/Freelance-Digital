-- Decisions may already reference v1-draft: only removable on an empty DB.
DELETE FROM dispute.policy_versions WHERE version = 'v1-draft';
