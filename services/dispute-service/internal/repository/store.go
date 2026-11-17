// Package repository is dispute-service's only Postgres access (schema
// dispute). Hand-written pgx like escrow-service: money is NUMERIC(78,0) and
// crosses the boundary as text into math/big.
package repository

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

// ErrNotFound is returned when a row does not exist.
var ErrNotFound = errors.New("not found")

// ErrDuplicate is returned when a unique index rejects a row (e.g. a second
// open dispute for one order).
var ErrDuplicate = errors.New("duplicate")

// Store opens transactions and serves non-transactional reads.
type Store struct {
	pool *pgxpool.Pool
}

// NewStore returns a Store.
func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// InTx runs fn inside one DB transaction; any error rolls everything back
// (case, events, decisions, outbox commit together or not at all).
func (s *Store) InTx(ctx context.Context, fn func(*Tx) error) error {
	if err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return fn(&Tx{tx: tx}) }); err != nil {
		return fmt.Errorf("repository.InTx: %w", err)
	}
	return nil
}

// Tx is a live transaction. It implements usecase.CaseTx.
type Tx struct {
	tx pgx.Tx
}

func isUnique(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}

// --- cases

const caseColumns = `id, case_no, kind, status, order_id, asset_id, opener_id, buyer_id, seller_id, category,
	coalesce(currency,''), amount::text, assigned_to, assigned_at, sla_due_at, seller_silent, parent_case_id,
	policy_version, created_at, updated_at, coalesce(proposed_outcome,''), coalesce(proposed_rationale,''),
	proposed_by, proposed_at, buyer_accepted_at, seller_accepted_at, frozen_at, frozen_until,
	coalesce(freeze_reason,''), escalated_at, coalesce(awaiting_party,''), max_amount::text, proposed_amount::text`

func scanCase(row pgx.Row) (*entity.Case, error) {
	var c entity.Case
	var amount, maxAmount, proposed *string
	err := row.Scan(&c.ID, &c.CaseNo, &c.Kind, &c.Status, &c.OrderID, &c.AssetID, &c.OpenerID, &c.BuyerID, &c.SellerID,
		&c.Category, &c.Currency, &amount, &c.AssignedTo, &c.AssignedAt, &c.SLADueAt, &c.SellerSilent, &c.ParentCaseID,
		&c.PolicyVersion, &c.CreatedAt, &c.UpdatedAt, &c.ProposedOutcome, &c.ProposedRationale,
		&c.ProposedBy, &c.ProposedAt, &c.BuyerAcceptedAt, &c.SellerAcceptedAt, &c.FrozenAt, &c.FrozenUntil,
		&c.FreezeReason, &c.EscalatedAt, &c.AwaitingParty, &maxAmount, &proposed)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	for _, f := range []struct {
		s   *string
		dst **big.Int
	}{{amount, &c.Amount}, {maxAmount, &c.MaxAmount}, {proposed, &c.ProposedAmount}} {
		if f.s == nil {
			continue
		}
		v, ok := new(big.Int).SetString(*f.s, 10)
		if !ok {
			return nil, fmt.Errorf("bad numeric %q", *f.s)
		}
		*f.dst = v
	}
	return &c, nil
}

// numeric is the text form of an optional amount for a ::numeric parameter.
func numeric(v *big.Int) *string {
	if v == nil {
		return nil
	}
	s := v.String()
	return &s
}

// CurrentPolicy is the policy version in force at t (spec §11).
func (t *Tx) CurrentPolicy(ctx context.Context, at time.Time) (string, error) {
	var v string
	err := t.tx.QueryRow(ctx, `SELECT version FROM dispute.policy_versions
		WHERE effective_from <= $1 ORDER BY effective_from DESC LIMIT 1`, at).Scan(&v)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", fmt.Errorf("Tx.CurrentPolicy: no policy in force: %w", ErrNotFound)
	}
	if err != nil {
		return "", fmt.Errorf("Tx.CurrentPolicy: %w", err)
	}
	return v, nil
}

