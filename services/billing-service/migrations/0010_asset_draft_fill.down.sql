-- Keep the action when generations already reference it (their FK would block the delete anyway).
DELETE FROM billing.ai_actions a
WHERE a.code = 'asset_draft_fill'
  AND NOT EXISTS (SELECT 1 FROM billing.ai_generations g WHERE g.action = a.code);
