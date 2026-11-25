package repository

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Start plans, progress updates and reminders of a signed contract (plan 2026-10-22-dot3-phan-c).

// InsertStartPlan appends one start plan.
func (t *Tx) InsertStartPlan(ctx context.Context, p *entity.StartPlan) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.contract_start_plans (id, contract_id, account_id, start_date, note, at)
		VALUES ($1,$2,$3,$4::date,$5,$6)`, p.ID, p.ContractID, p.AccountID, p.StartDate, p.Note, p.At); err != nil {
		return fmt.Errorf("Tx.InsertStartPlan: %w", err)
	}
	return nil
}

// InsertProgressUpdate appends one progress update.
func (t *Tx) InsertProgressUpdate(ctx context.Context, u *entity.ProgressUpdate) error {
	links := u.Links
	if links == nil {
		links = []string{}
	}
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.contract_progress_updates (id, contract_id, account_id, note, expected_date, links, at)
		VALUES ($1,$2,$3,$4,$5::date,$6,$7)`, u.ID, u.ContractID, u.AccountID, u.Note, u.ExpectedDate, links, u.At); err != nil {
		return fmt.Errorf("Tx.InsertProgressUpdate: %w", err)
	}
	return nil
}

// InsertReminder appends r unless the contract already has one of the same kind, milestone and
// anchor; it reports whether r was written, so only a new reminder is announced.
func (t *Tx) InsertReminder(ctx context.Context, r *entity.ContractReminder) (bool, error) {
	tag, err := t.tx.Exec(ctx, `INSERT INTO job.contract_reminders (id, contract_id, kind, level, milestone_seq, anchor, at)
		VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (contract_id, kind, milestone_seq, anchor) DO NOTHING`,
		r.ID, r.ContractID, r.Kind, r.Level, r.MilestoneSeq, r.Anchor, r.At)
	if err != nil {
		return false, fmt.Errorf("Tx.InsertReminder: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// querier is what the reads below need from a pool or a transaction.
type querier interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// ProgressRecord is everything about a contract's progress: its start plans, updates and reminders,
// newest first (at most limit of each), and when the freelancer last responded.
type ProgressRecord struct {
	Plans        []entity.StartPlan
	Updates      []entity.ProgressUpdate
	Reminders    []entity.ContractReminder
	LastResponse *time.Time
}

// responseSQL is the time of the freelancer's last response on contract c (spec C3): a start plan, a
// progress update or a progress action on the board ($1, the timeline actions). GREATEST skips NULLs.
const responseSQL = `GREATEST(
	(SELECT max(at) FROM job.contract_start_plans WHERE contract_id = c.id),
	(SELECT max(at) FROM job.contract_progress_updates WHERE contract_id = c.id),
	(SELECT max(at) FROM job.board_events WHERE contract_id = c.id AND actor_id = c.freelancer_id AND action = ANY($1)))`

func progressRecord(ctx context.Context, q querier, contractID uuid.UUID, actions []string, limit int) (*ProgressRecord, error) {
	var out ProgressRecord
	rows, err := q.Query(ctx, `SELECT id, contract_id, account_id, to_char(start_date,'YYYY-MM-DD'), note, at
		FROM job.contract_start_plans WHERE contract_id = $1 ORDER BY at DESC, id DESC LIMIT $2`, contractID, limit)
	if err != nil {
		return nil, err
	}
	if out.Plans, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.StartPlan, error) {
		var p entity.StartPlan
		return p, r.Scan(&p.ID, &p.ContractID, &p.AccountID, &p.StartDate, &p.Note, &p.At)
	}); err != nil {
		return nil, err
	}
	rows, err = q.Query(ctx, `SELECT id, contract_id, account_id, note, to_char(expected_date,'YYYY-MM-DD'), links, at
		FROM job.contract_progress_updates WHERE contract_id = $1 ORDER BY at DESC, id DESC LIMIT $2`, contractID, limit)
	if err != nil {
		return nil, err
	}
	if out.Updates, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.ProgressUpdate, error) {
		var u entity.ProgressUpdate
		return u, r.Scan(&u.ID, &u.ContractID, &u.AccountID, &u.Note, &u.ExpectedDate, &u.Links, &u.At)
	}); err != nil {
		return nil, err
	}
	rows, err = q.Query(ctx, `SELECT id, contract_id, kind, level, milestone_seq, anchor, at
		FROM job.contract_reminders WHERE contract_id = $1 ORDER BY at DESC, id DESC LIMIT $2`, contractID, limit)
	if err != nil {
		return nil, err
	}
	if out.Reminders, err = pgx.CollectRows(rows, scanReminder); err != nil {
		return nil, err
	}
	rows, err = q.Query(ctx, `SELECT `+responseSQL+` FROM job.contracts c WHERE c.id = $2`, actions, contractID)
	if err != nil {
		return nil, err
	}
	if out.LastResponse, err = pgx.CollectExactlyOneRow(rows, pgx.RowTo[*time.Time]); err != nil {
		return nil, err
	}
	return &out, nil
}

