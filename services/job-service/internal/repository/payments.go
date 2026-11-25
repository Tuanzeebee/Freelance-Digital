package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Milestone payment records (ADR-062 G6-G10, migration 0026). Append-only.

// ErrDeclarationAnswered: the declaration already has a confirmation or a contest (UNIQUE declaration_id).
var ErrDeclarationAnswered = errors.New("payment declaration already answered")

// ErrProofUsed: the proof image already backs another payment record (UNIQUE proof_id, 0029).
var ErrProofUsed = errors.New("payment proof already used")

// InsertPayment appends one payment record.
func (t *Tx) InsertPayment(ctx context.Context, p *entity.MilestonePayment) error {
	var method, reference, paidOn, reason *string
	var amount *int64
	// a declaration, and a receipt the freelancer records with no declaration (0027), carry the evidence
	if p.Kind == "declared" || (p.Kind == "confirmed" && p.DeclarationID == nil) {
		method, reference, paidOn, amount = &p.Method, &p.Reference, &p.PaidOn, &p.AmountVND
		if p.Reference == "" { // a proof image stands for the reference (0029)
			reference = nil
		}
	}
	if p.Kind == "contested" {
		reason = &p.Reason
	}
	_, err := t.tx.Exec(ctx, `INSERT INTO job.milestone_payments (id, contract_id, milestone_seq, kind, account_id, declaration_id,
		method, reference, paid_on, amount_vnd, note, reason, at, proof_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10,$11,$12,$13,$14)`,
		p.ID, p.ContractID, p.MilestoneSeq, p.Kind, p.AccountID, p.DeclarationID, method, reference, paidOn, amount, p.Note, reason, p.At, p.ProofID)
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" && pg.ConstraintName == "milestone_payments_proof_id_key" {
		return fmt.Errorf("Tx.InsertPayment: %w", ErrProofUsed)
	}
	if errors.As(err, &pg) && pg.Code == "23505" {
		return fmt.Errorf("Tx.InsertPayment: %w", ErrDeclarationAnswered)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertPayment: %w", err)
	}
	return nil
}

const paymentSQL = `SELECT id, contract_id, milestone_seq, kind, account_id, declaration_id, coalesce(method,''), coalesce(reference,''),
	coalesce(to_char(paid_on,'YYYY-MM-DD'),''), coalesce(amount_vnd,0), note, coalesce(reason,''), at, proof_id
	FROM job.milestone_payments WHERE contract_id = $1 ORDER BY at, id`

func collectPayments(rows pgx.Rows) ([]entity.MilestonePayment, error) {
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.MilestonePayment, error) {
		var p entity.MilestonePayment
		err := r.Scan(&p.ID, &p.ContractID, &p.MilestoneSeq, &p.Kind, &p.AccountID, &p.DeclarationID, &p.Method, &p.Reference,
			&p.PaidOn, &p.AmountVND, &p.Note, &p.Reason, &p.At, &p.ProofID)
		return p, err
	})
}

// PaymentsFor lists a contract's payment records, oldest first, inside a transaction (after the contract lock).
func (t *Tx) PaymentsFor(ctx context.Context, contractID uuid.UUID) ([]entity.MilestonePayment, error) {
	rows, err := t.tx.Query(ctx, paymentSQL, contractID)
	if err != nil {
		return nil, fmt.Errorf("Tx.PaymentsFor: %w", err)
	}
	ps, err := collectPayments(rows)
	if err != nil {
		return nil, fmt.Errorf("Tx.PaymentsFor: %w", err)
	}
	return ps, nil
}

// PaymentsFor lists a contract's payment records, oldest first, for a view.
func (s *Store) PaymentsFor(ctx context.Context, contractID uuid.UUID) ([]entity.MilestonePayment, error) {
	rows, err := s.pool.Query(ctx, paymentSQL, contractID)
	if err != nil {
		return nil, fmt.Errorf("Store.PaymentsFor: %w", err)
	}
	ps, err := collectPayments(rows)
	if err != nil {
		return nil, fmt.Errorf("Store.PaymentsFor: %w", err)
	}
	return ps, nil
}

// --- payees and payment files (ADR-062 G15-G16, migration 0029)

// InsertPayee appends where the freelancer asks to be paid.
func (t *Tx) InsertPayee(ctx context.Context, p *entity.ContractPayee) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO job.contract_payees (id, contract_id, account_id, bank_bin, account_no, account_name, qr_id, at)
		VALUES ($1,$2,$3,nullif($4,''),nullif($5,''),nullif($6,''),$7,$8)`,
		p.ID, p.ContractID, p.AccountID, p.BankBIN, p.AccountNo, p.AccountName, p.QRID, p.At)
	if err != nil {
		return fmt.Errorf("Tx.InsertPayee: %w", err)
	}
	return nil
}

// Payee is the contract's current payee (the newest row), nil when the freelancer gave none.
func (s *Store) Payee(ctx context.Context, contractID uuid.UUID) (*entity.ContractPayee, error) {
	var p entity.ContractPayee
	err := s.pool.QueryRow(ctx, `SELECT id, contract_id, account_id, coalesce(bank_bin,''), coalesce(account_no,''),
		coalesce(account_name,''), qr_id, at FROM job.contract_payees WHERE contract_id = $1 ORDER BY at DESC, id DESC LIMIT 1`,
		contractID).Scan(&p.ID, &p.ContractID, &p.AccountID, &p.BankBIN, &p.AccountNo, &p.AccountName, &p.QRID, &p.At)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("Store.Payee: %w", err)
	}
	return &p, nil
}

// PaymentFile reads one live payment file (payment_proof or payee_qr) of a contract.
func (s *Store) PaymentFile(ctx context.Context, contractID, id uuid.UUID) (*entity.Attachment, error) {
	a, err := oneAttachment(s.pool.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE id = $1 AND contract_id = $2 AND purpose IN ('payment_proof','payee_qr') AND deleted_at IS NULL`, id, contractID))
	if err != nil {
		return nil, fmt.Errorf("Store.PaymentFile: %w", err)
	}
	return a, nil
}

// LockPaymentFile locks one live payment file of a contract, inside a transaction.
func (t *Tx) LockPaymentFile(ctx context.Context, contractID, id uuid.UUID) (*entity.Attachment, error) {
	a, err := oneAttachment(t.tx.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE id = $1 AND contract_id = $2 AND purpose IN ('payment_proof','payee_qr') AND deleted_at IS NULL FOR UPDATE`, id, contractID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockPaymentFile: %w", err)
	}
	return a, nil
}

// PaymentFileShared reports whether a payment file was put on the record: a payment's proof or a payee's QR.
// Only then does the other party see it.
func (s *Store) PaymentFileShared(ctx context.Context, id uuid.UUID) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM job.milestone_payments WHERE proof_id = $1)
		OR EXISTS (SELECT 1 FROM job.contract_payees WHERE qr_id = $1)`, id).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("Store.PaymentFileShared: %w", err)
	}
	return ok, nil
}

// CountPaymentFiles counts an uploader's live, non-rejected payment files on a contract (the upload cap).
func (t *Tx) CountPaymentFiles(ctx context.Context, contractID, uploader uuid.UUID) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT count(*) FROM job.attachments WHERE contract_id = $1 AND uploaded_by = $2
		AND purpose IN ('payment_proof','payee_qr') AND deleted_at IS NULL AND scan_status <> 'rejected'`, contractID, uploader).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.CountPaymentFiles: %w", err)
	}
	return n, nil
}