// NextCaseNo returns the next display number: DSP-2026-000123 / VIO-2026-000045.
func (t *Tx) NextCaseNo(ctx context.Context, kind entity.Kind, at time.Time) (string, error) {
	prefix, seq := "DSP", "dispute.dsp_no_seq"
	if kind == entity.KindViolation {
		prefix, seq = "VIO", "dispute.vio_no_seq"
	}
	var n int64
	if err := t.tx.QueryRow(ctx, `SELECT nextval($1::regclass)`, seq).Scan(&n); err != nil {
		return "", fmt.Errorf("Tx.NextCaseNo: %w", err)
	}
	return fmt.Sprintf("%s-%d-%06d", prefix, at.UTC().Year(), n), nil
}

// InsertCase stores a new case. ErrDuplicate: an open case already exists.
func (t *Tx) InsertCase(ctx context.Context, c *entity.Case) error {
	_, err := t.tx.Exec(ctx, `
		INSERT INTO dispute.cases (id, case_no, kind, status, order_id, asset_id, opener_id, buyer_id, seller_id,
			category, currency, amount, sla_due_at, parent_case_id, policy_version, created_at, updated_at, max_amount)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,nullif($11,''),$12::numeric,$13,$14,$15,$16,$16,$17::numeric)`,
		c.ID, c.CaseNo, c.Kind, c.Status, c.OrderID, c.AssetID, c.OpenerID, c.BuyerID, c.SellerID,
		c.Category, c.Currency, numeric(c.Amount), c.SLADueAt, c.ParentCaseID, c.PolicyVersion, c.CreatedAt,
		numeric(c.MaxAmount))
	if isUnique(err) {
		return fmt.Errorf("Tx.InsertCase: %w", ErrDuplicate)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertCase: %w", err)
	}
	return nil
}

// LockCase reads a case FOR UPDATE by its display number (spec §4.3).
func (t *Tx) LockCase(ctx context.Context, caseNo string) (*entity.Case, error) {
	c, err := scanCase(t.tx.QueryRow(ctx, `SELECT `+caseColumns+` FROM dispute.cases WHERE case_no = $1 FOR UPDATE`, caseNo))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockCase: %w", err)
	}
	return c, nil
}

// SaveCase writes the mutable fields of a case.
func (t *Tx) SaveCase(ctx context.Context, c *entity.Case) error {
	tag, err := t.tx.Exec(ctx, `
		UPDATE dispute.cases SET status = $2, assigned_to = $3, assigned_at = $4, sla_due_at = $5,
			seller_silent = $6, updated_at = $7, proposed_outcome = nullif($8,''), proposed_rationale = nullif($9,''),
			proposed_by = $10, proposed_at = $11, buyer_accepted_at = $12, seller_accepted_at = $13,
			frozen_at = $14, frozen_until = $15, freeze_reason = nullif($16,''), escalated_at = $17,
			awaiting_party = nullif($18,''), proposed_amount = $19::numeric
		WHERE id = $1`,
		c.ID, c.Status, c.AssignedTo, c.AssignedAt, c.SLADueAt, c.SellerSilent, c.UpdatedAt, c.ProposedOutcome,
		c.ProposedRationale, c.ProposedBy, c.ProposedAt, c.BuyerAcceptedAt, c.SellerAcceptedAt, c.FrozenAt,
		c.FrozenUntil, c.FreezeReason, c.EscalatedAt, c.AwaitingParty, numeric(c.ProposedAmount))
	if err != nil {
		return fmt.Errorf("Tx.SaveCase: %w", err)
	}
	if tag.RowsAffected() != 1 {
		return fmt.Errorf("Tx.SaveCase: %w", ErrNotFound)
	}
	return nil
}

