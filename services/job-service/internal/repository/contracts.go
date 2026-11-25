package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// ErrContractExists is returned by InsertContract when the job already has a live (draft, sent or
// signed) contract: a violation of the partial unique index uq_contracts_live_job.
var ErrContractExists = errors.New("live contract exists")

// maxContractList caps one contract list.
// ponytail: no paging; add a keyset cursor like the job lists when an account passes this.
const maxContractList = 200

const contractCols = `c.id, c.job_id, c.proposal_id, c.client_id, c.freelancer_id, c.status, c.version, c.template,
	c.contract_hash, c.rights_kind, coalesce(c.license_term_months,0), c.territory, c.field, c.portfolio,
	coalesce(c.portfolio_days,0), coalesce(c.nda_version,0), c.nda_hash, c.decline_reason, c.cancel_reason,
	c.sent_at, c.signed_at, c.closed_at, c.created_at, c.updated_at, c.terminated_by, c.termination_reason`

// scanContract reads contractCols, then any extra columns the query selects after them.
func scanContract(row pgx.Row, extra ...any) (*entity.Contract, error) {
	var c entity.Contract
	err := row.Scan(append([]any{&c.ID, &c.JobID, &c.ProposalID, &c.ClientID, &c.FreelancerID, &c.Status, &c.Version, &c.Template,
		&c.ContractHash, &c.RightsKind, &c.LicenseTermMonths, &c.Territory, &c.Field, &c.Portfolio,
		&c.PortfolioDays, &c.NDAVersion, &c.NDAHash, &c.DeclineReason, &c.CancelReason,
		&c.SentAt, &c.SignedAt, &c.ClosedAt, &c.CreatedAt, &c.UpdatedAt, &c.TerminatedBy, &c.TerminationReason}, extra...)...)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

func contractArgs(c *entity.Contract) []any {
	return []any{c.ID, c.JobID, c.ProposalID, c.ClientID, c.FreelancerID, c.Status, c.Version, c.Template,
		c.ContractHash, c.RightsKind, c.LicenseTermMonths, c.Territory, c.Field, c.Portfolio, c.PortfolioDays,
		c.NDAVersion, c.NDAHash, c.DeclineReason, c.CancelReason, c.SentAt, c.SignedAt, c.ClosedAt, c.CreatedAt, c.UpdatedAt,
		c.TerminatedBy, c.TerminationReason}
}

// InsertContract stores a new contract; a second live one on the job fails with ErrContractExists.
func (t *Tx) InsertContract(ctx context.Context, c *entity.Contract) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO job.contracts (id, job_id, proposal_id, client_id, freelancer_id, status,
			version, template, contract_hash, rights_kind, license_term_months, territory, field, portfolio, portfolio_days,
			nda_version, nda_hash, decline_reason, cancel_reason, sent_at, signed_at, closed_at, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,nullif($11::int,0),$12,$13,$14,nullif($15::int,0),
			nullif($16::int,0),$17,$18,$19,$20,$21,$22,$23,$24)`, contractArgs(c)[:24]...) // a new contract is never terminated
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" && pg.ConstraintName == "uq_contracts_live_job" {
		return fmt.Errorf("Tx.InsertContract: %w", ErrContractExists)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertContract: %w", err)
	}
	return nil
}

// SaveContract writes every mutable field of a contract.
func (t *Tx) SaveContract(ctx context.Context, c *entity.Contract) error {
	tag, err := t.tx.Exec(ctx, `UPDATE job.contracts SET job_id = $2, proposal_id = $3, client_id = $4, freelancer_id = $5,
			status = $6, version = $7, template = $8, contract_hash = $9, rights_kind = $10,
			license_term_months = nullif($11::int,0), territory = $12, field = $13, portfolio = $14,
			portfolio_days = nullif($15::int,0), nda_version = nullif($16::int,0), nda_hash = $17, decline_reason = $18,
			cancel_reason = $19, sent_at = $20, signed_at = $21, closed_at = $22, created_at = $23, updated_at = $24,
			terminated_by = $25, termination_reason = $26
		WHERE id = $1`, contractArgs(c)...)
	if err != nil {
		return fmt.Errorf("Tx.SaveContract: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("Tx.SaveContract: %w", ErrNotFound)
	}
	return nil
}

// LockContract reads one contract FOR UPDATE.
func (t *Tx) LockContract(ctx context.Context, id uuid.UUID) (*entity.Contract, error) {
	c, err := scanContract(t.tx.QueryRow(ctx, `SELECT `+contractCols+` FROM job.contracts c WHERE c.id = $1 FOR UPDATE`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockContract: %w", err)
	}
	return c, nil
}

// ContractByID reads one contract.
func (s *Store) ContractByID(ctx context.Context, id uuid.UUID) (*entity.Contract, error) {
	c, err := scanContract(s.pool.QueryRow(ctx, `SELECT `+contractCols+` FROM job.contracts c WHERE c.id = $1`, id))
	if err != nil {
		return nil, fmt.Errorf("Store.ContractByID: %w", err)
	}
	return c, nil
}

// ContractByID reads one contract inside the transaction, without a lock.
func (t *Tx) ContractByID(ctx context.Context, id uuid.UUID) (*entity.Contract, error) {
	c, err := scanContract(t.tx.QueryRow(ctx, `SELECT `+contractCols+` FROM job.contracts c WHERE c.id = $1`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.ContractByID: %w", err)
	}
	return c, nil
}

// LiveContractForJob locks the job's draft, sent or signed contract (ErrNotFound when it has none).
func (t *Tx) LiveContractForJob(ctx context.Context, jobID uuid.UUID) (*entity.Contract, error) {
	c, err := scanContract(t.tx.QueryRow(ctx, `SELECT `+contractCols+` FROM job.contracts c
		WHERE c.job_id = $1 AND c.status IN ('draft','sent','signed') FOR UPDATE`, jobID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LiveContractForJob: %w", err)
	}
	return c, nil
}

// HasSentContract reports whether the job has a contract waiting for signatures (the NDA lock, D10).
func (t *Tx) HasSentContract(ctx context.Context, jobID uuid.UUID) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM job.contracts WHERE job_id = $1 AND status = 'sent')`,
		jobID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.HasSentContract: %w", err)
	}
	return ok, nil
}

