package repository

import (
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"math/big"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

// ErrNonceReused: a (signer, nonce) pair or a registration nonce was used before.
var ErrNonceReused = errors.New("nonce reused")

func constraintOf(err error) string {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return pg.ConstraintName
	}
	return ""
}

func bigOf(s string) *big.Int {
	n, _ := new(big.Int).SetString(s, 10)
	return n
}

// --- arbiter wallets

const walletColumns = `id, account_id, address, reg_nonce::text, reg_deadline, proof_sig, registered_at,
	approved_by, valid_from, revoked_by, revoked_at`

func scanWallet(row pgx.Row) (*entity.ArbiterWallet, error) {
	var w entity.ArbiterWallet
	var nonce string
	err := row.Scan(&w.ID, &w.AccountID, &w.Address, &nonce, &w.RegDeadline, &w.ProofSig, &w.RegisteredAt,
		&w.ApprovedBy, &w.ValidFrom, &w.RevokedBy, &w.RevokedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	w.RegNonce = bigOf(nonce)
	return &w, err
}

// InsertArbiterWallet registers a pending wallet. ErrNonceReused when the
// registration signature was used before; ErrDuplicate when the address or
// the account already has a live wallet.
func (t *Tx) InsertArbiterWallet(ctx context.Context, w *entity.ArbiterWallet) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO dispute.arbiter_wallets (id, account_id, address, reg_nonce, reg_deadline,
		proof_sig, registered_at) VALUES ($1,$2,$3,$4::numeric,$5,$6,$7)`,
		w.ID, w.AccountID, w.Address, w.RegNonce.String(), w.RegDeadline, w.ProofSig, w.RegisteredAt)
	switch constraintOf(err) {
	case "":
	case "arbiter_wallets_address_reg_nonce_key":
		return ErrNonceReused
	default:
		return ErrDuplicate
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertArbiterWallet: %w", err)
	}
	return nil
}

// LockArbiterWallet reads one wallet FOR UPDATE.
func (t *Tx) LockArbiterWallet(ctx context.Context, id uuid.UUID) (*entity.ArbiterWallet, error) {
	w, err := scanWallet(t.tx.QueryRow(ctx, `SELECT `+walletColumns+` FROM dispute.arbiter_wallets WHERE id = $1 FOR UPDATE`, id))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockArbiterWallet: %w", err)
	}
	return w, nil
}

// SaveArbiterWallet writes the approval and revocation fields (the trigger
// lets each be filled once and nothing else change).
func (t *Tx) SaveArbiterWallet(ctx context.Context, w *entity.ArbiterWallet) error {
	if _, err := t.tx.Exec(ctx, `UPDATE dispute.arbiter_wallets SET approved_by = $2, valid_from = $3, revoked_by = $4,
		revoked_at = $5 WHERE id = $1`, w.ID, w.ApprovedBy, w.ValidFrom, w.RevokedBy, w.RevokedAt); err != nil {
		return fmt.Errorf("Tx.SaveArbiterWallet: %w", err)
	}
	return nil
}

// ActiveWallet is the account's wallet at address valid at t, or ErrNotFound.
func (t *Tx) ActiveWallet(ctx context.Context, account uuid.UUID, address string, at time.Time) (*entity.ArbiterWallet, error) {
	w, err := scanWallet(t.tx.QueryRow(ctx, `SELECT `+walletColumns+` FROM dispute.arbiter_wallets
		WHERE account_id = $1 AND address = $2 AND valid_from <= $3 AND (revoked_at IS NULL OR revoked_at > $3)`,
		account, address, at))
	if err != nil {
		return nil, fmt.Errorf("Tx.ActiveWallet: %w", err)
	}
	return w, nil
}

// ArbiterWallets lists wallets, newest first; account narrows to one staff
// member, state to pending | active | revoked.
func (s *Store) ArbiterWallets(ctx context.Context, account *uuid.UUID, state string) ([]*entity.ArbiterWallet, error) {
	rows, err := s.pool.Query(ctx, `SELECT `+walletColumns+` FROM dispute.arbiter_wallets
		WHERE ($1::uuid IS NULL OR account_id = $1)
		  AND ($2 = '' OR ($2 = 'revoked' AND revoked_at IS NOT NULL)
		       OR ($2 = 'active' AND revoked_at IS NULL AND valid_from IS NOT NULL)
		       OR ($2 = 'pending' AND revoked_at IS NULL AND valid_from IS NULL))
		ORDER BY registered_at DESC, id LIMIT 200`, account, state)
	if err != nil {
		return nil, fmt.Errorf("Store.ArbiterWallets: %w", err)
	}
	ws, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.ArbiterWallet, error) { return scanWallet(r) })
	if err != nil {
		return nil, fmt.Errorf("Store.ArbiterWallets: %w", err)
	}
	return ws, nil
}

// ArbiterWallet reads one wallet.
func (s *Store) ArbiterWallet(ctx context.Context, id uuid.UUID) (*entity.ArbiterWallet, error) {
	w, err := scanWallet(s.pool.QueryRow(ctx, `SELECT `+walletColumns+` FROM dispute.arbiter_wallets WHERE id = $1`, id))
	if err != nil {
		return nil, fmt.Errorf("Store.ArbiterWallet: %w", err)
	}
	return w, nil
}

// --- decision signatures

// EvidenceHash is what a decision signs over the case's evidence (§6.1):
// SHA-256 of the evidence content hashes in (created_at, id) order,
// concatenated; SHA-256("") when there is none.
func (t *Tx) EvidenceHash(ctx context.Context, caseID uuid.UUID) ([32]byte, error) {
	rows, err := t.tx.Query(ctx, `SELECT content_hash FROM dispute.evidence WHERE case_id = $1 ORDER BY created_at, id`, caseID)
	if err != nil {
		return [32]byte{}, fmt.Errorf("Tx.EvidenceHash: %w", err)
	}
	hs, err := pgx.CollectRows(rows, pgx.RowTo[[]byte])
	if err != nil {
		return [32]byte{}, fmt.Errorf("Tx.EvidenceHash: %w", err)
	}
	h := sha256.New()
	for _, b := range hs {
		h.Write(b)
	}
	var out [32]byte
	copy(out[:], h.Sum(nil))
	return out, nil
}

// InsertDecisionSignature stores a verified signature; ErrNonceReused when
// the signer used the nonce before.
func (t *Tx) InsertDecisionSignature(ctx context.Context, s *entity.DecisionSignature) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO dispute.decision_signatures (id, case_id, action, signer_account,
		arbiter_wallet_id, signer_address, outcome, amount, currency, evidence_hash, nonce, deadline, typed_data_hash,
		signature, signed_at, chain_id, domain_salt)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8::numeric,$9,$10,$11::numeric,$12,$13,$14,$15,$16,$17)`,
		s.ID, s.CaseID, int16(s.Action), s.SignerAccount, s.ArbiterWalletID, s.SignerAddress, int16(s.Outcome),
		s.Amount.String(), s.Currency, s.EvidenceHash, s.Nonce.String(), s.Deadline, s.TypedDataHash, s.Signature, s.SignedAt,
		s.ChainID, s.DomainSalt)
	if constraintOf(err) == "decision_signatures_signer_address_nonce_key" {
		return ErrNonceReused
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertDecisionSignature: %w", err)
	}
	return nil
}