// CaseByNo reads a case without locking it.
func (s *Store) CaseByNo(ctx context.Context, caseNo string) (*entity.Case, error) {
	c, err := scanCase(s.pool.QueryRow(ctx, `SELECT `+caseColumns+` FROM dispute.cases WHERE case_no = $1`, caseNo))
	if err != nil {
		return nil, fmt.Errorf("Store.CaseByNo: %w", err)
	}
	return c, nil
}

// MyCases lists the newest cases an account is buyer, seller, opener or a
// reporter of, optionally for one order.
func (s *Store) MyCases(ctx context.Context, accountID uuid.UUID, orderID *uuid.UUID, limit int) ([]*entity.Case, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+caseColumns+` FROM dispute.cases
		WHERE (buyer_id = $1 OR seller_id = $1 OR opener_id = $1 OR EXISTS (SELECT 1 FROM dispute.violation_reports r
				WHERE r.case_id = cases.id AND r.reporter_id = $1)) AND ($2::uuid IS NULL OR order_id = $2)
		ORDER BY created_at DESC LIMIT $3`, accountID, orderID, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.MyCases: %w", err)
	}
	cs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Case, error) { return scanCase(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.MyCases: %w", err)
	}
	return cs, nil
}

// DueCases lists cases in one of statuses whose step deadline passed.
func (s *Store) DueCases(ctx context.Context, statuses []string, now time.Time, limit int) ([]string, error) {
	rows, err := s.pool.Query(ctx, `SELECT case_no FROM dispute.cases
		WHERE status = ANY($1) AND sla_due_at <= $2 ORDER BY sla_due_at LIMIT $3`, statuses, now, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.DueCases: %w", err)
	}
	nos, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("Store.DueCases: %w", err)
	}
	return nos, nil
}

// Queue lists cases for staff in the given statuses (and kind, if set),
// oldest deadline first, leaving out cases the viewer is a party or reporter of.
func (s *Store) Queue(ctx context.Context, viewer uuid.UUID, statuses []string, kind string, limit int) ([]*entity.Case, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+caseColumns+` FROM dispute.cases
		WHERE status = ANY($1) AND ($2 = '' OR kind = $2)
			AND seller_id <> $3 AND buyer_id IS DISTINCT FROM $3 AND opener_id IS DISTINCT FROM $3
			AND NOT EXISTS (SELECT 1 FROM dispute.violation_reports r WHERE r.case_id = cases.id AND r.reporter_id = $3)
		ORDER BY sla_due_at NULLS LAST, created_at LIMIT $4`, statuses, kind, viewer, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.Queue: %w", err)
	}
	cs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Case, error) { return scanCase(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.Queue: %w", err)
	}
	return cs, nil
}

// --- events

// LastEvent returns the highest seq and its hash for a case (0, nil if none).
func (t *Tx) LastEvent(ctx context.Context, caseID uuid.UUID) (int, []byte, error) {
	var seq int
	var hash []byte
	err := t.tx.QueryRow(ctx, `SELECT seq, event_hash FROM dispute.case_events
		WHERE case_id = $1 ORDER BY seq DESC LIMIT 1`, caseID).Scan(&seq, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, nil
	}
	if err != nil {
		return 0, nil, fmt.Errorf("Tx.LastEvent: %w", err)
	}
	return seq, hash, nil
}

// AppendEvent inserts one event; UNIQUE(case_id, seq) rejects a racing writer.
func (t *Tx) AppendEvent(ctx context.Context, e entity.CaseEvent) error {
	_, err := t.tx.Exec(ctx, `
		INSERT INTO dispute.case_events (id, case_id, seq, from_status, to_status, action, actor_role, actor_id,
			payload_hash, public_summary, event_hash, created_at)
		VALUES ($1,$2,$3,nullif($4,''),$5,$6,$7,$8,$9,$10,$11,$12)`,
		e.ID, e.CaseID, e.Seq, e.FromStatus, e.ToStatus, e.Action, e.ActorRole, e.ActorID,
		e.PayloadHash, e.PublicSummary, e.EventHash, e.CreatedAt)
	if err != nil {
		return fmt.Errorf("Tx.AppendEvent: %w", err)
	}
	return nil
}

