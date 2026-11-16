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

// Insert conflicts the order usecase resolves itself.
var (
	ErrOpenOrderExists = errors.New("an open order already exists for this buyer and asset")
	ErrOrderCodeTaken  = errors.New("order code already used")
)

// uniqueViolation returns the violated constraint name, or "".
func uniqueViolation(err error) string {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		return pgErr.ConstraintName
	}
	return ""
}

// purchasedStatuses mean the buyer already paid for the asset.
const purchasedStatuses = `('CLAIM_WINDOW','DISPUTED','COMPLETED')`

// GetOrder reads an order without locking it.
func (s *Store) GetOrder(ctx context.Context, id uuid.UUID) (*entity.Order, error) {
	o, err := scanOrder(s.pool.QueryRow(ctx, `SELECT `+orderColumns+` FROM escrow.orders WHERE id = $1`, id))
	if err != nil {
		return nil, fmt.Errorf("Store.GetOrder: %w", err)
	}
	return o, nil
}

// OpenOrder returns the buyer's AWAITING_PAYMENT order for an asset.
func (s *Store) OpenOrder(ctx context.Context, buyerID, assetID uuid.UUID) (*entity.Order, error) {
	o, err := scanOrder(s.pool.QueryRow(ctx, `SELECT `+orderColumns+` FROM escrow.orders
		WHERE buyer_id = $1 AND asset_id = $2 AND status = 'AWAITING_PAYMENT'`, buyerID, assetID))
	if err != nil {
		return nil, fmt.Errorf("Store.OpenOrder: %w", err)
	}
	return o, nil
}

// HasPurchase reports whether the buyer already paid for the asset under
// license tier (ADR-050: buying another tier is allowed). tier "" is a
// legacy order: any paid order of the asset counts.
func (s *Store) HasPurchase(ctx context.Context, buyerID, assetID uuid.UUID, tier string) (bool, error) {
	var ok bool
	err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM escrow.orders
		WHERE buyer_id = $1 AND asset_id = $2 AND status IN `+purchasedStatuses+`
		AND ($3 = '' OR license_tier IS NOT DISTINCT FROM nullif($3,'')))`, buyerID, assetID, tier).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("Store.HasPurchase: %w", err)
	}
	return ok, nil
}

// heldStatuses keep a license granted, or about to be once paid (ADR-050):
// they occupy an Extended slot; REFUND_PENDING too, until money is back.
const heldStatuses = `('CLAIM_WINDOW','DISPUTED','COMPLETED','REFUND_PENDING')`

const licenseStateSQL = `SELECT
	count(*) FILTER (WHERE license_tier = 'extended'
		AND (status IN ` + heldStatuses + ` OR (status = 'AWAITING_PAYMENT' AND payment_expires_at > $3))),
	coalesce(bool_or(license_tier = 'extended' AND license_slots = 1 AND status IN ` + heldStatuses + `), false)
	FROM escrow.orders WHERE asset_id = $1 AND id <> $2`

// LicenseState counts an asset's Extended slots held at now and whether its
// exclusive license is sold, leaving out order except (uuid.Nil = none).
// Call it under LockOffer so the count cannot change before the insert.
func (t *Tx) LicenseState(ctx context.Context, assetID, except uuid.UUID, now time.Time) (entity.LicenseState, error) {
	var st entity.LicenseState
	if err := t.tx.QueryRow(ctx, licenseStateSQL, assetID, except, now).Scan(&st.ExtendedHeld, &st.ExclusiveSold); err != nil {
		return st, fmt.Errorf("Tx.LicenseState: %w", err)
	}
	return st, nil
}

// LicenseState is Tx.LicenseState for a read-only view (public availability).
func (s *Store) LicenseState(ctx context.Context, assetID uuid.UUID, now time.Time) (entity.LicenseState, error) {
	var st entity.LicenseState
	if err := s.pool.QueryRow(ctx, licenseStateSQL, assetID, uuid.Nil, now).Scan(&st.ExtendedHeld, &st.ExclusiveSold); err != nil {
		return st, fmt.Errorf("Store.LicenseState: %w", err)
	}
	return st, nil
}

// LockAwaitingForAsset locks an asset's unpaid orders other than except: an
// exclusive sale cancels them (ADR-050 D3). Rows locked elsewhere are
// skipped, not waited for: their holder may be waiting for this
// transaction's offer lock.
func (t *Tx) LockAwaitingForAsset(ctx context.Context, assetID, except uuid.UUID) ([]*entity.Order, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+orderColumns+` FROM escrow.orders
		WHERE asset_id = $1 AND id <> $2 AND status = 'AWAITING_PAYMENT' ORDER BY id FOR UPDATE SKIP LOCKED`, assetID, except)
	if err != nil {
		return nil, fmt.Errorf("Tx.LockAwaitingForAsset: %w", err)
	}
	defer rows.Close()
	var out []*entity.Order
	for rows.Next() {
		o, err := scanOrder(rows)
		if err != nil {
			return nil, fmt.Errorf("Tx.LockAwaitingForAsset: %w", err)
		}
		out = append(out, o)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Tx.LockAwaitingForAsset: %w", err)
	}
	return out, nil
}

// Policy returns the escrow policy of a verification level.
func (s *Store) Policy(ctx context.Context, level string) (entity.Policy, error) {
	p := entity.Policy{VerificationLevel: level}
	err := s.pool.QueryRow(ctx, `SELECT claim_window_days, holdback_bps, holdback_days
		FROM escrow.claim_window_policy WHERE verification_level = $1`, level).
		Scan(&p.ClaimWindowDays, &p.HoldbackBps, &p.HoldbackDays)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, fmt.Errorf("Store.Policy: %w", ErrNotFound)
	}
	if err != nil {
		return p, fmt.Errorf("Store.Policy: %w", err)
	}
	return p, nil
}

// DueAwaiting returns AWAITING_PAYMENT orders whose QR / wallet window closed.
func (s *Store) DueAwaiting(ctx context.Context, now time.Time, limit int) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT id FROM escrow.orders
		WHERE status = 'AWAITING_PAYMENT' AND payment_expires_at < $1 ORDER BY payment_expires_at LIMIT $2`, now, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.DueAwaiting: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Store.DueAwaiting: %w", err)
	}
	return ids, nil
}

