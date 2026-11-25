package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Hash chain and anchoring (spec 2026-10-21-dot2 D13–D16). The anchoring half is dispute-service's
// repository/anchors.go with the schema and the leaf table changed.

// LockChaining serializes chain building across pods for the rest of the transaction: a subject's
// next seq is read and written under it.
func (t *Tx) LockChaining(ctx context.Context) error {
	if _, err := t.tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('job.chain_events'))`); err != nil {
		return fmt.Errorf("Tx.LockChaining: %w", err)
	}
	return nil
}

// ChainSource is one evidence row not in a chain yet. Payload is its JSON (times in UTC, bytes in hex).
type ChainSource struct {
	SubjectType string
	SubjectID   uuid.UUID
	Kind        string
	SourceKey   string
	At          time.Time
	Payload     []byte
}

// unchainedSQL lists, per append-only evidence table, rows whose source_key has no chain event yet,
// oldest first, at most $1 rows each.
// ponytail: each branch sorts its unchained rows (access_log has no index on at alone); add one if
// the chainer gets slow on a large log.
const unchainedSQL = `
(SELECT 'job', v.job_id, 'nda_version', 'nda_version:' || v.job_id || ':' || v.version, v.confirmed_at,
	jsonb_build_object('version', v.version, 'mode', v.mode, 'template', coalesce(v.template,''),
		'penalty_vnd', coalesce(v.penalty_vnd,0), 'hash', encode(v.hash,'hex'), 'created_by', v.created_by,
		'confirmed_at', to_char(v.confirmed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
		'confirmed_ip', coalesce(host(v.confirmed_ip),''), 'confirmed_user_agent', v.confirmed_user_agent,
		'confirmation', v.confirmation)::text
	FROM job.nda_versions v
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'nda_version:' || v.job_id || ':' || v.version)
	ORDER BY v.confirmed_at LIMIT $1)
UNION ALL
(SELECT 'job', a.job_id, 'nda_accepted', 'nda_accepted:' || a.job_id || ':' || a.account_id || ':' || encode(a.nda_hash,'hex'), a.accepted_at,
	jsonb_build_object('account_id', a.account_id, 'nda_hash', encode(a.nda_hash,'hex'),
		'accepted_at', to_char(a.accepted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
		'ip', coalesce(host(a.ip),''), 'user_agent', a.user_agent)::text
	FROM job.nda_acceptances a
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e
		WHERE e.source_key = 'nda_accepted:' || a.job_id || ':' || a.account_id || ':' || encode(a.nda_hash,'hex'))
	ORDER BY a.accepted_at LIMIT $1)
UNION ALL
(SELECT 'job', l.job_id, 'access', 'access:' || l.id, l.at,
	(jsonb_build_object('id', l.id, 'account_id', l.account_id, 'attachment_id', coalesce(l.attachment_id::text,''),
		'action', l.action, 'content_hash', coalesce(encode(l.content_hash,'hex'),''),
		'at', to_char(l.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'ip', coalesce(host(l.ip),''))
		-- a moderator's reason (0018) only when there is one, so older rows hash as they always did
		|| CASE WHEN l.reason_code IS NULL THEN '{}'::jsonb
			ELSE jsonb_build_object('reason_code', l.reason_code, 'reason_text', l.reason_text) END)::text
	FROM job.access_log l
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'access:' || l.id)
	ORDER BY l.at LIMIT $1)
