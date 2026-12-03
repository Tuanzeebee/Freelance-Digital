// Package repository is escrow-service's only Postgres access (schema escrow).
//
// Queries are hand-written pgx rather than sqlc: every money column is
// NUMERIC(78,0) and crosses the boundary as text (::text / ::numeric casts)
// into math/big, which sqlc's pgtype.Numeric mapping would only complicate.
package repository

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// ErrNotFound is returned when a row does not exist.
var ErrNotFound = errors.New("not found")

// Store opens transactions and serves non-transactional reads.
type Store struct {
	pool *pgxpool.Pool
}

// NewStore returns a Store.
func NewStore(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// InTx runs fn inside one DB transaction; any error rolls everything back
// (order, events, ledger, outbox commit together or not at all).
func (s *Store) InTx(ctx context.Context, fn func(*Tx) error) error {
	if err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return fn(&Tx{tx: tx}) }); err != nil {
		return fmt.Errorf("repository.InTx: %w", err)
	}
	return nil
}

// Tx is a live transaction. It implements usecase.OrderTx.
type Tx struct {
	tx pgx.Tx
}

const orderColumns = `id, order_code, buyer_id, seller_id, asset_id, asset_version, payment_rail, currency,
	amount::text, platform_fee::text, holdback_amount::text, seller_net::text,
	coalesce(payer_wallet,''), coalesce(chain_id,0), coalesce(destination,''), chain_ref,
	verification_level, claim_window_days, holdback_days, status, payment_expires_at,
	funded_at, claim_window_ends_at, completed_at, coalesce(dispute_reason,''), created_at, updated_at,
	coalesce(license_tier,''), license_slots, coalesce(project_name,''), coalesce(terms_version,''), terms_accepted_at`

