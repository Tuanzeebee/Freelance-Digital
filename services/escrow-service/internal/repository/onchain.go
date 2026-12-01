package repository

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// SetSandbox applies account.sandbox_changed; an event older than the stored
// one changes nothing.
func (s *Store) SetSandbox(ctx context.Context, accountID uuid.UUID, sandbox bool, at time.Time) (bool, error) {
	tag, err := s.pool.Exec(ctx, `INSERT INTO escrow.sandbox_accounts (account_id, sandbox, updated_at)
		VALUES ($1,$2,$3)
		ON CONFLICT (account_id) DO UPDATE SET sandbox = EXCLUDED.sandbox, updated_at = EXCLUDED.updated_at
		WHERE escrow.sandbox_accounts.updated_at < EXCLUDED.updated_at`, accountID, sandbox, at)
	if err != nil {
		return false, fmt.Errorf("Store.SetSandbox: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// IsSandbox reports whether an account currently has the SANDBOX role.
func (s *Store) IsSandbox(ctx context.Context, accountID uuid.UUID) (bool, error) {
	return isSandbox(ctx, s.pool, accountID)
}

// IsSandbox is Store.IsSandbox on the transaction's own connection.
func (t *Tx) IsSandbox(ctx context.Context, accountID uuid.UUID) (bool, error) {
	return isSandbox(ctx, t.tx, accountID)
}

func isSandbox(ctx context.Context, q querier, accountID uuid.UUID) (bool, error) {
	var on bool
	err := q.QueryRow(ctx, `SELECT sandbox FROM escrow.sandbox_accounts WHERE account_id = $1`, accountID).Scan(&on)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("repository.isSandbox: %w", err)
	}
	return on, nil
}

// InsertContractOrder records that an order is held by the contract.
func (t *Tx) InsertContractOrder(ctx context.Context, c *entity.ContractOrder) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO escrow.contract_orders
		(order_id, chain_id, contract, seller_wallet, seller_account_id, quote_deadline, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7)`,
		c.OrderID, c.ChainID, c.Contract, c.SellerWallet, c.SellerAccountID, c.QuoteDeadline, c.CreatedAt); err != nil {
		return fmt.Errorf("Tx.InsertContractOrder: %w", err)
	}
	return nil
}

const contractOrderColumns = `order_id, chain_id, contract, seller_wallet, seller_account_id,
	quote_deadline, coalesce(quote_signature,''), created_at`

func scanContractOrder(row pgx.Row) (*entity.ContractOrder, error) {
	var c entity.ContractOrder
	err := row.Scan(&c.OrderID, &c.ChainID, &c.Contract, &c.SellerWallet, &c.SellerAccountID,
		&c.QuoteDeadline, &c.QuoteSignature, &c.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

// ContractOrder reads the contract row of an order (ErrNotFound for any other order).
func (s *Store) ContractOrder(ctx context.Context, orderID uuid.UUID) (*entity.ContractOrder, error) {
	c, err := scanContractOrder(s.pool.QueryRow(ctx, `SELECT `+contractOrderColumns+`
		FROM escrow.contract_orders WHERE order_id = $1`, orderID))
	if err != nil {
		return nil, fmt.Errorf("Store.ContractOrder: %w", err)
	}
	return c, nil
}

// ContractOrderTx reads the contract row inside a transaction.
func (t *Tx) ContractOrderTx(ctx context.Context, orderID uuid.UUID) (*entity.ContractOrder, error) {
	c, err := scanContractOrder(t.tx.QueryRow(ctx, `SELECT `+contractOrderColumns+`
		FROM escrow.contract_orders WHERE order_id = $1`, orderID))
	if err != nil {
		return nil, fmt.Errorf("Tx.ContractOrderTx: %w", err)
	}
	return c, nil
}

// SetQuoteSignature stores the first signature for a still-payable order.
func (s *Store) SetQuoteSignature(ctx context.Context, orderID uuid.UUID, sig string, now time.Time) (bool, error) {
	tag, err := s.pool.Exec(ctx, `UPDATE escrow.contract_orders c SET quote_signature = $2
		FROM escrow.orders o
		WHERE c.order_id = $1 AND o.id = c.order_id AND c.quote_signature IS NULL
		  AND o.status = 'AWAITING_PAYMENT' AND c.quote_deadline > $3`, orderID, sig, now)
	if err != nil {
		return false, fmt.Errorf("Store.SetQuoteSignature: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// EscrowLookups lists unpaid contract orders: those whose deal may exist on
// chain, including ones that expired recently (a deposit can land at the very
// end of the quote), and those still waiting for a signature.
func (s *Store) EscrowLookups(ctx context.Context, expiredSince time.Time, limit int) ([]entity.EscrowLookup, error) {
	rows, err := s.pool.Query(ctx, `SELECT o.id, c.chain_id, o.chain_ref, o.payer_wallet, c.seller_wallet,
			o.amount::text, c.quote_signature IS NOT NULL, c.quote_deadline
		FROM escrow.contract_orders c JOIN escrow.orders o ON o.id = c.order_id
		WHERE (o.status = 'AWAITING_PAYMENT' OR (o.status = 'EXPIRED' AND o.payment_expires_at > $1))
		  AND NOT EXISTS (SELECT 1 FROM escrow.payments p WHERE p.order_id = o.id)
		ORDER BY o.created_at DESC LIMIT $2`, expiredSince, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.EscrowLookups: %w", err)
	}
	defer rows.Close()
	var out []entity.EscrowLookup
	for rows.Next() {
		var l entity.EscrowLookup
		var amount string
		if err := rows.Scan(&l.OrderID, &l.ChainID, &l.ChainRef, &l.Buyer, &l.Seller, &amount, &l.QuoteSigned, &l.QuoteDeadline); err != nil {
			return nil, fmt.Errorf("Store.EscrowLookups: %w", err)
		}
		if l.Amount, err = bigOf(amount); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Store.EscrowLookups: %w", err)
	}
	return out, nil
}

// ConfirmOrderSubmissions marks the tx hashes reported for an order once its
// deposit is confirmed from contract state.
func (s *Store) ConfirmOrderSubmissions(ctx context.Context, orderID uuid.UUID, reason string) error {
	if _, err := s.pool.Exec(ctx, `UPDATE escrow.chain_submissions SET status = 'CONFIRMED', reason = $2
		WHERE order_id = $1 AND status = 'PENDING'`, orderID, reason); err != nil {
		return fmt.Errorf("Store.ConfirmOrderSubmissions: %w", err)
	}
	return nil
}

// PayoutsToDispatch lists scheduled payouts of contract orders with no dispatch yet.
func (s *Store) PayoutsToDispatch(ctx context.Context, limit int) ([]uuid.UUID, error) {
	return s.ids(ctx, `SELECT p.id FROM escrow.payouts p
		JOIN escrow.contract_orders c ON c.order_id = p.order_id
		WHERE p.status = 'SCHEDULED'
		  AND NOT EXISTS (SELECT 1 FROM escrow.chain_dispatches d WHERE d.payout_id = p.id)
		ORDER BY p.created_at LIMIT $1`, limit)
}

// RefundsToDispatch lists requested refunds of contract orders with no dispatch yet.
func (s *Store) RefundsToDispatch(ctx context.Context, limit int) ([]uuid.UUID, error) {
	return s.ids(ctx, `SELECT r.id FROM escrow.refunds r
		JOIN escrow.contract_orders c ON c.order_id = r.order_id
		WHERE r.status = 'REQUESTED'
		  AND NOT EXISTS (SELECT 1 FROM escrow.chain_dispatches d WHERE d.refund_id = r.id)
		ORDER BY r.created_at LIMIT $1`, limit)
}

func (s *Store) ids(ctx context.Context, sql string, limit int) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, sql, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.ids: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Store.ids: %w", err)
	}
	return out, nil
}

const dispatchColumns = `command_id, kind, order_id, payout_id, refund_id, seller_amount::text, fee::text, amount::text,
	status, coalesce(tx_hash,''), coalesce(reason,''), attempts, next_attempt_at, created_at, updated_at`

func scanDispatch(row pgx.Row) (*entity.ChainDispatch, error) {
	var d entity.ChainDispatch
	var seller, fee, amount string
	err := row.Scan(&d.CommandID, &d.Kind, &d.OrderID, &d.PayoutID, &d.RefundID, &seller, &fee, &amount,
		&d.Status, &d.TxHash, &d.Reason, &d.Attempts, &d.NextAttemptAt, &d.CreatedAt, &d.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	for _, f := range []struct {
		dst **big.Int
		src string
	}{{&d.SellerAmount, seller}, {&d.Fee, fee}, {&d.Amount, amount}} {
		if *f.dst, err = bigOf(f.src); err != nil {
			return nil, err
		}
	}
	return &d, nil
}

// InsertDispatch stores a new dispatch; false when another worker made it first.
func (t *Tx) InsertDispatch(ctx context.Context, d *entity.ChainDispatch) (bool, error) {
	tag, err := t.tx.Exec(ctx, `INSERT INTO escrow.chain_dispatches (command_id, kind, order_id, payout_id, refund_id,
		seller_amount, fee, amount, status, attempts, next_attempt_at, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6::numeric,$7::numeric,$8::numeric,$9,$10,$11,$12,$13) ON CONFLICT DO NOTHING`,
		d.CommandID, d.Kind, d.OrderID, d.PayoutID, d.RefundID, d.SellerAmount.String(), d.Fee.String(), d.Amount.String(),
		d.Status, d.Attempts, d.NextAttemptAt, d.CreatedAt, d.UpdatedAt)
	if err != nil {
		return false, fmt.Errorf("Tx.InsertDispatch: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// HasReleaseDispatch reports whether an order already sent a release (the
// platform fee goes with the first one).
func (t *Tx) HasReleaseDispatch(ctx context.Context, orderID uuid.UUID) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM escrow.chain_dispatches
		WHERE order_id = $1 AND kind = 'release')`, orderID).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.HasReleaseDispatch: %w", err)
	}
	return ok, nil
}

