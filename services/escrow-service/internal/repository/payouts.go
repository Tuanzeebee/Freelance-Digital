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

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// ErrRefundExceedsPayment: the refunds_within_payment trigger refused a
// refund that would give back more than the payment brought in.
var ErrRefundExceedsPayment = errors.New("refunds would exceed the payment amount")

func violates(err error, constraint string) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.ConstraintName == constraint
}

// querier is what the pool and a transaction both offer, so reads are
// written once and used either way.
type querier interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
}

func bigOf(s string) (*big.Int, error) {
	v, ok := new(big.Int).SetString(s, 10)
	if !ok {
		return nil, fmt.Errorf("bad numeric %q", s)
	}
	return v, nil
}

// --- payout accounts

const accountColumns = `id, seller_id, kind, coalesce(bank_bin,''), account_number_enc, coalesce(account_number_last4,''),
	coalesce(account_name,''), coalesce(wallet_address,''), created_at`

func scanAccount(row pgx.Row) (*entity.PayoutAccount, error) {
	var a entity.PayoutAccount
	err := row.Scan(&a.ID, &a.SellerID, &a.Kind, &a.BankBIN, &a.AccountNumberEnc, &a.Last4, &a.AccountName, &a.WalletAddress, &a.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	return &a, err
}

func activeAccount(ctx context.Context, q querier, sellerID uuid.UUID, kind string) (*entity.PayoutAccount, error) {
	a, err := scanAccount(q.QueryRow(ctx, `SELECT `+accountColumns+` FROM escrow.payout_accounts
		WHERE seller_id = $1 AND kind = $2 AND deleted_at IS NULL`, sellerID, kind))
	if err != nil {
		return nil, fmt.Errorf("activeAccount: %w", err)
	}
	return a, nil
}

// ActivePayoutAccount returns the seller's current account of a kind.
func (s *Store) ActivePayoutAccount(ctx context.Context, sellerID uuid.UUID, kind string) (*entity.PayoutAccount, error) {
	return activeAccount(ctx, s.pool, sellerID, kind)
}

// ActivePayoutAccount is the in-transaction read used when paying.
func (t *Tx) ActivePayoutAccount(ctx context.Context, sellerID uuid.UUID, kind string) (*entity.PayoutAccount, error) {
	return activeAccount(ctx, t.tx, sellerID, kind)
}

// PayoutAccounts lists a seller's active accounts.
func (s *Store) PayoutAccounts(ctx context.Context, sellerID uuid.UUID) ([]entity.PayoutAccount, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+accountColumns+` FROM escrow.payout_accounts
		WHERE seller_id = $1 AND deleted_at IS NULL ORDER BY kind`, sellerID)
	if err != nil {
		return nil, fmt.Errorf("Store.PayoutAccounts: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.PayoutAccount, error) {
		a, err := scanAccount(r)
		if err != nil {
			return entity.PayoutAccount{}, err
		}
		return *a, nil
	})
	if err != nil {
		return nil, fmt.Errorf("Store.PayoutAccounts: %w", err)
	}
	return out, nil
}