// Events returns a case's events in seq order.
func (s *Store) Events(ctx context.Context, caseID uuid.UUID) ([]entity.CaseEvent, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, case_id, seq, coalesce(from_status,''), to_status, action, actor_role, actor_id, payload_hash,
			public_summary, event_hash, created_at
		FROM dispute.case_events WHERE case_id = $1 ORDER BY seq`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Store.Events: %w", err)
	}
	evs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.CaseEvent, error) {
		var e entity.CaseEvent
		err := r.Scan(&e.ID, &e.CaseID, &e.Seq, &e.FromStatus, &e.ToStatus, &e.Action, &e.ActorRole, &e.ActorID,
			&e.PayloadHash, &e.PublicSummary, &e.EventHash, &e.CreatedAt)
		return e, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.Events: %w", err)
	}
	return evs, nil
}

// --- messages & decisions

// InsertMessage stores one thread post.
func (t *Tx) InsertMessage(ctx context.Context, m *entity.Message) error {
	var offer []byte
	if len(m.Offer) > 0 {
		offer = m.Offer
	}
	if _, err := t.tx.Exec(ctx, `INSERT INTO dispute.messages (id, case_id, author_id, party, body, offer, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`, m.ID, m.CaseID, m.AuthorID, m.Party, m.Body, offer, m.CreatedAt); err != nil {
		return fmt.Errorf("Tx.InsertMessage: %w", err)
	}
	return nil
}

// Messages returns a case thread, oldest first.
func (s *Store) Messages(ctx context.Context, caseID uuid.UUID) ([]entity.Message, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, case_id, author_id, party, body, offer, created_at
		FROM dispute.messages WHERE case_id = $1 ORDER BY created_at, id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Store.Messages: %w", err)
	}
	ms, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Message, error) {
		var m entity.Message
		return m, r.Scan(&m.ID, &m.CaseID, &m.AuthorID, &m.Party, &m.Body, &m.Offer, &m.CreatedAt)
	})
	if err != nil {
		return nil, fmt.Errorf("Store.Messages: %w", err)
	}
	return ms, nil
}

// InsertDecision stores a ruling (append-only table).
func (t *Tx) InsertDecision(ctx context.Context, d *entity.Decision) error {
	if _, err := t.tx.Exec(ctx, `
		INSERT INTO dispute.decisions (id, case_id, stage, decided_by, decided_via, outcome, rationale, rule_id,
			second_approver, policy_version, created_at, ai_analysis_id, ai_agreed, amount)
		VALUES ($1,$2,$3,$4,$5,$6,$7,nullif($8,''),$9,$10,$11,$12,$13,$14::numeric)`,
		d.ID, d.CaseID, d.Stage, d.DecidedBy, d.DecidedVia, d.Outcome, d.Rationale, d.RuleID,
		d.SecondApprover, d.PolicyVersion, d.CreatedAt, d.AIAnalysisID, d.AIAgreed, numeric(d.Amount)); err != nil {
		return fmt.Errorf("Tx.InsertDecision: %w", err)
	}
	return nil
}

const decisionColumns = `id, case_id, stage, decided_by, decided_via, outcome, rationale, coalesce(rule_id,''),
	second_approver, policy_version, created_at, ai_analysis_id, ai_agreed, amount::text`

func scanDecision(row pgx.Row) (*entity.Decision, error) {
	var d entity.Decision
	var amount *string
	err := row.Scan(&d.ID, &d.CaseID, &d.Stage, &d.DecidedBy, &d.DecidedVia, &d.Outcome, &d.Rationale, &d.RuleID,
		&d.SecondApprover, &d.PolicyVersion, &d.CreatedAt, &d.AIAnalysisID, &d.AIAgreed, &amount)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if amount != nil {
		v, ok := new(big.Int).SetString(*amount, 10)
		if !ok {
			return nil, fmt.Errorf("bad numeric %q", *amount)
		}
		d.Amount = v
	}
	return &d, nil
}

// LatestDecision is the ruling in force for a case (appeal decisions come later).
func (t *Tx) LatestDecision(ctx context.Context, caseID uuid.UUID) (*entity.Decision, error) {
	d, err := scanDecision(t.tx.QueryRow(ctx, `SELECT `+decisionColumns+` FROM dispute.decisions
		WHERE case_id = $1 ORDER BY created_at DESC, id DESC LIMIT 1`, caseID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LatestDecision: %w", err)
	}
	return d, nil
}

// Decisions lists a case's rulings, oldest first.
func (s *Store) Decisions(ctx context.Context, caseID uuid.UUID) ([]*entity.Decision, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+decisionColumns+` FROM dispute.decisions
		WHERE case_id = $1 ORDER BY created_at, id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Store.Decisions: %w", err)
	}
	ds, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Decision, error) { return scanDecision(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.Decisions: %w", err)
	}
	return ds, nil
}