// LatestContractForJob locks the job's most recent contract, whatever its status (ErrNotFound when it has none).
func (t *Tx) LatestContractForJob(ctx context.Context, jobID uuid.UUID) (*entity.Contract, error) {
	c, err := scanContract(t.tx.QueryRow(ctx, `SELECT `+contractCols+` FROM job.contracts c
		WHERE c.job_id = $1 ORDER BY c.created_at DESC, c.id DESC LIMIT 1 FOR UPDATE`, jobID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LatestContractForJob: %w", err)
	}
	return c, nil
}

// terminatedOnSQL: accountID was the freelancer of a contract of the job that was terminated.
const terminatedOnSQL = `SELECT EXISTS (SELECT 1 FROM job.contracts
	WHERE job_id = $1 AND freelancer_id = $2 AND status = 'terminated')`

// TerminatedOn reports whether accountID was the freelancer of a terminated contract of the job: they
// may not come back to it (plan 2026-10-22-dot3-phan-b, Q7, Q8).
func (s *Store) TerminatedOn(ctx context.Context, jobID, accountID uuid.UUID) (bool, error) {
	var ok bool
	if err := s.pool.QueryRow(ctx, terminatedOnSQL, jobID, accountID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Store.TerminatedOn: %w", err)
	}
	return ok, nil
}

// TerminatedOn is Store.TerminatedOn inside a transaction.
func (t *Tx) TerminatedOn(ctx context.Context, jobID, accountID uuid.UUID) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, terminatedOnSQL, jobID, accountID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.TerminatedOn: %w", err)
	}
	return ok, nil
}