// ListUnmatched returns payments that matched no order (admin queue).
func (s *Store) ListUnmatched(ctx context.Context, limit int) ([]entity.Payment, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, order_id, provider, provider_txn_id, payment_rail, currency,
			amount::text, coalesce(description_raw,''), coalesce(payer_wallet,''), received_at, match_status
		FROM escrow.payments WHERE match_status = 'unmatched' ORDER BY created_at DESC LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.ListUnmatched: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Payment, error) {
		var p entity.Payment
		var amount string
		err := r.Scan(&p.ID, &p.OrderID, &p.Provider, &p.TxnID, &p.Rail, &p.Currency, &amount,
			&p.Content, &p.PayerWallet, &p.ReceivedAt, &p.MatchStatus)
		p.Amount, _ = new(big.Int).SetString(amount, 10)
		return p, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.ListUnmatched: %w", err)
	}
	return out, nil
}

// LatestChainSubmission returns the newest reported tx of an order.
func (s *Store) LatestChainSubmission(ctx context.Context, orderID uuid.UUID) (*entity.ChainSubmission, error) {
	var c entity.ChainSubmission
	err := s.pool.QueryRow(ctx, `SELECT tx_hash, order_id, event_id, status, coalesce(reason,''), created_at
		FROM escrow.chain_submissions WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1`, orderID).
		Scan(&c.TxHash, &c.OrderID, &c.EventID, &c.Status, &c.Reason, &c.CreatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("Store.LatestChainSubmission: %w", err)
	}
	return &c, nil
}

// SetChainSubmissionStatus records the verifier outcome for a tx hash.
func (s *Store) SetChainSubmissionStatus(ctx context.Context, txHash, status, reason string) error {
	if _, err := s.pool.Exec(ctx, `UPDATE escrow.chain_submissions SET status = $2, reason = nullif($3,''), updated_at = now()
		WHERE tx_hash = $1`, txHash, status, reason); err != nil {
		return fmt.Errorf("Store.SetChainSubmissionStatus: %w", err)
	}
	return nil
}

// --- inside a transaction

