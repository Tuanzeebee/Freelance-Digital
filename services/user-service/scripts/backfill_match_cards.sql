-- Emit one profile.match_card per profile into auth_outbox (relayed to
-- fdasmart.events by the outbox worker; ai-service rebuilds its freelancer
-- index from them). Run via `make matching-backfill`.
--
-- Every profile gets a card, so stale cards flip to active=false. Re-running
-- is safe: it only appends fresh cards, and the consumer upserts by account_id.
-- active mirrors the Go matchCard() plus account state the Go path cannot see:
-- public profile AND live account AND an active FREELANCER/BOTH role.
-- avatar_url is accounts.avatar_url, the mirror of the public md.jpg URL that
-- UpdateOwn/UploadAvatar keep in step (never profiles.avatar_url, a storage key).
INSERT INTO auth_outbox (id, routing_key, payload)
SELECT gen_random_uuid(),
       'profile.match_card',
       jsonb_build_object(
           'account_id',   p.id,
           'username',     p.username::text,
           'display_name', COALESCE(p.display_name, ''),
           'avatar_url',   COALESCE(a.avatar_url, ''),
           'headline',     COALESCE(p.headline, ''),
           'bio',          COALESCE(p.bio, ''),
           'skills',       sk.names,
           'rating',       p.rating_avg::float8,
           'rating_count', p.rating_count,
           'active',       p.visibility = 'public'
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
                           ),
           'at',           NOW()
       )
FROM profiles p
JOIN accounts a ON a.id = p.id
LEFT JOIN LATERAL (
    SELECT COALESCE(array_agg(s.name ORDER BY s.name), '{}') AS names
    FROM profile_skills ps
    JOIN skills s ON s.id = ps.skill_id
    WHERE ps.profile_id = p.id
) sk ON TRUE;