// ReplacePayoutAccount makes a the seller's active account of its kind; the
// previous one is soft-deleted (paid payouts keep referencing it).
func (t *Tx) ReplacePayoutAccount(ctx context.Context, a *entity.PayoutAccount) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.payout_accounts SET deleted_at = now()
		WHERE seller_id = $1 AND kind = $2 AND deleted_at IS NULL`, a.SellerID, a.Kind); err != nil {
		return fmt.Errorf("Tx.ReplacePayoutAccount: %w", err)
	}
	if _, err := t.tx.Exec(ctx, `INSERT INTO escrow.payout_accounts (id, seller_id, kind, bank_bin, account_number_enc,
			account_number_last4, account_name, wallet_address, created_at)
		VALUES ($1,$2,$3,nullif($4,''),$5,nullif($6,''),nullif($7,''),nullif($8,''),$9)`,
		a.ID, a.SellerID, a.Kind, a.BankBIN, a.AccountNumberEnc, a.Last4, a.AccountName, a.WalletAddress, a.CreatedAt); err != nil {
		return fmt.Errorf("Tx.ReplacePayoutAccount: %w", err)
	}
	return nil
}

// DeletePayoutAccount soft-deletes one of the seller's accounts.
func (s *Store) DeletePayoutAccount(ctx context.Context, sellerID, id uuid.UUID) (bool, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE escrow.payout_accounts SET deleted_at = now()
		WHERE id = $1 AND seller_id = $2 AND deleted_at IS NULL`, id, sellerID)
	if err != nil {
		return false, fmt.Errorf("Store.DeletePayoutAccount: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// --- payouts

const payoutColumns = `p.id, p.order_id, p.kind, p.seller_id, p.currency, p.amount::text, p.status, p.account_id,
	coalesce(p.executed_ref,''), p.executed_at, p.created_at`

type scanner interface{ Scan(dest ...any) error }

func scanPayout(row scanner, extra ...any) (*entity.Payout, error) {
	var p entity.Payout
	var amount string
	err := row.Scan(append([]any{&p.ID, &p.OrderID, &p.Kind, &p.SellerID, &p.Currency, &amount, &p.Status, &p.AccountID,
		&p.ExecutedRef, &p.ExecutedAt, &p.CreatedAt}, extra...)...)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if p.Amount, err = bigOf(amount); err != nil {
		return nil, err
	}
	return &p, nil
}

// InsertPayout schedules a payout; UNIQUE(order_id, kind) makes it once per order.
func (t *Tx) InsertPayout(ctx context.Context, p *entity.Payout) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO escrow.payouts (id, order_id, kind, seller_id, currency, amount, created_at)
		VALUES ($1,$2,$3,$4,$5,$6::numeric,$7)`, p.ID, p.OrderID, p.Kind, p.SellerID, p.Currency, p.Amount.String(), p.CreatedAt); err != nil {
		return fmt.Errorf("Tx.InsertPayout: %w", err)
	}
	return nil
}

// LockPayout reads a payout FOR UPDATE.
func (t *Tx) LockPayout(ctx context.Context, id uuid.UUID) (*entity.Payout, error) {
	p, err := scanPayout(t.tx.QueryRow(ctx, `SELECT `+payoutColumns+` FROM escrow.payouts p WHERE p.id = $1 FOR UPDATE`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockPayout: %w", err)
	}
	return p, nil
}

// MarkPayoutPaid records the manual execution.
// adminID is nil when the provider executor paid it.
func (t *Tx) MarkPayoutPaid(ctx context.Context, id, accountID uuid.UUID, adminID *uuid.UUID, ref string, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.payouts SET status = 'PAID', account_id = $2, executed_by = $3,
		executed_ref = $4, executed_at = $5 WHERE id = $1`, id, accountID, adminID, ref, at); err != nil {
		return fmt.Errorf("Tx.MarkPayoutPaid: %w", err)
	}
	return nil
}

// GetPayout reads a payout without locking it.
func (s *Store) GetPayout(ctx context.Context, id uuid.UUID) (*entity.Payout, error) {
	p, err := scanPayout(s.pool.QueryRow(ctx, `SELECT `+payoutColumns+` FROM escrow.payouts p WHERE p.id = $1`, id))
	if err != nil {
		return nil, fmt.Errorf("Store.GetPayout: %w", err)
	}
	return p, nil
}

// PayoutItem is a payout with the account it goes (or went) to; Account is
// nil while the seller has not added one.
type PayoutItem struct {
	Payout  *entity.Payout
	Account *entity.PayoutAccount
}

// ListPayouts returns payouts by status (admin queue), oldest first.
func (s *Store) ListPayouts(ctx context.Context, status string, limit int) ([]PayoutItem, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+payoutColumns+`, a.id, coalesce(a.kind,''), coalesce(a.bank_bin,''),
			coalesce(a.account_number_last4,''), coalesce(a.account_name,''), coalesce(a.wallet_address,'')
		FROM escrow.payouts p
		LEFT JOIN escrow.payout_accounts a ON (p.account_id IS NOT NULL AND a.id = p.account_id)
			OR (p.account_id IS NULL AND a.seller_id = p.seller_id AND a.deleted_at IS NULL
				AND a.kind = CASE p.currency WHEN 'VND' THEN 'BANK' ELSE 'EVM' END)
		WHERE p.status = $1 ORDER BY p.created_at, p.id LIMIT $2`, status, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.ListPayouts: %w", err)
	}
	defer rows.Close()
	var out []PayoutItem
	for rows.Next() {
		var accID *uuid.UUID
		var a entity.PayoutAccount
		p, err := scanPayout(rows, &accID, &a.Kind, &a.BankBIN, &a.Last4, &a.AccountName, &a.WalletAddress)
		if err != nil {
			return nil, fmt.Errorf("Store.ListPayouts: %w", err)
		}
		it := PayoutItem{Payout: p}
		if accID != nil {
			a.ID, a.SellerID = *accID, p.SellerID
			it.Account = &a
		}
		out = append(out, it)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Store.ListPayouts: %w", err)
	}
	return out, nil
}