// InsertOrderChecked is InsertOrder with the two expected conflicts mapped
// to sentinel errors.
func (t *Tx) InsertOrderChecked(ctx context.Context, o *entity.Order) error {
	err := t.InsertOrder(ctx, o)
	switch uniqueViolation(err) {
	case "":
		return err
	case "uq_orders_open":
		return fmt.Errorf("Tx.InsertOrder: %w", ErrOpenOrderExists)
	case "orders_order_code_key":
		return fmt.Errorf("Tx.InsertOrder: %w", ErrOrderCodeTaken)
	default:
		return err
	}
}

// LockOrderByCode locks the order carrying a transfer-content code.
func (t *Tx) LockOrderByCode(ctx context.Context, code string) (*entity.Order, error) {
	o, err := scanOrder(t.tx.QueryRow(ctx, `SELECT `+orderColumns+` FROM escrow.orders WHERE order_code = $1 FOR UPDATE`, code))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockOrderByCode: %w", err)
	}
	return o, nil
}

// LockOrderByChainRef locks the order whose 32-byte reference a tx carried.
func (t *Tx) LockOrderByChainRef(ctx context.Context, ref []byte) (*entity.Order, error) {
	o, err := scanOrder(t.tx.QueryRow(ctx, `SELECT `+orderColumns+` FROM escrow.orders WHERE chain_ref = $1 FOR UPDATE`, ref))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockOrderByChainRef: %w", err)
	}
	return o, nil
}

// HasOtherActive reports whether the buyer holds another open or paid order
// for the asset (blocks accepting a late payment twice).
func (t *Tx) HasOtherActive(ctx context.Context, buyerID, assetID, except uuid.UUID) (bool, error) {
	var ok bool
	err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM escrow.orders WHERE buyer_id = $1 AND asset_id = $2
		AND id <> $3 AND status IN ('AWAITING_PAYMENT','CLAIM_WINDOW','DISPUTED','COMPLETED'))`, buyerID, assetID, except).Scan(&ok)
	if err != nil {
		return false, fmt.Errorf("Tx.HasOtherActive: %w", err)
	}
	return ok, nil
}

// NewPayment is one incoming payment row; payer bank data arrives sealed.
type NewPayment struct {
	ID              uuid.UUID
	OrderID         *uuid.UUID
	Provider        string
	TxnID           string
	Rail            entity.Rail
	Currency        entity.Currency
	Amount          *big.Int
	Content         string
	PayerAccountEnc []byte
	PayerNameEnc    []byte
	PayerWallet     string
	ReceivedAt      time.Time
	Match           entity.MatchStatus
	PayloadHash     []byte
}

// InsertPayment stores a payment once per (provider, txn id). false means it
// was already recorded: the webhook/confirmation is a redelivery.
func (t *Tx) InsertPayment(ctx context.Context, p NewPayment) (bool, error) {
	tag, err := t.tx.Exec(ctx, `
		INSERT INTO escrow.payments (id, order_id, provider, provider_txn_id, payment_rail, currency, amount,
			description_raw, payer_account_enc, payer_name_enc, payer_wallet, received_at, match_status, raw_payload_hash)
		VALUES ($1,$2,$3,$4,$5,$6,$7::numeric,nullif($8,''),$9,$10,nullif($11,''),$12,$13,$14)
		ON CONFLICT (provider, provider_txn_id) DO NOTHING`,
		p.ID, p.OrderID, p.Provider, p.TxnID, p.Rail, p.Currency, p.Amount.String(), p.Content,
		p.PayerAccountEnc, p.PayerNameEnc, p.PayerWallet, p.ReceivedAt, p.Match, p.PayloadHash)
	if err != nil {
		return false, fmt.Errorf("Tx.InsertPayment: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// InsertRefund queues a manual refund back to the source payment.
func (t *Tx) InsertRefund(ctx context.Context, orderID *uuid.UUID, paymentID uuid.UUID,
	cur entity.Currency, amount *big.Int, reason string) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO escrow.refunds (id, order_id, payment_id, currency, amount, reason)
		VALUES ($1,$2,$3,$4,$5::numeric,$6)`, uuid.New(), orderID, paymentID, cur, amount.String(), reason)
	if violates(err, "refunds_within_payment") {
		return fmt.Errorf("Tx.InsertRefund: %w", ErrRefundExceedsPayment)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertRefund: %w", err)
	}
	return nil
}