func scanReminder(r pgx.CollectableRow) (entity.ContractReminder, error) {
	var x entity.ContractReminder
	return x, r.Scan(&x.ID, &x.ContractID, &x.Kind, &x.Level, &x.MilestoneSeq, &x.Anchor, &x.At)
}

// Progress reads a contract's progress record; actions are the board actions that count as a response.
func (s *Store) Progress(ctx context.Context, contractID uuid.UUID, actions []string, limit int) (*ProgressRecord, error) {
	out, err := progressRecord(ctx, s.pool, contractID, actions, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.Progress: %w", err)
	}
	return out, nil
}

// Progress is Store.Progress inside the transaction (the reminder round re-reads under its locks).
func (t *Tx) Progress(ctx context.Context, contractID uuid.UUID, actions []string, limit int) (*ProgressRecord, error) {
	out, err := progressRecord(ctx, t.tx, contractID, actions, limit)
	if err != nil {
		return nil, fmt.Errorf("Tx.Progress: %w", err)
	}
	return out, nil
}

// ReminderFacts is what the reminder round needs to know about one signed contract.
type ReminderFacts struct {
	Contract     *entity.Contract
	JobTitle     string
	Plan         *entity.StartPlan // the newest, nil without any
	Milestones   []entity.Milestone
	Reminders    []entity.ContractReminder
	LastResponse *time.Time
	// Deliveries: the submissions and decisions (no files), never nil once read
	Deliveries *DeliveryRecord
	Payments   []entity.MilestonePayment // oldest first (ADR-062 payment reminders)
}