// --- holdbacks

// InsertHoldback starts holding part of an order's seller_net.
func (t *Tx) InsertHoldback(ctx context.Context, h *entity.Holdback) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO escrow.holdbacks (order_id, currency, amount, release_at)
		VALUES ($1,$2,$3::numeric,$4)`, h.OrderID, h.Currency, h.Amount.String(), h.ReleaseAt); err != nil {
		return fmt.Errorf("Tx.InsertHoldback: %w", err)
	}
	return nil
}

// LockHoldback reads an order's holdback FOR UPDATE (ErrNotFound: none was kept).
func (t *Tx) LockHoldback(ctx context.Context, orderID uuid.UUID) (*entity.Holdback, error) {
	var h entity.Holdback
	var amount, clawed string
	err := t.tx.QueryRow(ctx, `SELECT order_id, currency, amount::text, clawed_amount::text, status, release_at
		FROM escrow.holdbacks WHERE order_id = $1 FOR UPDATE`, orderID).
		Scan(&h.OrderID, &h.Currency, &amount, &clawed, &h.Status, &h.ReleaseAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("Tx.LockHoldback: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.LockHoldback: %w", err)
	}
	if h.Amount, err = bigOf(amount); err != nil {
		return nil, fmt.Errorf("Tx.LockHoldback: %w", err)
	}
	if h.ClawedAmount, err = bigOf(clawed); err != nil {
		return nil, fmt.Errorf("Tx.LockHoldback: %w", err)
	}
	return &h, nil
}

// SaveHoldback writes a holdback's remaining amount and status.
func (t *Tx) SaveHoldback(ctx context.Context, h *entity.Holdback, releasedPayoutID *uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.holdbacks SET amount = $2::numeric, clawed_amount = $3::numeric,
		status = $4, released_payout_id = coalesce($5, released_payout_id) WHERE order_id = $1`,
		h.OrderID, h.Amount.String(), h.ClawedAmount.String(), h.Status, releasedPayoutID); err != nil {
		return fmt.Errorf("Tx.SaveHoldback: %w", err)
	}
	return nil
}

// DueHoldbacks returns orders whose holdback may be released now.
func (s *Store) DueHoldbacks(ctx context.Context, now time.Time, limit int) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT order_id FROM escrow.holdbacks h
		WHERE status = 'HELD' AND release_at <= $1
		  AND NOT EXISTS (SELECT 1 FROM escrow.violation_actions v
		                  WHERE v.order_id = h.order_id AND v.action = 'clawback_pending')
		  AND NOT EXISTS (SELECT 1 FROM escrow.post_release_claims c
		                  WHERE c.order_id = h.order_id AND c.status = 'OPEN')
		ORDER BY release_at LIMIT $2`, now, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.DueHoldbacks: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Store.DueHoldbacks: %w", err)
	}
	return ids, nil
}

// --- refunds

const refundColumns = `r.id, r.order_id, r.payment_id, p.payment_rail, r.currency, r.amount::text, r.reason, r.status,
	coalesce(r.executed_ref,''), r.executed_at, r.created_at`

func scanRefund(row scanner) (*entity.Refund, error) {
	var r entity.Refund
	var amount string
	err := row.Scan(&r.ID, &r.OrderID, &r.PaymentID, &r.Rail, &r.Currency, &amount, &r.Reason, &r.Status,
		&r.ExecutedRef, &r.ExecutedAt, &r.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if r.Amount, err = bigOf(amount); err != nil {
		return nil, err
	}
	return &r, nil
}

// LockRefund reads a refund FOR UPDATE.
func (t *Tx) LockRefund(ctx context.Context, id uuid.UUID) (*entity.Refund, error) {
	r, err := scanRefund(t.tx.QueryRow(ctx, `SELECT `+refundColumns+` FROM escrow.refunds r
		JOIN escrow.payments p ON p.id = r.payment_id WHERE r.id = $1 FOR UPDATE OF r`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockRefund: %w", err)
	}
	return r, nil
}

// MarkRefundExecuted records the manual execution.
// adminID is nil when the relayer executed it on chain (ADR-054).
func (t *Tx) MarkRefundExecuted(ctx context.Context, id uuid.UUID, adminID *uuid.UUID, ref string, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.refunds SET status = 'REFUNDED', executed_by = $2, executed_ref = $3,
		executed_at = $4 WHERE id = $1`, id, adminID, ref, at); err != nil {
		return fmt.Errorf("Tx.MarkRefundExecuted: %w", err)
	}
	return nil
}