// BuyerHistory counts a buyer's other order disputes opened since `since`,
// classified by the decision in force (an appeal's when there is one), and the
// buyer's active abusive-dispute strikes at `now`. System disputes (R7) are
// left out: the buyer did not open them. Uses idx_cases_buyer.
func (s *Store) BuyerHistory(ctx context.Context, buyerID, exceptCase uuid.UUID, since, now time.Time) (*entity.BuyerHistory, error) {
	h := entity.BuyerHistory{Since: since}
	err := s.pool.QueryRow(ctx, `
		SELECT count(*),
			count(*) FILTER (WHERE c.status IN ('CLOSED','FINAL') AND d.outcome = 'favor_buyer'),
			count(*) FILTER (WHERE c.status IN ('CLOSED','FINAL') AND d.outcome = 'favor_seller' AND d.decided_via <> 'agreement'),
			count(*) FILTER (WHERE c.status = 'WITHDRAWN'),
			count(*) FILTER (WHERE c.status NOT IN ('CLOSED','FINAL','WITHDRAWN')),
			(SELECT count(*) FROM dispute.strikes s
				WHERE s.account_id = $1 AND s.subject = 'buyer_abusive_dispute' AND s.revoked_at IS NULL AND s.expires_at > $4)
		FROM dispute.cases c
		LEFT JOIN LATERAL (SELECT outcome, decided_via FROM dispute.decisions
			WHERE case_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1) d ON true
		WHERE c.buyer_id = $1 AND c.kind IN ('order_dispute','post_release') AND c.id <> $2 AND c.created_at >= $3`,
		buyerID, exceptCase, since, now).
		Scan(&h.Opened, &h.Upheld, &h.Rejected, &h.Withdrawn, &h.Open, &h.AbusiveStrikes)
	if err != nil {
		return nil, fmt.Errorf("Store.BuyerHistory: %w", err)
	}
	return &h, nil
}

// --- evidence

const evidenceColumns = `id, case_id, submitted_by, party, kind, coalesce(storage_key,''), coalesce(url,''),
	coalesce(text_body,''), coalesce(filename,''), content_hash, coalesce(size_bytes,0), coalesce(mime_type,''),
	scan_status, visibility, coalesce(visibility_reason,''), created_at`

