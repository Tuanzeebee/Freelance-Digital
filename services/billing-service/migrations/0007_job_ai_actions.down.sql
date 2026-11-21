-- Keep an action that generations already reference (their FK would block the delete anyway).
DELETE FROM billing.ai_actions a
WHERE a.code IN ('job_smart_assist', 'job_import')
  AND NOT EXISTS (SELECT 1 FROM billing.ai_generations g WHERE g.action = a.code);
