-- Emit one profile.match_card per profile into auth_outbox (relayed to
-- fdasmart.events by the outbox worker; ai-service rebuilds its freelancer
-- index from them). Run via `make matching-backfill`.
--
-- Every profile gets a card, so stale cards flip to active=false. Re-running
-- is safe: it only appends fresh cards, and the consumer upserts by account_id.
-- active mirrors the Go matchCard() plus account state the Go path cannot see:
-- public profile AND live account AND an active FREELANCER/BOTH role.
-- Inactive cards carry identity only (same keys as active ones, personal fields
-- blank) so private/unlisted/suspended profiles never reach the index.
-- avatar_url is accounts.avatar_url, the mirror of the public md.jpg URL that
-- UpdateOwn/UploadAvatar keep in step (never profiles.avatar_url, a storage key).
INSERT INTO auth_outbox (id, routing_key, payload)
SELECT gen_random_uuid(),
       'profile.match_card',
       jsonb_build_object(
           'account_id',   c.id,
           'username',     c.username,
           'display_name', CASE WHEN c.active THEN c.display_name ELSE '' END,
           'avatar_url',   CASE WHEN c.active THEN c.avatar_url ELSE '' END,
           'headline',     CASE WHEN c.active THEN c.headline ELSE '' END,
           'bio',          CASE WHEN c.active THEN c.bio ELSE '' END,
           'skills',       CASE WHEN c.active THEN sk.names ELSE '{}'::text[] END,
           'rating',       CASE WHEN c.active THEN c.rating ELSE 0 END,
           'rating_count', CASE WHEN c.active THEN c.rating_count ELSE 0 END,
           'active',       c.active,
           'at',           NOW()
       )
FROM (
    SELECT p.id,
           p.username::text                  AS username,
           COALESCE(p.display_name, '')      AS display_name,
           COALESCE(a.avatar_url, '')        AS avatar_url,
           COALESCE(p.headline, '')          AS headline,
           COALESCE(p.bio, '')               AS bio,
           p.rating_avg::float8              AS rating,
           p.rating_count                    AS rating_count,
           p.visibility = 'public'
               AND a.status = 'active'
               AND a.deleted_at IS NULL
               AND EXISTS (
                   SELECT 1
                   FROM account_roles ar
                   JOIN roles r ON r.id = ar.role_id
                   WHERE ar.account_id = p.id
                     AND ar.is_active
                     AND (ar.expires_at IS NULL OR ar.expires_at > NOW())
                     AND r.is_active
                     AND r.code IN ('FREELANCER', 'BOTH')
               )                             AS active
    FROM profiles p
    JOIN accounts a ON a.id = p.id
) c
LEFT JOIN LATERAL (
    SELECT COALESCE(array_agg(s.name ORDER BY s.name), '{}') AS names
    FROM profile_skills ps
    JOIN skills s ON s.id = ps.skill_id
    WHERE ps.profile_id = c.id
) sk ON TRUE;
