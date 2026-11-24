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

// InsertPayment appends one payment record.
func (t *Tx) InsertPayment(ctx context.Context, p *entity.MilestonePayment) error {
	var method, reference, paidOn, reason *string
	var amount *int64
	// a declaration, and a receipt the freelancer records with no declaration (0027), carry the evidence
	if p.Kind == "declared" || (p.Kind == "confirmed" && p.DeclarationID == nil) {
		method, reference, paidOn, amount = &p.Method, &p.Reference, &p.PaidOn, &p.AmountVND
	}
	if p.Kind == "contested" {
		reason = &p.Reason
	}
	_, err := t.tx.Exec(ctx, `INSERT INTO job.milestone_payments (id, contract_id, milestone_seq, kind, account_id, declaration_id,
		method, reference, paid_on, amount_vnd, note, reason, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::date,$10,$11,$12,$13)`,
		p.ID, p.ContractID, p.MilestoneSeq, p.Kind, p.AccountID, p.DeclarationID, method, reference, paidOn, amount, p.Note, reason, p.At)
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return fmt.Errorf("Tx.InsertPayment: %w", ErrDeclarationAnswered)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertPayment: %w", err)
	}
	return nil
}

const paymentSQL = `SELECT id, contract_id, milestone_seq, kind, account_id, declaration_id, coalesce(method,''), coalesce(reference,''),
	coalesce(to_char(paid_on,'YYYY-MM-DD'),''), coalesce(amount_vnd,0), note, coalesce(reason,''), at
	FROM job.milestone_payments WHERE contract_id = $1 ORDER BY at, id`

func collectPayments(rows pgx.Rows) ([]entity.MilestonePayment, error) {
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.MilestonePayment, error) {
		var p entity.MilestonePayment
		err := r.Scan(&p.ID, &p.ContractID, &p.MilestoneSeq, &p.Kind, &p.AccountID, &p.DeclarationID, &p.Method, &p.Reference,
			&p.PaidOn, &p.AmountVND, &p.Note, &p.Reason, &p.At)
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