// SignedReminderFacts reads the facts of the signed contracts among ids (every signed contract when ids
// is nil), plus the completed and terminated ones whose template is in ended (they still owe payments),
// oldest signature first. It takes no lock: the reminder round re-reads a contract under its locks
// before writing anything.
// ponytail: ended contracts of a payment template are read every round forever; add "all paid" to
// the filter once contract-v2 has many of them.
func (s *Store) SignedReminderFacts(ctx context.Context, actions []string, ids []uuid.UUID, ended []string) ([]ReminderFacts, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+contractCols+`, j.title, `+responseSQL+`
		FROM job.contracts c JOIN job.jobs j ON j.id = c.job_id
		WHERE (c.status = 'signed' OR (c.status IN ('completed','terminated') AND c.template = ANY($3::text[])))
		  AND ($2::uuid[] IS NULL OR c.id = ANY($2)) ORDER BY c.signed_at, c.id`, actions, ids, ended)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: %w", err)
	}
	facts, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (ReminderFacts, error) {
		var f ReminderFacts
		c, err := scanContract(r, &f.JobTitle, &f.LastResponse)
		f.Contract = c
		return f, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: %w", err)
	}
	if len(facts) == 0 {
		return nil, nil
	}
	ids = make([]uuid.UUID, len(facts))
	at := make(map[uuid.UUID]*ReminderFacts, len(facts))
	for i := range facts {
		ids[i], at[facts[i].Contract.ID] = facts[i].Contract.ID, &facts[i]
	}
	rows, err = s.pool.Query(ctx, `SELECT DISTINCT ON (contract_id) id, contract_id, account_id,
		to_char(start_date,'YYYY-MM-DD'), note, at FROM job.contract_start_plans WHERE contract_id = ANY($1)
		ORDER BY contract_id, at DESC, id DESC`, ids)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: plans: %w", err)
	}
	plans, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.StartPlan, error) {
		var p entity.StartPlan
		return p, r.Scan(&p.ID, &p.ContractID, &p.AccountID, &p.StartDate, &p.Note, &p.At)
	})
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: plans: %w", err)
	}
	for i := range plans {
		at[plans[i].ContractID].Plan = &plans[i]
	}
	rows, err = s.pool.Query(ctx, `SELECT contract_id, `+milestoneCols+` FROM job.contract_milestones
		WHERE contract_id = ANY($1) ORDER BY contract_id, seq`, ids)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: milestones: %w", err)
	}
	if _, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (struct{}, error) {
		var id uuid.UUID
		var m entity.Milestone
		if err := r.Scan(&id, &m.ID, &m.Seq, &m.Title, &m.AmountVND, &m.DueDate, &m.ReviewDays, &m.MaxRevisions, &m.AcceptanceCriteria); err != nil {
			return struct{}{}, err
		}
		at[id].Milestones = append(at[id].Milestones, m)
		return struct{}{}, nil
	}); err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: milestones: %w", err)
	}
	rows, err = s.pool.Query(ctx, `SELECT id, contract_id, kind, level, milestone_seq, anchor, at
		FROM job.contract_reminders WHERE contract_id = ANY($1) ORDER BY at, id`, ids)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: reminders: %w", err)
	}
	rs, err := pgx.CollectRows(rows, scanReminder)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: reminders: %w", err)
	}
	for _, r := range rs {
		at[r.ContractID].Reminders = append(at[r.ContractID].Reminders, r)
	}
	for i := range facts {
		facts[i].Deliveries = &DeliveryRecord{}
	}
	ds, err := scanDeliveries(ctx, s.pool, `WHERE contract_id = ANY($1)`, ids)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: deliveries: %w", err)
	}
	for _, d := range ds {
		at[d.ContractID].Deliveries.Deliveries = append(at[d.ContractID].Deliveries.Deliveries, d)
	}
	rvs, err := scanReviews(ctx, s.pool, `WHERE contract_id = ANY($1)`, ids)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: reviews: %w", err)
	}
	for _, r := range rvs {
		at[r.ContractID].Deliveries.Reviews = append(at[r.ContractID].Deliveries.Reviews, r)
	}
	rows, err = s.pool.Query(ctx, strings.Replace(paymentSQL, "contract_id = $1", "contract_id = ANY($1)", 1), ids)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: payments: %w", err)
	}
	ps, err := collectPayments(rows)
	if err != nil {
		return nil, fmt.Errorf("Store.SignedReminderFacts: payments: %w", err)
	}
	for _, p := range ps {
		at[p.ContractID].Payments = append(at[p.ContractID].Payments, p)
	}
	return facts, nil
}

// ReminderFactsFor re-reads one contract's facts inside the transaction that holds its locks: every
// reminder of the contract, its newest plan, its milestones and the last response.
func (t *Tx) ReminderFactsFor(ctx context.Context, c *entity.Contract, title string, actions []string) (*ReminderFacts, error) {
	f := ReminderFacts{Contract: c, JobTitle: title}
	rows, err := t.tx.Query(ctx, `SELECT id, contract_id, kind, level, milestone_seq, anchor, at
		FROM job.contract_reminders WHERE contract_id = $1 ORDER BY at, id`, c.ID)
	if err != nil {
		return nil, fmt.Errorf("Tx.ReminderFactsFor: %w", err)
	}
	if f.Reminders, err = pgx.CollectRows(rows, scanReminder); err != nil {
		return nil, fmt.Errorf("Tx.ReminderFactsFor: %w", err)
	}
	rec, err := progressRecord(ctx, t.tx, c.ID, actions, 1)
	if err != nil {
		return nil, fmt.Errorf("Tx.ReminderFactsFor: %w", err)
	}
	if len(rec.Plans) > 0 {
		f.Plan = &rec.Plans[0]
	}
	f.LastResponse = rec.LastResponse
	if f.Milestones, err = t.Milestones(ctx, c.ID); err != nil {
		return nil, fmt.Errorf("Tx.ReminderFactsFor: %w", err)
	}
	if f.Deliveries, err = deliveryRecord(ctx, t.tx, c.ID); err != nil {
		return nil, fmt.Errorf("Tx.ReminderFactsFor: %w", err)
	}
	if f.Payments, err = t.PaymentsFor(ctx, c.ID); err != nil {
		return nil, fmt.Errorf("Tx.ReminderFactsFor: %w", err)
	}
	return &f, nil
}