func scanOrder(row pgx.Row) (*entity.Order, error) {
	var o entity.Order
	var amount, fee, hold, net string
	var slots *int16
	err := row.Scan(&o.ID, &o.OrderCode, &o.BuyerID, &o.SellerID, &o.AssetID, &o.AssetVersion, &o.Rail, &o.Currency,
		&amount, &fee, &hold, &net,
		&o.PayerWallet, &o.ChainID, &o.Destination, &o.ChainRef,
		&o.VerificationLevel, &o.ClaimWindowDays, &o.HoldbackDays, &o.Status, &o.PaymentExpiresAt,
		&o.FundedAt, &o.ClaimWindowEndsAt, &o.CompletedAt, &o.DisputeReason, &o.CreatedAt, &o.UpdatedAt,
		&o.LicenseTier, &slots, &o.ProjectName, &o.TermsVersion, &o.TermsAcceptedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if slots != nil {
		n := int(*slots)
		o.LicenseSlots = &n
	}
	for _, f := range []struct {
		dst **big.Int
		s   string
	}{{&o.Amount, amount}, {&o.PlatformFee, fee}, {&o.HoldbackAmount, hold}, {&o.SellerNet, net}} {
		v, ok := new(big.Int).SetString(f.s, 10)
		if !ok {
			return nil, fmt.Errorf("bad numeric %q", f.s)
		}
		*f.dst = v
	}
	return &o, nil
}

// InsertOrder stores a new order.
func (t *Tx) InsertOrder(ctx context.Context, o *entity.Order) error {
	_, err := t.tx.Exec(ctx, `
		INSERT INTO escrow.orders (id, order_code, buyer_id, seller_id, asset_id, asset_version, payment_rail, currency,
			amount, platform_fee, holdback_amount, seller_net, payer_wallet, chain_id, destination, chain_ref,
			verification_level, claim_window_days, holdback_days, status, payment_expires_at, created_at, updated_at,
			license_tier, license_slots, project_name, terms_version, terms_accepted_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8, $9::numeric,$10::numeric,$11::numeric,$12::numeric,
			nullif($13,''), nullif($14,0::bigint), nullif($15,''), $16, $17,$18,$19,$20,$21,$22,$22,
			nullif($23,''), $24, nullif($25,''), nullif($26,''), $27)`,
		o.ID, o.OrderCode, o.BuyerID, o.SellerID, o.AssetID, o.AssetVersion, o.Rail, o.Currency,
		o.Amount.String(), o.PlatformFee.String(), o.HoldbackAmount.String(), o.SellerNet.String(),
		o.PayerWallet, o.ChainID, o.Destination, o.ChainRef,
		o.VerificationLevel, o.ClaimWindowDays, o.HoldbackDays, o.Status, o.PaymentExpiresAt, o.CreatedAt,
		o.LicenseTier, o.LicenseSlots, o.ProjectName, o.TermsVersion, o.TermsAcceptedAt)
	if err != nil {
		return fmt.Errorf("Tx.InsertOrder: %w", err)
	}
	return nil
}

// LockOrder reads an order FOR UPDATE: no other transaction can change it
// until this one ends (spec §4.3).
func (t *Tx) LockOrder(ctx context.Context, id uuid.UUID) (*entity.Order, error) {
	o, err := scanOrder(t.tx.QueryRow(ctx, `SELECT `+orderColumns+` FROM escrow.orders WHERE id = $1 FOR UPDATE`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockOrder: %w", err)
	}
	return o, nil
}

// SaveOrder writes the mutable fields of an order. Money and snapshot
// columns never change after creation.
func (t *Tx) SaveOrder(ctx context.Context, o *entity.Order) error {
	tag, err := t.tx.Exec(ctx, `
		UPDATE escrow.orders SET status = $2, funded_at = $3, claim_window_ends_at = $4, completed_at = $5,
			dispute_reason = nullif($6,''), updated_at = $7
		WHERE id = $1`,
		o.ID, o.Status, o.FundedAt, o.ClaimWindowEndsAt, o.CompletedAt, o.DisputeReason, o.UpdatedAt)
	if err != nil {
		return fmt.Errorf("Tx.SaveOrder: %w", err)
	}
	if tag.RowsAffected() != 1 {
		return fmt.Errorf("Tx.SaveOrder: %w", ErrNotFound)
	}
	return nil
}

// LastEvent returns the highest seq and its hash for an order (0, nil if none).
func (t *Tx) LastEvent(ctx context.Context, orderID uuid.UUID) (int, []byte, error) {
	var seq int
	var hash []byte
	err := t.tx.QueryRow(ctx, `SELECT seq, event_hash FROM escrow.order_events
		WHERE order_id = $1 ORDER BY seq DESC LIMIT 1`, orderID).Scan(&seq, &hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil, nil
	}
	if err != nil {
		return 0, nil, fmt.Errorf("Tx.LastEvent: %w", err)
	}
	return seq, hash, nil
}

// AppendEvent inserts one event; UNIQUE(order_id, seq) rejects a racing writer.
func (t *Tx) AppendEvent(ctx context.Context, e entity.OrderEvent) error {
	_, err := t.tx.Exec(ctx, `
		INSERT INTO escrow.order_events (id, order_id, seq, from_status, to_status, actor, evidence_hash, event_hash, created_at)
		VALUES ($1,$2,$3,nullif($4,''),$5,$6,$7,$8,$9)`,
		e.ID, e.OrderID, e.Seq, e.FromStatus, e.ToStatus, e.Actor, e.EvidenceHash, e.EventHash, e.CreatedAt)
	if err != nil {
		return fmt.Errorf("Tx.AppendEvent: %w", err)
	}
	return nil
}

// PostLedger inserts one balanced transaction. The deferred constraint
// trigger rejects the COMMIT if any txn_group does not sum to zero.
func (t *Tx) PostLedger(ctx context.Context, entries []entity.LedgerEntry) error {
	for _, e := range entries {
		if _, err := t.tx.Exec(ctx, `
			INSERT INTO escrow.ledger_entries (txn_group, order_id, account, currency, amount)
			VALUES ($1,$2,$3,$4,$5::numeric)`,
			e.TxnGroup, e.OrderID, e.Account, e.Currency, e.Amount.String()); err != nil {
			return fmt.Errorf("Tx.PostLedger: %w", err)
		}
	}
	return nil
}

// Enqueue writes an outbox row in the current transaction; the relay in
// escrow-worker publishes it after commit.
func (t *Tx) Enqueue(ctx context.Context, exchange, routingKey string, payload []byte) error {
	if _, err := t.tx.Exec(ctx, `INSERT INTO escrow.outbox (exchange, routing_key, payload) VALUES ($1,$2,$3)`,
		exchange, routingKey, payload); err != nil {
		return fmt.Errorf("Tx.Enqueue: %w", err)
	}
	return nil
}

// Events returns an order's events in seq order (timeline, proof, tests).
func (s *Store) Events(ctx context.Context, orderID uuid.UUID) ([]entity.OrderEvent, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT id, order_id, seq, coalesce(from_status,''), to_status, actor, evidence_hash, event_hash, created_at
		FROM escrow.order_events WHERE order_id = $1 ORDER BY seq`, orderID)
	if err != nil {
		return nil, fmt.Errorf("Store.Events: %w", err)
	}
	evs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.OrderEvent, error) {
		var e entity.OrderEvent
		err := r.Scan(&e.ID, &e.OrderID, &e.Seq, &e.FromStatus, &e.ToStatus, &e.Actor, &e.EvidenceHash, &e.EventHash, &e.CreatedAt)
		return e, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.Events: %w", err)
	}
	return evs, nil
}

// UpsertOffer applies a catalog event only if it is newer than the stored
// row (usecase.OfferStore).
func (s *Store) UpsertOffer(ctx context.Context, o entity.Offer) (bool, error) {
	tag, err := s.pool.Exec(ctx, `
		INSERT INTO escrow.offers (asset_id, seller_id, asset_version, title, price_vnd, price_avax_wei,
			verification_level, listed, occurred_at, licenses, updated_at)
		VALUES ($1,$2,$3,$4,$5::numeric,$6::numeric,$7,$8,$9,$10,now())
		ON CONFLICT (asset_id) DO UPDATE SET
			seller_id = EXCLUDED.seller_id, asset_version = EXCLUDED.asset_version,
			title = CASE WHEN EXCLUDED.title = '' THEN escrow.offers.title ELSE EXCLUDED.title END,
			-- asset.delisted carries no prices: keep the last known ones
			price_vnd = CASE WHEN EXCLUDED.listed THEN EXCLUDED.price_vnd ELSE escrow.offers.price_vnd END,
			price_avax_wei = CASE WHEN EXCLUDED.listed THEN EXCLUDED.price_avax_wei ELSE escrow.offers.price_avax_wei END,
			licenses = CASE WHEN EXCLUDED.listed THEN EXCLUDED.licenses ELSE escrow.offers.licenses END,
			verification_level = EXCLUDED.verification_level, listed = EXCLUDED.listed,
			occurred_at = EXCLUDED.occurred_at, updated_at = now()
		WHERE escrow.offers.occurred_at < EXCLUDED.occurred_at`,
		o.AssetID, o.SellerID, o.AssetVersion, o.Title, numText(o.PriceVND), numText(o.PriceAVAXWei),
		o.VerificationLevel, o.Listed, o.OccurredAt, licensesJSON(o.Licenses))
	if err != nil {
		return false, fmt.Errorf("Store.UpsertOffer: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

const offerColumns = `asset_id, seller_id, asset_version, title, price_vnd::text, price_avax_wei::text,
	verification_level, listed, occurred_at, licenses`

func scanOffer(row pgx.Row) (*entity.Offer, error) {
	var o entity.Offer
	var vnd, wei *string
	var ls []byte
	err := row.Scan(&o.AssetID, &o.SellerID, &o.AssetVersion, &o.Title, &vnd, &wei, &o.VerificationLevel,
		&o.Listed, &o.OccurredAt, &ls)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	o.PriceVND, o.PriceAVAXWei = textNum(vnd), textNum(wei)
	if o.Licenses, err = parseLicenses(ls); err != nil {
		return nil, err
	}
	return &o, nil
}

// GetOffer returns the offer projection for an asset.
func (s *Store) GetOffer(ctx context.Context, assetID uuid.UUID) (*entity.Offer, error) {
	o, err := scanOffer(s.pool.QueryRow(ctx, `SELECT `+offerColumns+` FROM escrow.offers WHERE asset_id = $1`, assetID))
	if err != nil {
		return nil, fmt.Errorf("Store.GetOffer: %w", err)
	}
	return o, nil
}

// GetOffer is Store.GetOffer on the transaction's own connection.
func (t *Tx) GetOffer(ctx context.Context, assetID uuid.UUID) (*entity.Offer, error) {
	o, err := scanOffer(t.tx.QueryRow(ctx, `SELECT `+offerColumns+` FROM escrow.offers WHERE asset_id = $1`, assetID))
	if err != nil {
		return nil, fmt.Errorf("Tx.GetOffer: %w", err)
	}
	return o, nil
}

// LockOffer reads an offer FOR UPDATE: order creation and funding for one
// asset serialize on it, so Extended slots are counted once (ADR-050).
func (t *Tx) LockOffer(ctx context.Context, assetID uuid.UUID) (*entity.Offer, error) {
	o, err := scanOffer(t.tx.QueryRow(ctx, `SELECT `+offerColumns+` FROM escrow.offers WHERE asset_id = $1 FOR UPDATE`, assetID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockOffer: %w", err)
	}
	return o, nil
}

// offerLicenseJSON is one escrow.offers.licenses element; money as decimal text.
type offerLicenseJSON struct {
	Tier                string  `json:"tier"`
	PriceVND            *string `json:"price_vnd"`
	PriceAVAXWei        *string `json:"price_avax_wei"`
	Slots               *int    `json:"slots"`
	AttributionRequired bool    `json:"attribution_required"`
}

func licensesJSON(ls []entity.OfferLicense) []byte {
	out := make([]offerLicenseJSON, 0, len(ls))
	for _, l := range ls {
		out = append(out, offerLicenseJSON{Tier: l.Tier, PriceVND: numText(l.PriceVND), PriceAVAXWei: numText(l.PriceAVAXWei),
			Slots: l.Slots, AttributionRequired: l.AttributionRequired})
	}
	b, _ := json.Marshal(out) // plain structs: cannot fail
	return b
}

func parseLicenses(b []byte) ([]entity.OfferLicense, error) {
	var in []offerLicenseJSON
	if len(b) > 0 {
		if err := json.Unmarshal(b, &in); err != nil {
			return nil, fmt.Errorf("offer licenses: %w", err)
		}
	}
	out := make([]entity.OfferLicense, 0, len(in))
	for _, l := range in {
		out = append(out, entity.OfferLicense{Tier: l.Tier, PriceVND: textNum(l.PriceVND), PriceAVAXWei: textNum(l.PriceAVAXWei),
			Slots: l.Slots, AttributionRequired: l.AttributionRequired})
	}
	return out, nil
}

// numText passes a nullable big.Int as nullable text for a ::numeric cast.
func numText(v *big.Int) *string {
	if v == nil {
		return nil
	}
	s := v.String()
	return &s
}

func textNum(s *string) *big.Int {
	if s == nil {
		return nil
	}
	v, _ := new(big.Int).SetString(*s, 10) // produced by Postgres ::text on NUMERIC(78,0)
	return v
}

// PublishPending locks up to batch unpublished outbox rows (SKIP LOCKED),
// publishes them in order and marks the successful prefix published
// (same contract as asset-service's outbox).
func (s *Store) PublishPending(ctx context.Context, batch int,
	publish func(id uuid.UUID, exchange, routingKey string, payload []byte) error) (int, error) {
	done := 0
	var pubErr error // kept outside: returning it would roll back the published prefix
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id, exchange, routing_key, payload FROM escrow.outbox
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
				if _, err := tx.Exec(ctx, `UPDATE escrow.outbox SET attempts = attempts + 1 WHERE id = $1`, m.id); err != nil {
					return err
				}
				break
			}
			ids = append(ids, m.id)
		}
		if len(ids) > 0 {
			if _, err := tx.Exec(ctx, `UPDATE escrow.outbox SET published_at = now() WHERE id = ANY($1)`, ids); err != nil {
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