// ClaimDueDispatches locks dispatches whose result is overdue.
func (t *Tx) ClaimDueDispatches(ctx context.Context, now time.Time, limit int) ([]*entity.ChainDispatch, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+dispatchColumns+` FROM escrow.chain_dispatches
		WHERE status = 'DISPATCHED' AND next_attempt_at <= $1
		ORDER BY next_attempt_at LIMIT $2 FOR UPDATE SKIP LOCKED`, now, limit)
	if err != nil {
		return nil, fmt.Errorf("Tx.ClaimDueDispatches: %w", err)
	}
	defer rows.Close()
	var out []*entity.ChainDispatch
	for rows.Next() {
		d, err := scanDispatch(rows)
		if err != nil {
			return nil, fmt.Errorf("Tx.ClaimDueDispatches: %w", err)
		}
		out = append(out, d)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Tx.ClaimDueDispatches: %w", err)
	}
	return out, nil
}

// LockDispatch reads a dispatch FOR UPDATE.
func (t *Tx) LockDispatch(ctx context.Context, id uuid.UUID) (*entity.ChainDispatch, error) {
	d, err := scanDispatch(t.tx.QueryRow(ctx, `SELECT `+dispatchColumns+`
		FROM escrow.chain_dispatches WHERE command_id = $1 FOR UPDATE`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockDispatch: %w", err)
	}
	return d, nil
}

// SaveDispatch writes the mutable fields of a dispatch.
func (t *Tx) SaveDispatch(ctx context.Context, d *entity.ChainDispatch) error {
	if _, err := t.tx.Exec(ctx, `UPDATE escrow.chain_dispatches SET status = $2, tx_hash = nullif($3,''),
		reason = nullif($4,''), attempts = $5, next_attempt_at = $6, updated_at = $7 WHERE command_id = $1`,
		d.CommandID, d.Status, d.TxHash, d.Reason, d.Attempts, d.NextAttemptAt, d.UpdatedAt); err != nil {
		return fmt.Errorf("Tx.SaveDispatch: %w", err)
	}
	return nil
}

// ChainManaged reports whether money for this order moves through the relayer,
// so an admin must not mark it by hand. A dispatch that gave up hands it back.
func (t *Tx) ChainManaged(ctx context.Context, orderID, commandID uuid.UUID) (bool, error) {
	var managed bool
	err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM escrow.contract_orders WHERE order_id = $1)
		AND NOT EXISTS (SELECT 1 FROM escrow.chain_dispatches WHERE command_id = $2 AND status = 'FAILED')`,
		orderID, commandID).Scan(&managed)
	if err != nil {
		return false, fmt.Errorf("Tx.ChainManaged: %w", err)
	}
	return managed, nil
}