// TerminatedAmong returns which of ids were the freelancer of a terminated contract of the job.
func (t *Tx) TerminatedAmong(ctx context.Context, jobID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]bool, error) {
	rows, err := t.tx.Query(ctx, `SELECT DISTINCT freelancer_id FROM job.contracts
		WHERE job_id = $1 AND status = 'terminated' AND freelancer_id = ANY($2)`, jobID, ids)
	if err != nil {
		return nil, fmt.Errorf("Tx.TerminatedAmong: %w", err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.TerminatedAmong: %w", err)
	}
	out := make(map[uuid.UUID]bool, len(found))
	for _, id := range found {
		out[id] = true
	}
	return out, nil
}

// ErrNoteExists is returned by InsertTerminationNote when the contract already has a note of that kind.
var ErrNoteExists = errors.New("termination note exists")

// InsertTerminationNote appends one termination note; a second of the same kind is ErrNoteExists.
func (t *Tx) InsertTerminationNote(ctx context.Context, n *entity.TerminationNote) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO job.contract_termination_notes (id, contract_id, kind, role, account_id,
		reason_code, text, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
		n.ID, n.ContractID, n.Kind, n.Role, n.AccountID, n.ReasonCode, n.Text, n.At)
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return fmt.Errorf("Tx.InsertTerminationNote: %w", ErrNoteExists)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertTerminationNote: %w", err)
	}
	return nil
}

// TerminationNotes lists a contract's termination notes, the termination first.
func (s *Store) TerminationNotes(ctx context.Context, contractID uuid.UUID) ([]entity.TerminationNote, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, contract_id, kind, role, account_id, reason_code, text, at
		FROM job.contract_termination_notes WHERE contract_id = $1 ORDER BY at, kind DESC`, contractID)
	if err != nil {
		return nil, fmt.Errorf("Store.TerminationNotes: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.TerminationNote, error) {
		var n entity.TerminationNote
		err := r.Scan(&n.ID, &n.ContractID, &n.Kind, &n.Role, &n.AccountID, &n.ReasonCode, &n.Text, &n.At)
		return n, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.TerminationNotes: %w", err)
	}
	return out, nil
}

// InsertJobReopening appends the record of one reopening.
func (t *Tx) InsertJobReopening(ctx context.Context, r *entity.JobReopening) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.job_reopenings (id, job_id, contract_id, actor_id, deadline_before,
		deadline_after, at) VALUES ($1,$2,$3,$4,nullif($5,'')::date,$6::date,$7)`,
		r.ID, r.JobID, r.ContractID, r.ActorID, r.DeadlineBefore, r.DeadlineAfter, r.At); err != nil {
		return fmt.Errorf("Tx.InsertJobReopening: %w", err)
	}
	return nil
}

// ReopenedAfter reports whether the job was already reopened after the terminated contract contractID.
func (t *Tx) ReopenedAfter(ctx context.Context, contractID uuid.UUID) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM job.job_reopenings WHERE contract_id = $1)`, contractID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.ReopenedAfter: %w", err)
	}
	return ok, nil
}

// HiredOn reports whether accountID is the freelancer of the job's signed or completed contract: a
// completed contract keeps the brief readable for the freelancer who did the work.
func (s *Store) HiredOn(ctx context.Context, jobID, accountID uuid.UUID) (bool, error) {
	var ok bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM job.contracts
		WHERE job_id = $1 AND freelancer_id = $2 AND status IN ('signed','completed'))`, jobID, accountID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Store.HiredOn: %w", err)
	}
	return ok, nil
}

func (s *Store) contracts(ctx context.Context, op, sql string, args ...any) ([]*entity.Contract, error) {
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, fmt.Errorf("Store.%s: %w", op, err)
	}
	cs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Contract, error) { return scanContract(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.%s: %w", op, err)
	}
	return cs, nil
}