// RefundedTotal is what has actually been paid back on a payment.
func (t *Tx) RefundedTotal(ctx context.Context, paymentID uuid.UUID) (*big.Int, error) {
	var s string
	if err := t.tx.QueryRow(ctx, `SELECT coalesce(sum(amount),0)::text FROM escrow.refunds
		WHERE payment_id = $1 AND status = 'REFUNDED'`, paymentID).Scan(&s); err != nil {
		return nil, fmt.Errorf("Tx.RefundedTotal: %w", err)
	}
	return bigOf(s)
}

// ListRefunds returns refunds by status (admin queue), oldest first.
func (s *Store) ListRefunds(ctx context.Context, status string, limit int) ([]entity.Refund, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+refundColumns+` FROM escrow.refunds r
		JOIN escrow.payments p ON p.id = r.payment_id WHERE r.status = $1 ORDER BY r.created_at, r.id LIMIT $2`, status, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.ListRefunds: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Refund, error) {
		v, err := scanRefund(r)
		if err != nil {
			return entity.Refund{}, err
		}
		return *v, nil
	})
	if err != nil {
		return nil, fmt.Errorf("Store.ListRefunds: %w", err)
	}
	return out, nil
}

// RefundDestination is where a refund goes: the source payment's payer.
type RefundDestination struct {
	Refund          *entity.Refund
	PayerAccountEnc []byte
	PayerNameEnc    []byte
	PayerWallet     string
	ProviderTxnID   string
}

// GetRefundDestination reads a refund with its sealed source-payment payer.
func (s *Store) GetRefundDestination(ctx context.Context, id uuid.UUID) (*RefundDestination, error) {
	d := RefundDestination{}
	var r entity.Refund
	var amount string
	err := s.pool.QueryRow(ctx, `SELECT `+refundColumns+`, p.payer_account_enc, p.payer_name_enc,
			coalesce(p.payer_wallet,''), p.provider_txn_id
		FROM escrow.refunds r JOIN escrow.payments p ON p.id = r.payment_id WHERE r.id = $1`, id).
		Scan(&r.ID, &r.OrderID, &r.PaymentID, &r.Rail, &r.Currency, &amount, &r.Reason, &r.Status,
			&r.ExecutedRef, &r.ExecutedAt, &r.CreatedAt, &d.PayerAccountEnc, &d.PayerNameEnc, &d.PayerWallet, &d.ProviderTxnID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("Store.GetRefundDestination: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("Store.GetRefundDestination: %w", err)
	}
	if r.Amount, err = bigOf(amount); err != nil {
		return nil, fmt.Errorf("Store.GetRefundDestination: %w", err)
	}
	d.Refund = &r
	return &d, nil
}

// LogPIIAccess records that an admin was shown decrypted payer/payee data.
func (s *Store) LogPIIAccess(ctx context.Context, adminID uuid.UUID, subject string, subjectID uuid.UUID) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO escrow.pii_access_log (admin_id, subject, subject_id) VALUES ($1,$2,$3)`,
		adminID, subject, subjectID); err != nil {
		return fmt.Errorf("Store.LogPIIAccess: %w", err)
	}
	return nil
}