func scanEvidence(row pgx.Row) (*entity.Evidence, error) {
	var e entity.Evidence
	err := row.Scan(&e.ID, &e.CaseID, &e.SubmittedBy, &e.Party, &e.Kind, &e.StorageKey, &e.URL, &e.Text, &e.Filename,
		&e.ContentHash, &e.SizeBytes, &e.MimeType, &e.ScanStatus, &e.Visibility, &e.VisibilityReason, &e.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return &e, err
}

// InsertEvidence stores a new evidence row.
func (t *Tx) InsertEvidence(ctx context.Context, e *entity.Evidence) error {
	if _, err := t.tx.Exec(ctx, `
		INSERT INTO dispute.evidence (id, case_id, submitted_by, party, kind, storage_key, url, text_body, filename,
			content_hash, size_bytes, mime_type, scan_status, visibility, visibility_reason, created_at)
		VALUES ($1,$2,$3,$4,$5,nullif($6,''),nullif($7,''),nullif($8,''),nullif($9,''),$10,nullif($11,0::bigint),
			nullif($12,''),$13,$14,nullif($15,''),$16)`,
		e.ID, e.CaseID, e.SubmittedBy, e.Party, e.Kind, e.StorageKey, e.URL, e.Text, e.Filename,
		e.ContentHash, e.SizeBytes, e.MimeType, e.ScanStatus, e.Visibility, e.VisibilityReason, e.CreatedAt); err != nil {
		return fmt.Errorf("Tx.InsertEvidence: %w", err)
	}
	return nil
}

// CountFiles counts file evidence a party submitted to a case (limit per party).
func (t *Tx) CountFiles(ctx context.Context, caseID uuid.UUID, party string) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT count(*) FROM dispute.evidence
		WHERE case_id = $1 AND party = $2 AND kind IN ('file','screenshot') AND scan_status <> 'infected'`,
		caseID, party).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.CountFiles: %w", err)
	}
	return n, nil
}

// LockEvidence reads one evidence row of a case FOR UPDATE.
func (t *Tx) LockEvidence(ctx context.Context, caseID, id uuid.UUID) (*entity.Evidence, error) {
	e, err := scanEvidence(t.tx.QueryRow(ctx, `SELECT `+evidenceColumns+` FROM dispute.evidence
		WHERE id = $1 AND case_id = $2 FOR UPDATE`, id, caseID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockEvidence: %w", err)
	}
	return e, nil
}

// SaveScan records a scanned file: its real size, sniffed MIME and verdict.
func (t *Tx) SaveScan(ctx context.Context, e *entity.Evidence) error {
	if _, err := t.tx.Exec(ctx, `UPDATE dispute.evidence SET size_bytes = $2, mime_type = nullif($3,''), scan_status = $4
		WHERE id = $1`, e.ID, e.SizeBytes, e.MimeType, e.ScanStatus); err != nil {
		return fmt.Errorf("Tx.SaveScan: %w", err)
	}
	return nil
}

// EvidenceOf lists a case's evidence, oldest first.
func (s *Store) EvidenceOf(ctx context.Context, caseID uuid.UUID) ([]*entity.Evidence, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+evidenceColumns+` FROM dispute.evidence
		WHERE case_id = $1 ORDER BY created_at, id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Store.EvidenceOf: %w", err)
	}
	es, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Evidence, error) { return scanEvidence(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.EvidenceOf: %w", err)
	}
	return es, nil
}

// EvidenceByID reads one evidence row of a case.
func (s *Store) EvidenceByID(ctx context.Context, caseID, id uuid.UUID) (*entity.Evidence, error) {
	e, err := scanEvidence(s.pool.QueryRow(ctx, `SELECT `+evidenceColumns+` FROM dispute.evidence
		WHERE id = $1 AND case_id = $2`, id, caseID))
	if err != nil {
		return nil, fmt.Errorf("Store.EvidenceByID: %w", err)
	}
	return e, nil
}