// ContractsForJob lists every contract of a job, newest first.
func (s *Store) ContractsForJob(ctx context.Context, jobID uuid.UUID) ([]*entity.Contract, error) {
	return s.contracts(ctx, "ContractsForJob", `SELECT `+contractCols+` FROM job.contracts c
		WHERE c.job_id = $1 ORDER BY c.created_at DESC, c.id DESC LIMIT $2`, jobID, maxContractList)
}

// ContractWithJob is a contract and the title of its job.
type ContractWithJob struct {
	Contract *entity.Contract
	JobTitle string
}

// ContractWithJobByID reads one contract and its job's title (a soft-deleted job keeps its title here).
func (s *Store) ContractWithJobByID(ctx context.Context, id uuid.UUID) (*ContractWithJob, error) {
	var out ContractWithJob
	c, err := scanContract(s.pool.QueryRow(ctx, `SELECT `+contractCols+`, j.title FROM job.contracts c
		JOIN job.jobs j ON j.id = c.job_id WHERE c.id = $1`, id), &out.JobTitle)
	if err != nil {
		return nil, fmt.Errorf("Store.ContractWithJobByID: %w", err)
	}
	out.Contract = c
	return &out, nil
}

// ContractsOf lists an account's contracts as client or as freelancer, newest first. A freelancer
// only sees contracts that were sent at least once (D6).
func (s *Store) ContractsOf(ctx context.Context, accountID uuid.UUID, asClient bool) ([]ContractWithJob, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+contractCols+`, j.title FROM job.contracts c JOIN job.jobs j ON j.id = c.job_id
		WHERE CASE WHEN $2 THEN c.client_id = $1 ELSE c.freelancer_id = $1 AND c.sent_at IS NOT NULL END
		ORDER BY c.created_at DESC, c.id DESC LIMIT $3`, accountID, asClient, maxContractList)
	if err != nil {
		return nil, fmt.Errorf("Store.ContractsOf: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (ContractWithJob, error) {
		var cw ContractWithJob
		c, err := scanContract(r, &cw.JobTitle)
		cw.Contract = c
		return cw, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.ContractsOf: %w", err)
	}
	return out, nil
}

// --- milestones

const milestoneCols = `id, seq, title, amount_vnd, to_char(due_date,'YYYY-MM-DD'), review_days, max_revisions, acceptance_criteria`

func collectMilestones(rows pgx.Rows) ([]entity.Milestone, error) {
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Milestone, error) {
		var m entity.Milestone
		return m, r.Scan(&m.ID, &m.Seq, &m.Title, &m.AmountVND, &m.DueDate, &m.ReviewDays, &m.MaxRevisions, &m.AcceptanceCriteria)
	})
}

// ReplaceMilestones replaces a contract's milestones with ms (seq is their position, from 1).
func (t *Tx) ReplaceMilestones(ctx context.Context, contractID uuid.UUID, ms []entity.Milestone) error {
	if _, err := t.tx.Exec(ctx, `DELETE FROM job.contract_milestones WHERE contract_id = $1`, contractID); err != nil {
		return fmt.Errorf("Tx.ReplaceMilestones: %w", err)
	}
	for i := range ms {
		ms[i].Seq = i + 1
		if _, err := t.tx.Exec(ctx, `INSERT INTO job.contract_milestones
				(id, contract_id, seq, title, amount_vnd, due_date, review_days, max_revisions, acceptance_criteria)
			VALUES ($1,$2,$3,$4,$5,$6::date,$7,$8,$9)`,
			ms[i].ID, contractID, ms[i].Seq, ms[i].Title, ms[i].AmountVND, ms[i].DueDate, ms[i].ReviewDays, ms[i].MaxRevisions,
			orNull(ms[i].AcceptanceCriteria)); err != nil {
			return fmt.Errorf("Tx.ReplaceMilestones: %w", err)
		}
	}
	return nil
}

// orNull is v, or SQL NULL when v is empty (contract-v1 milestones and reviews store NULL, not []).
func orNull[T any](v []T) any {
	if len(v) == 0 {
		return nil
	}
	return v
}