// DecisionSignatures lists a case's signatures, oldest first.
func (s *Store) DecisionSignatures(ctx context.Context, caseID uuid.UUID) ([]*entity.DecisionSignature, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, case_id, action, signer_account, arbiter_wallet_id, signer_address,
		outcome, amount::text, currency, evidence_hash, nonce::text, deadline, typed_data_hash, signature, signed_at,
		COALESCE(chain_id, 0), domain_salt
		FROM dispute.decision_signatures WHERE case_id = $1 ORDER BY signed_at, id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Store.DecisionSignatures: %w", err)
	}
	out, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.DecisionSignature, error) {
		var d entity.DecisionSignature
		var action, outcome int16
		var amount, nonce string
		err := r.Scan(&d.ID, &d.CaseID, &action, &d.SignerAccount, &d.ArbiterWalletID, &d.SignerAddress, &outcome,
			&amount, &d.Currency, &d.EvidenceHash, &nonce, &d.Deadline, &d.TypedDataHash, &d.Signature, &d.SignedAt,
			&d.ChainID, &d.DomainSalt)
		d.Action, d.Outcome, d.Amount, d.Nonce = uint8(action), uint8(outcome), bigOf(amount), bigOf(nonce)
		return &d, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.DecisionSignatures: %w", err)
	}
	return out, nil
}

// --- demo clock (development/test only, 01_DESIGN §5)

// DevClockOffset is the stored demo clock offset (0 when never set).
func (s *Store) DevClockOffset(ctx context.Context) (time.Duration, error) {
	var sec int64
	err := s.pool.QueryRow(ctx, `SELECT offset_seconds FROM dispute.dev_clock`).Scan(&sec)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, nil
	}
	if err != nil {
		return 0, fmt.Errorf("Store.DevClockOffset: %w", err)
	}
	return time.Duration(sec) * time.Second, nil
}

// RaiseDevClock keeps the larger of the stored and the given offset
// (dev.clock_advanced carries escrow's total, so redelivery and reordering are harmless).
func (s *Store) RaiseDevClock(ctx context.Context, sec int64) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO dispute.dev_clock (id, offset_seconds) VALUES (TRUE, $1)
		ON CONFLICT (id) DO UPDATE SET offset_seconds = GREATEST(dispute.dev_clock.offset_seconds, $1), updated_at = now()`,
		sec); err != nil {
		return fmt.Errorf("Store.RaiseDevClock: %w", err)
	}
	return nil
}