// InsertChainSubmission binds a tx hash to an order. When the hash is
// already bound it returns the order it belongs to and inserted=false.
func (t *Tx) InsertChainSubmission(ctx context.Context, c entity.ChainSubmission) (uuid.UUID, bool, error) {
	tag, err := t.tx.Exec(ctx, `INSERT INTO escrow.chain_submissions (tx_hash, order_id, event_id)
		VALUES ($1,$2,$3) ON CONFLICT (tx_hash) DO NOTHING`, c.TxHash, c.OrderID, c.EventID)
	if err != nil {
		return uuid.Nil, false, fmt.Errorf("Tx.InsertChainSubmission: %w", err)
	}
	if tag.RowsAffected() == 1 {
		return c.OrderID, true, nil
	}
	var owner uuid.UUID
	if err := t.tx.QueryRow(ctx, `SELECT order_id FROM escrow.chain_submissions WHERE tx_hash = $1`, c.TxHash).Scan(&owner); err != nil {
		return uuid.Nil, false, fmt.Errorf("Tx.InsertChainSubmission: %w", err)
	}
	return owner, false, nil
}

// DueClaimWindows returns CLAIM_WINDOW orders whose window has ended.
func (s *Store) DueClaimWindows(ctx context.Context, now time.Time, limit int) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT id FROM escrow.orders
		WHERE status = 'CLAIM_WINDOW' AND claim_window_ends_at < $1 ORDER BY claim_window_ends_at LIMIT $2`, now, limit)
	if err != nil {
		return nil, fmt.Errorf("Store.DueClaimWindows: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Store.DueClaimWindows: %w", err)
	}
	return ids, nil
}

// FundingPayment returns the payment that funded an order: a refund always
// goes back to it (spec §6.3).
func (t *Tx) FundingPayment(ctx context.Context, orderID uuid.UUID) (uuid.UUID, error) {
	var id uuid.UUID
	err := t.tx.QueryRow(ctx, `SELECT id FROM escrow.payments
		WHERE order_id = $1 AND match_status IN ('matched','late_accepted')`, orderID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, fmt.Errorf("Tx.FundingPayment: %w", ErrNotFound)
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("Tx.FundingPayment: %w", err)
	}
	return id, nil
}

// OrderListItem is an order plus its asset title (offer projection).
type OrderListItem struct {
	Order *entity.Order
	Title string
}

// ListOrders returns the newest orders of an account as buyer (or seller),
// optionally for one asset.
func (s *Store) ListOrders(ctx context.Context, accountID uuid.UUID, asSeller bool, assetID *uuid.UUID, status string, limit int) ([]OrderListItem, error) {
	col := "o.buyer_id"
	if asSeller {
		col = "o.seller_id"
	}
	rows, err := s.pool.Query(ctx, `SELECT `+orderColumns+`, title FROM (
			SELECT o.*, coalesce(f.title, '') AS title
			FROM escrow.orders o LEFT JOIN escrow.offers f ON f.asset_id = o.asset_id
			WHERE `+col+` = $1 AND ($2::uuid IS NULL OR o.asset_id = $2) AND ($4 = '' OR o.status = $4)
			ORDER BY o.created_at DESC, o.id DESC LIMIT $3) x
		ORDER BY created_at DESC, id DESC`, accountID, assetID, limit, status)
	if err != nil {
		return nil, fmt.Errorf("Store.ListOrders: %w", err)
	}
	defer rows.Close()
	var out []OrderListItem
	for rows.Next() {
		var title string
		o, err := scanOrder(titleRow{rows, &title})
		if err != nil {
			return nil, fmt.Errorf("Store.ListOrders: %w", err)
		}
		out = append(out, OrderListItem{Order: o, Title: title})
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("Store.ListOrders: %w", err)
	}
	return out, nil
}

// titleRow lets scanOrder read a row that carries one extra trailing column.
type titleRow struct {
	rows  pgx.Rows
	title *string
}

func (r titleRow) Scan(dest ...any) error { return r.rows.Scan(append(dest, r.title)...) }
