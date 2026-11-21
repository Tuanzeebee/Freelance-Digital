UPDATE billing.ai_actions SET enabled = TRUE WHERE code = 'job_smart_assist';
DELETE FROM billing.ai_actions a
WHERE a.code IN ('job_suggest_deliverables', 'job_suggest_skills')
  AND NOT EXISTS (SELECT 1 FROM billing.ai_generations g WHERE g.action = a.code);