// LogEvidenceAccess records who opened an evidence file (append-only audit).
func (s *Store) LogEvidenceAccess(ctx context.Context, evidenceID, caseID, accountID uuid.UUID, role string) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO dispute.evidence_access (evidence_id, case_id, account_id, role)
		VALUES ($1,$2,$3,$4)`, evidenceID, caseID, accountID, role); err != nil {
		return fmt.Errorf("Store.LogEvidenceAccess: %w", err)
	}
	return nil
}

// --- outbox & idempotency

// Enqueue writes an outbox row in the current transaction; the relay in
// dispute-worker publishes it after commit.
func (t *Tx) Enqueue(ctx context.Context, exchange, routingKey string, payload []byte) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO dispute.outbox (exchange, routing_key, payload) VALUES ($1,$2,$3)`,
		exchange, routingKey, payload); err != nil {
		return fmt.Errorf("Tx.Enqueue: %w", err)
	}
	return nil
}

// MarkProcessed records a consumed message id; false means it was seen before.
func (t *Tx) MarkProcessed(ctx context.Context, messageID string) (bool, error) {
	tag, err := t.tx.Exec(ctx, `INSERT INTO dispute.processed_messages (message_id) VALUES ($1)
		ON CONFLICT DO NOTHING`, messageID)
	if err != nil {
		return false, fmt.Errorf("Tx.MarkProcessed: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// PublishPending locks up to batch unpublished outbox rows (SKIP LOCKED),
// publishes them in order and marks the successful prefix published.
func (s *Store) PublishPending(ctx context.Context, batch int,
	publish func(id uuid.UUID, exchange, routingKey string, payload []byte) error) (int, error) {
	done := 0
	var pubErr error // kept outside: returning it would roll back the published prefix
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id, exchange, routing_key, payload FROM dispute.outbox
			WHERE published_at IS NULL ORDER BY seq LIMIT $1 FOR UPDATE SKIP LOCKED`, batch)
		if err != nil {
			return err
		}
		type msg struct {
			id            uuid.UUID
			exchange, key string
			payload       []byte
		}
		msgs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (msg, error) {
			var m msg
			return m, r.Scan(&m.id, &m.exchange, &m.key, &m.payload)
		})
		if err != nil {
			return err
		}
		ids := make([]uuid.UUID, 0, len(msgs))
		for _, m := range msgs {
			if pubErr = publish(m.id, m.exchange, m.key, m.payload); pubErr != nil {
				if _, err := tx.Exec(ctx, `UPDATE dispute.outbox SET attempts = attempts + 1 WHERE id = $1`, m.id); err != nil {
					return err
				}
				break
			}
			ids = append(ids, m.id)
		}
		if len(ids) > 0 {
			if _, err := tx.Exec(ctx, `UPDATE dispute.outbox SET published_at = now() WHERE id = ANY($1)`, ids); err != nil {
				return err
			}
		}
		done = len(ids)
		return nil
	})
	if err != nil {
		return 0, fmt.Errorf("Store.PublishPending: %w", err)
	}
	if pubErr != nil {
		return done, fmt.Errorf("Store.PublishPending: publish: %w", pubErr)
	}
	return done, nil
}

// --- analyses & metrics

// LockCaseByID reads a case FOR UPDATE by id (event consumers carry ids).
func (t *Tx) LockCaseByID(ctx context.Context, id uuid.UUID) (*entity.Case, error) {
	c, err := scanCase(t.tx.QueryRow(ctx, `SELECT `+caseColumns+` FROM dispute.cases WHERE id = $1 FOR UPDATE`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockCaseByID: %w", err)
	}
	return c, nil
}

// InsertAnalysis stores one machine look at a case.
func (t *Tx) InsertAnalysis(ctx context.Context, a *entity.Analysis) error {
	if _, err := t.tx.Exec(ctx, `
		INSERT INTO dispute.analyses (id, case_id, source, model_version, input_hash, recommendation, confidence,
			findings, created_at)
		VALUES ($1,$2,$3,nullif($4,''),$5,nullif($6,''),$7,$8,$9)`,
		a.ID, a.CaseID, a.Source, a.ModelVersion, a.InputHash, a.Recommendation, a.Confidence,
		[]byte(a.Findings), a.CreatedAt); err != nil {
		return fmt.Errorf("Tx.InsertAnalysis: %w", err)
	}
	return nil
}

const analysisColumns = `id, case_id, source, coalesce(model_version,''), input_hash, coalesce(recommendation,''),
	confidence::float8, findings, created_at`

func scanAnalysis(row pgx.Row) (*entity.Analysis, error) {
	var a entity.Analysis
	err := row.Scan(&a.ID, &a.CaseID, &a.Source, &a.ModelVersion, &a.InputHash, &a.Recommendation, &a.Confidence,
		&a.Findings, &a.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return &a, err
}

// LatestAI is the newest AI recommendation for a case (ErrNotFound if none).
func (t *Tx) LatestAI(ctx context.Context, caseID uuid.UUID) (*entity.Analysis, error) {
	a, err := scanAnalysis(t.tx.QueryRow(ctx, `SELECT `+analysisColumns+` FROM dispute.analyses
		WHERE case_id = $1 AND source = 'ai' ORDER BY created_at DESC, id DESC LIMIT 1`, caseID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LatestAI: %w", err)
	}
	return a, nil
}

// Analyses lists a case's analyses, oldest first.
func (s *Store) Analyses(ctx context.Context, caseID uuid.UUID) ([]*entity.Analysis, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+analysisColumns+` FROM dispute.analyses
		WHERE case_id = $1 ORDER BY created_at, id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Store.Analyses: %w", err)
	}
	as, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Analysis, error) { return scanAnalysis(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.Analyses: %w", err)
	}
	return as, nil
}

// Metrics is the staff dashboard (spec §9.1 /staff/metrics).
type Metrics struct {
	Backlog        map[string]int `json:"backlog"`        // open cases by status
	OverdueReview  int            `json:"overdue_review"` // IN_REVIEW past the review SLA
	DecisionsByVia map[string]int `json:"decisions_by_via"`
	AIComparable   int            `json:"ai_comparable"` // human decisions made with an AI recommendation present
	AIAgreed       int            `json:"ai_agreed"`     // … where the human reached the AI's outcome
}

// ReadMetrics computes the dashboard at now.
func (s *Store) ReadMetrics(ctx context.Context, now time.Time) (*Metrics, error) {
	m := &Metrics{Backlog: map[string]int{}, DecisionsByVia: map[string]int{}}
	counts := func(sql string, dst map[string]int, args ...any) error {
		rows, err := s.pool.Query(ctx, sql, args...)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var k string
			var n int
			if err := rows.Scan(&k, &n); err != nil {
				return err
			}
			dst[k] = n
		}
		return rows.Err()
	}
	if err := counts(`SELECT status, count(*) FROM dispute.cases
		WHERE status NOT IN ('CLOSED','FINAL','WITHDRAWN','REJECTED') GROUP BY status`, m.Backlog); err != nil {
		return nil, fmt.Errorf("Store.ReadMetrics: %w", err)
	}
	if err := counts(`SELECT decided_via, count(*) FROM dispute.decisions GROUP BY decided_via`, m.DecisionsByVia); err != nil {
		return nil, fmt.Errorf("Store.ReadMetrics: %w", err)
	}
	if err := s.pool.QueryRow(ctx, `SELECT
			(SELECT count(*) FROM dispute.cases WHERE status = 'IN_REVIEW' AND sla_due_at < $1),
			count(*) FILTER (WHERE ai_agreed IS NOT NULL), count(*) FILTER (WHERE ai_agreed)
		FROM dispute.decisions WHERE decided_via IN ('moderator','admin','superadmin')`, now).
		Scan(&m.OverdueReview, &m.AIComparable, &m.AIAgreed); err != nil {
		return nil, fmt.Errorf("Store.ReadMetrics: %w", err)
	}
	return m, nil
}