UNION ALL
(SELECT 'contract', v.contract_id, 'contract_version', 'contract_version:' || v.contract_id || ':' || v.version, v.created_at,
	jsonb_build_object('version', v.version, 'contract_hash', encode(v.contract_hash,'hex'), 'created_by_role', v.created_by_role,
		'created_at', to_char(v.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text
	FROM job.contract_versions v
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'contract_version:' || v.contract_id || ':' || v.version)
	ORDER BY v.created_at LIMIT $1)
UNION ALL
(SELECT 'contract', s.contract_id, 'contract_signature', 'contract_signature:' || s.contract_id || ':' || s.version || ':' || s.role, s.signed_at,
	jsonb_build_object('version', s.version, 'contract_hash', encode(s.contract_hash,'hex'), 'account_id', s.account_id,
		'role', s.role, 'signed_at', to_char(s.signed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
		'ip', coalesce(host(s.ip),''), 'user_agent', s.user_agent)::text
	FROM job.contract_signatures s
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e
		WHERE e.source_key = 'contract_signature:' || s.contract_id || ':' || s.version || ':' || s.role)
	ORDER BY s.signed_at LIMIT $1)
UNION ALL
(SELECT 'contract', g.contract_id, 'contract_status', 'contract_status:' || g.id, g.at,
	jsonb_build_object('from', g.from_status, 'to', g.to_status, 'actor_role', g.actor_role, 'reason', g.reason,
		'at', to_char(g.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text
	FROM job.contract_status_log g
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'contract_status:' || g.id)
	ORDER BY g.at LIMIT $1)
UNION ALL
(SELECT 'contract', b.contract_id, 'board_event', 'board_event:' || b.id, b.at,
	jsonb_build_object('id', b.id, 'actor_id', b.actor_id, 'action', b.action, 'card_id', coalesce(b.card_id::text,''),
		'data', b.data, 'at', to_char(b.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text
	FROM job.board_events b
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'board_event:' || b.id)
	ORDER BY b.at LIMIT $1)
UNION ALL
(SELECT 'contract', n.contract_id, 'termination_note', 'termination_note:' || n.id, n.at,
	jsonb_build_object('id', n.id, 'kind', n.kind, 'role', n.role, 'account_id', n.account_id, 'reason_code', n.reason_code,
		'text', n.text, 'at', to_char(n.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text
	FROM job.contract_termination_notes n
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'termination_note:' || n.id)
	ORDER BY n.at LIMIT $1)
UNION ALL
(SELECT 'contract', p.contract_id, 'start_plan', 'start_plan:' || p.id, p.at,
	jsonb_build_object('id', p.id, 'account_id', p.account_id, 'start_date', to_char(p.start_date,'YYYY-MM-DD'),
		'note', p.note, 'at', to_char(p.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text
	FROM job.contract_start_plans p
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'start_plan:' || p.id)
	ORDER BY p.at LIMIT $1)
UNION ALL
(SELECT 'contract', u.contract_id, 'progress_update', 'progress_update:' || u.id, u.at,
	(jsonb_build_object('id', u.id, 'account_id', u.account_id, 'note', u.note,
		'expected_date', coalesce(to_char(u.expected_date,'YYYY-MM-DD'),''),
		'at', to_char(u.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
		|| CASE WHEN u.links = '[]'::jsonb THEN '{}'::jsonb ELSE jsonb_build_object('links', u.links) END)::text
	FROM job.contract_progress_updates u
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'progress_update:' || u.id)
	ORDER BY u.at LIMIT $1)
UNION ALL
(SELECT 'contract', r.contract_id, 'contract_reminder', 'contract_reminder:' || r.id, r.at,
	jsonb_build_object('id', r.id, 'kind', r.kind, 'level', r.level, 'milestone_seq', r.milestone_seq, 'anchor', r.anchor,
		'at', to_char(r.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text
	FROM job.contract_reminders r
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'contract_reminder:' || r.id)
	ORDER BY r.at LIMIT $1)
UNION ALL
(SELECT 'contract', d.contract_id, 'delivery', 'delivery:' || d.id, d.at,
	jsonb_build_object('id', d.id, 'account_id', d.account_id, 'milestone_seq', d.milestone_seq, 'version', d.version,
		'note', d.note, 'links', d.links, 'manifest_hash', encode(d.manifest_hash,'hex'),
		'at', to_char(d.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))::text
	FROM job.deliveries d
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'delivery:' || d.id)
	ORDER BY d.at LIMIT $1)
UNION ALL
(SELECT 'contract', v.contract_id, 'delivery_review', 'delivery_review:' || v.id, v.at,
	(jsonb_build_object('id', v.id, 'delivery_id', v.delivery_id, 'decision', v.decision, 'reason', v.reason,
		'account_id', coalesce(v.account_id::text,''), 'at', to_char(v.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
		-- contract-v2 refs only when set, so every older payload (and its hash) stays as it was
		|| CASE WHEN v.criteria_refs IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('criteria_refs', to_jsonb(v.criteria_refs)) END)::text
	FROM job.delivery_reviews v
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'delivery_review:' || v.id)
	ORDER BY v.at LIMIT $1)
UNION ALL
(SELECT 'contract', p.contract_id, 'milestone_payment', 'milestone_payment:' || p.id, p.at,
	(jsonb_build_object('id', p.id, 'milestone_seq', p.milestone_seq, 'kind', p.kind, 'account_id', p.account_id,
		'declaration_id', coalesce(p.declaration_id::text,''), 'method', coalesce(p.method,''), 'reference', coalesce(p.reference,''),
		'paid_on', coalesce(to_char(p.paid_on,'YYYY-MM-DD'),''), 'amount_vnd', coalesce(p.amount_vnd,0), 'note', p.note,
		'reason', coalesce(p.reason,''), 'at', to_char(p.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
		-- a proof image (0029) is chained by its hash; a row without one keeps its old payload
		|| CASE WHEN p.proof_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('proof_id', p.proof_id,
			'proof_sha256', (SELECT encode(a.content_hash,'hex') FROM job.attachments a WHERE a.id = p.proof_id)) END)::text
	FROM job.milestone_payments p
	WHERE NOT EXISTS (SELECT 1 FROM job.chain_events e WHERE e.source_key = 'milestone_payment:' || p.id)
	ORDER BY p.at LIMIT $1)`

// UnchainedSources returns evidence rows not in a chain yet, at most limitPerSource of each table.
func (t *Tx) UnchainedSources(ctx context.Context, limitPerSource int) ([]ChainSource, error) {
	rows, err := t.tx.Query(ctx, unchainedSQL, limitPerSource)
	if err != nil {
		return nil, fmt.Errorf("Tx.UnchainedSources: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (ChainSource, error) {
		var s ChainSource
		var payload string
		err := r.Scan(&s.SubjectType, &s.SubjectID, &s.Kind, &s.SourceKey, &s.At, &payload)
		s.Payload = []byte(payload)
		return s, err
	})
	if err != nil {
		return nil, fmt.Errorf("Tx.UnchainedSources: %w", err)
	}
	return out, nil
}

// ChainHead returns the last seq and event hash of a subject's chain (0, nil for an empty chain).
func (t *Tx) ChainHead(ctx context.Context, subjectType string, subjectID uuid.UUID) (int, []byte, error) {
	var seq int
	var hash []byte
	err := t.tx.QueryRow(ctx, `SELECT seq, event_hash FROM job.chain_events WHERE subject_type = $1 AND subject_id = $2
		ORDER BY seq DESC LIMIT 1`, subjectType, subjectID).Scan(&seq, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, nil
	}
	if err != nil {
		return 0, nil, fmt.Errorf("Tx.ChainHead: %w", err)
	}
	return seq, hash, nil
}

// InsertChainEvent appends one chain event.
func (t *Tx) InsertChainEvent(ctx context.Context, e *entity.ChainEvent) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.chain_events (id, subject_type, subject_id, seq, kind, source_key,
			payload_hash, prev_hash, event_hash, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
		e.ID, e.SubjectType, e.SubjectID, e.Seq, e.Kind, e.SourceKey, e.PayloadHash, e.PrevHash, e.EventHash, e.CreatedAt); err != nil {
		return fmt.Errorf("Tx.InsertChainEvent: %w", err)
	}
	return nil
}

// --- anchoring (dispute-service repository/anchors.go)

// LockAnchoring serializes batch creation across pods for the rest of the transaction (an event must
// land in exactly one batch).
func (t *Tx) LockAnchoring(ctx context.Context) error {
	if _, err := t.tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtext('job.anchor_batches'))`); err != nil {
		return fmt.Errorf("Tx.LockAnchoring: %w", err)
	}
	return nil
}

// Leaf is a chain event about to be anchored.
type Leaf struct {
	EventID   uuid.UUID
	EventHash []byte
}

// UnanchoredEvents returns committed chain events not in any batch yet, oldest first.
func (t *Tx) UnanchoredEvents(ctx context.Context, limit int) ([]Leaf, error) {
	rows, err := t.tx.Query(ctx, `SELECT e.id, e.event_hash FROM job.chain_events e
		WHERE NOT EXISTS (SELECT 1 FROM job.anchor_leaves l WHERE l.event_id = e.id)
		ORDER BY e.created_at, e.id LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("Tx.UnanchoredEvents: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Leaf, error) {
		var l Leaf
		return l, r.Scan(&l.EventID, &l.EventHash)
	})
	if err != nil {
		return nil, fmt.Errorf("Tx.UnanchoredEvents: %w", err)
	}
	return out, nil
}

// InsertAnchorBatch stores a batch and its leaves (leaf_index = position in eventIDs).
func (t *Tx) InsertAnchorBatch(ctx context.Context, b entity.AnchorBatch, eventIDs []uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.anchor_batches (id, merkle_root, leaf_count, requested_at, created_at)
		VALUES ($1,$2,$3,$4,$4)`, b.ID, b.MerkleRoot, b.LeafCount, b.RequestedAt); err != nil {
		return fmt.Errorf("Tx.InsertAnchorBatch: %w", err)
	}
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.anchor_leaves (event_id, batch_id, leaf_index)
		SELECT e, $1, i - 1 FROM unnest($2::uuid[]) WITH ORDINALITY AS t(e, i)`, b.ID, eventIDs); err != nil {
		return fmt.Errorf("Tx.InsertAnchorBatch: leaves: %w", err)
	}
	return nil
}

const batchColumns = `id, merkle_root, leaf_count, status, attempts, requested_at, coalesce(last_error,''),
	coalesce(chain_id,0), coalesce(tx_hash,''), coalesce(block_number,0), coalesce(anchored_by,''), anchored_at`

func scanBatch(row pgx.Row) (entity.AnchorBatch, error) {
	var b entity.AnchorBatch
	err := row.Scan(&b.ID, &b.MerkleRoot, &b.LeafCount, &b.Status, &b.Attempts, &b.RequestedAt, &b.LastError,
		&b.ChainID, &b.TxHash, &b.BlockNumber, &b.AnchoredBy, &b.AnchoredAt)
	return b, err
}

// StaleAnchorBatches returns batches not anchored whose last request is older than before (lost
// message, RPC down, failed tx).
func (s *Store) StaleAnchorBatches(ctx context.Context, before time.Time, limit int) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT id FROM job.anchor_batches
		WHERE status <> 'ANCHORED' AND requested_at < $1 ORDER BY requested_at LIMIT $2`, before, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.StaleAnchorBatches: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Store.StaleAnchorBatches: %w", err)
	}
	return ids, nil
}

// RerequestAnchorBatch marks a batch requested again (ErrNotFound when it was anchored meanwhile).
func (t *Tx) RerequestAnchorBatch(ctx context.Context, id uuid.UUID, now time.Time) (entity.AnchorBatch, error) {
	b, err := scanBatch(t.tx.QueryRow(ctx, `UPDATE job.anchor_batches SET status = 'PENDING', attempts = attempts + 1,
		requested_at = $2 WHERE id = $1 AND status <> 'ANCHORED' RETURNING `+batchColumns, id, now))
	if errors.Is(err, pgx.ErrNoRows) {
		return b, fmt.Errorf("Tx.RerequestAnchorBatch: %w", ErrNotFound)
	}
	if err != nil {
		return b, fmt.Errorf("Tx.RerequestAnchorBatch: %w", err)
	}
	return b, nil
}

// MarkAnchored records the confirmed tx once; false when the batch is unknown (another service's),
// already anchored, or the root does not match.
func (s *Store) MarkAnchored(ctx context.Context, b entity.AnchorBatch) (bool, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE job.anchor_batches SET status = 'ANCHORED', chain_id = $3, tx_hash = $4,
			block_number = $5, anchored_by = $6, anchored_at = $7, last_error = NULL
		WHERE id = $1 AND merkle_root = $2 AND status <> 'ANCHORED'`,
		b.ID, b.MerkleRoot, b.ChainID, b.TxHash, b.BlockNumber, b.AnchoredBy, b.AnchoredAt)
	if err != nil {
		return false, fmt.Errorf("Store.MarkAnchored: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// MarkAnchorFailed records why a pending batch was not anchored; false when the batch is not ours or
// no longer pending.
func (s *Store) MarkAnchorFailed(ctx context.Context, id uuid.UUID, reason string) (bool, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE job.anchor_batches SET status = 'FAILED', last_error = $2
		WHERE id = $1 AND status = 'PENDING'`, id, reason)
	if err != nil {
		return false, fmt.Errorf("Store.MarkAnchorFailed: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// ProofRow is one chain event with the batch it was anchored in (nil if not yet).
type ProofRow struct {
	Event     entity.ChainEvent
	Batch     *entity.AnchorBatch
	LeafIndex int
}

// SubjectProof returns one subject's chain events in seq order with their batches.
func (s *Store) SubjectProof(ctx context.Context, subjectType string, subjectID uuid.UUID) ([]ProofRow, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT e.id, e.subject_type, e.subject_id, e.seq, e.kind, e.source_key, e.payload_hash, e.prev_hash, e.event_hash, e.created_at,
			l.leaf_index, b.id, b.merkle_root, b.leaf_count, b.status, b.attempts, b.requested_at, coalesce(b.last_error,''),
			coalesce(b.chain_id,0), coalesce(b.tx_hash,''), coalesce(b.block_number,0), coalesce(b.anchored_by,''), b.anchored_at
		FROM job.chain_events e
		LEFT JOIN job.anchor_leaves l ON l.event_id = e.id
		LEFT JOIN job.anchor_batches b ON b.id = l.batch_id
		WHERE e.subject_type = $1 AND e.subject_id = $2 ORDER BY e.seq`, subjectType, subjectID)
	if err != nil {
		return nil, fmt.Errorf("Store.SubjectProof: %w", err)
	}
	defer rows.Close()
	var out []ProofRow
	for rows.Next() {
		var r ProofRow
		var leaf *int
		var bid *uuid.UUID
		var status, lastErr, txHash, by *string
		var root []byte
		var count, attempts *int
		var requested, anchored *time.Time
		var chain, block *int64
		e := &r.Event
		if err := rows.Scan(&e.ID, &e.SubjectType, &e.SubjectID, &e.Seq, &e.Kind, &e.SourceKey, &e.PayloadHash, &e.PrevHash,
			&e.EventHash, &e.CreatedAt,
			&leaf, &bid, &root, &count, &status, &attempts, &requested, &lastErr, &chain, &txHash, &block, &by, &anchored); err != nil {
			return nil, fmt.Errorf("Store.SubjectProof: %w", err)
		}
		if bid != nil {
			r.Batch = &entity.AnchorBatch{ID: *bid, MerkleRoot: root, LeafCount: *count, Status: *status, Attempts: *attempts,
				RequestedAt: *requested, LastError: *lastErr, ChainID: *chain, TxHash: *txHash, BlockNumber: *block,
				AnchoredBy: *by, AnchoredAt: anchored}
			r.LeafIndex = *leaf
		}
		out = append(out, r)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Store.SubjectProof: %w", err)
	}
	return out, nil
}

// BatchLeafHashes returns a batch's event hashes in leaf order.
func (s *Store) BatchLeafHashes(ctx context.Context, batchID uuid.UUID) ([][]byte, error) {
	rows, err := s.pool.Query(ctx, `SELECT e.event_hash FROM job.anchor_leaves l
		JOIN job.chain_events e ON e.id = l.event_id WHERE l.batch_id = $1 ORDER BY l.leaf_index`, batchID)
	if err != nil {
		return nil, fmt.Errorf("Store.BatchLeafHashes: %w", err)
	}
	hs, err := pgx.CollectRows(rows, pgx.RowTo[[]byte])
	if err != nil {
		return nil, fmt.Errorf("Store.BatchLeafHashes: %w", err)
	}
	return hs, nil
}
