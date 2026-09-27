INSERT INTO assets (id, owner_id, content_hash, title, status, version, size_bytes, file_count,
  seller_wallet, description, category, asset_type, tags, license, price_vnd, price_avax_wei,
  sale_status, listed_at, registered_at, onchain_asset_id, created_at, updated_at)
SELECT gen_random_uuid(), gen_random_uuid(), encode(sha256(('seed' || i)::bytea), 'hex'),
  (ARRAY['React','Vue','Flutter','Next.js','Laravel','Django','Svelte','Tailwind'])[1 + i % 8] || ' ' ||
  (ARRAY['dashboard','landing page','admin kit','shop','portfolio','api starter'])[1 + i % 6] || ' #' || i,
  'REGISTERED', 1, 1000 + i, 10, '0x' || lpad(to_hex(i), 40, '0'), 'Seeded template number ' || i,
  (ARRAY['web-app','dashboard-admin','landing-page','ecommerce','mobile-app','api-backend','ui-kit','other'])[1 + i % 8],
  (ARRAY['source_code','template_web','mobile_app','workflow'])[1 + i % 4],
  ARRAY['seed', 'tag' || (i % 20)], 'personal',
  50000 + (i * 7919) % 5000000, (1000000000000000 + (i * 7919) % 1000000000000000)::numeric,
  'LISTED', NOW() - ((i % 5000) || ' minutes')::interval, NOW(), '0x' || encode(sha256(('oc' || i)::bytea), 'hex'),
  NOW(), NOW()
FROM generate_series(1, 10000) AS i;
ANALYZE assets;