// Milestones reads a contract's milestones in order.
func (t *Tx) Milestones(ctx context.Context, contractID uuid.UUID) ([]entity.Milestone, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+milestoneCols+` FROM job.contract_milestones WHERE contract_id = $1 ORDER BY seq`, contractID)
	if err != nil {
		return nil, fmt.Errorf("Tx.Milestones: %w", err)
	}
	ms, err := collectMilestones(rows)
	if err != nil {
		return nil, fmt.Errorf("Tx.Milestones: %w", err)
	}
	return ms, nil
}

// Milestones is Tx.Milestones outside a transaction.
func (s *Store) Milestones(ctx context.Context, contractID uuid.UUID) ([]entity.Milestone, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+milestoneCols+` FROM job.contract_milestones WHERE contract_id = $1 ORDER BY seq`, contractID)
	if err != nil {
		return nil, fmt.Errorf("Store.Milestones: %w", err)
	}
	ms, err := collectMilestones(rows)
	if err != nil {
		return nil, fmt.Errorf("Store.Milestones: %w", err)
	}
	return ms, nil
}

// --- parties

func collectParties(rows pgx.Rows) ([]entity.ContractParty, error) {
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.ContractParty, error) {
		var p entity.ContractParty
		return p, r.Scan(&p.Role, &p.AccountID, &p.LegalName, &p.Address, &p.Background, &p.UpdatedAt)
	})
}

const partyCols = `role, account_id, legal_name, address, background, updated_at`

// UpsertParty writes one side's legal identity.
func (t *Tx) UpsertParty(ctx context.Context, contractID uuid.UUID, p *entity.ContractParty) error {
	bg := p.Background
	if bg == nil {
		bg = []entity.BackgroundItem{}
	}
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.contract_parties (contract_id, role, account_id, legal_name, address, background, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)
		ON CONFLICT (contract_id, role) DO UPDATE SET account_id = $3, legal_name = $4, address = $5, background = $6, updated_at = $7`,
		contractID, p.Role, p.AccountID, p.LegalName, p.Address, bg, p.UpdatedAt); err != nil {
		return fmt.Errorf("Tx.UpsertParty: %w", err)
	}
	return nil
}

// Parties reads both sides (client first).
func (t *Tx) Parties(ctx context.Context, contractID uuid.UUID) ([]entity.ContractParty, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+partyCols+` FROM job.contract_parties WHERE contract_id = $1 ORDER BY role`, contractID)
	if err != nil {
		return nil, fmt.Errorf("Tx.Parties: %w", err)
	}
	ps, err := collectParties(rows)
	if err != nil {
		return nil, fmt.Errorf("Tx.Parties: %w", err)
	}
	return ps, nil
}

// Parties is Tx.Parties outside a transaction.
func (s *Store) Parties(ctx context.Context, contractID uuid.UUID) ([]entity.ContractParty, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+partyCols+` FROM job.contract_parties WHERE contract_id = $1 ORDER BY role`, contractID)
	if err != nil {
		return nil, fmt.Errorf("Store.Parties: %w", err)
	}
	ps, err := collectParties(rows)
	if err != nil {
		return nil, fmt.Errorf("Store.Parties: %w", err)
	}
	return ps, nil
}

// --- versions, signatures, status log (append-only)

// InsertContractVersion stores one version of the text.
func (t *Tx) InsertContractVersion(ctx context.Context, v *entity.ContractVersion) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.contract_versions (contract_id, version, terms, doc_text, contract_hash, created_by_role, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`, v.ContractID, v.Version, json.RawMessage(v.Terms), v.DocText, v.ContractHash,
		v.CreatedByRole, v.CreatedAt); err != nil {
		return fmt.Errorf("Tx.InsertContractVersion: %w", err)
	}
	return nil
}

// ContractVersion reads one version (ErrNotFound when it does not exist).
func (s *Store) ContractVersion(ctx context.Context, contractID uuid.UUID, version int) (*entity.ContractVersion, error) {
	var v entity.ContractVersion
	err := s.pool.QueryRow(ctx, `SELECT contract_id, version, terms, doc_text, contract_hash, created_by_role, created_at
		FROM job.contract_versions WHERE contract_id = $1 AND version = $2`, contractID, version).
		Scan(&v.ContractID, &v.Version, &v.Terms, &v.DocText, &v.ContractHash, &v.CreatedByRole, &v.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("Store.ContractVersion: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("Store.ContractVersion: %w", err)
	}
	return &v, nil
}

const signatureCols = `contract_id, version, contract_hash, account_id, role, signed_at, coalesce(host(ip),''), user_agent`

func scanSignature(row pgx.Row) (entity.ContractSignature, error) {
	var s entity.ContractSignature
	err := row.Scan(&s.ContractID, &s.Version, &s.ContractHash, &s.AccountID, &s.Role, &s.SignedAt, &s.IP, &s.UserAgent)
	return s, err
}

// InsertSignature records a signature and returns the stored row: signing the same version twice
// keeps the first row. The caller holds the contract row lock, so no identical insert races it.
func (t *Tx) InsertSignature(ctx context.Context, s *entity.ContractSignature) (*entity.ContractSignature, error) {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.contract_signatures (contract_id, version, contract_hash, account_id, role, signed_at, ip, user_agent)
		VALUES ($1,$2,$3,$4,$5,$6,nullif($7,'')::inet,$8) ON CONFLICT (contract_id, version, role) DO NOTHING`,
		s.ContractID, s.Version, s.ContractHash, s.AccountID, s.Role, s.SignedAt, s.IP, s.UserAgent); err != nil {
		return nil, fmt.Errorf("Tx.InsertSignature: %w", err)
	}
	out, err := scanSignature(t.tx.QueryRow(ctx, `SELECT `+signatureCols+` FROM job.contract_signatures
		WHERE contract_id = $1 AND version = $2 AND role = $3`, s.ContractID, s.Version, s.Role))
	if err != nil {
		return nil, fmt.Errorf("Tx.InsertSignature: %w", err)
	}
	return &out, nil
}

func collectSignatures(rows pgx.Rows) ([]entity.ContractSignature, error) {
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.ContractSignature, error) { return scanSignature(r) })
}

// Signatures reads the signatures of one version of a contract.
func (t *Tx) Signatures(ctx context.Context, contractID uuid.UUID, version int) ([]entity.ContractSignature, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+signatureCols+` FROM job.contract_signatures
		WHERE contract_id = $1 AND version = $2 ORDER BY role`, contractID, version)
	if err != nil {
		return nil, fmt.Errorf("Tx.Signatures: %w", err)
	}
	out, err := collectSignatures(rows)
	if err != nil {
		return nil, fmt.Errorf("Tx.Signatures: %w", err)
	}
	return out, nil
}

// Signatures is Tx.Signatures outside a transaction.
func (s *Store) Signatures(ctx context.Context, contractID uuid.UUID, version int) ([]entity.ContractSignature, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+signatureCols+` FROM job.contract_signatures
		WHERE contract_id = $1 AND version = $2 ORDER BY role`, contractID, version)
	if err != nil {
		return nil, fmt.Errorf("Store.Signatures: %w", err)
	}
	out, err := collectSignatures(rows)
	if err != nil {
		return nil, fmt.Errorf("Store.Signatures: %w", err)
	}
	return out, nil
}

// LogContractStatus appends one status change.
func (t *Tx) LogContractStatus(ctx context.Context, contractID uuid.UUID, from, to, actorRole, reason string, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.contract_status_log (contract_id, from_status, to_status, actor_role, reason, at)
		VALUES ($1,$2,$3,$4,$5,$6)`, contractID, from, to, actorRole, reason, at); err != nil {
		return fmt.Errorf("Tx.LogContractStatus: %w", err)
	}
	return nil
}
