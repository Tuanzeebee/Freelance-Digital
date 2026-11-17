package usecase

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/eip712"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// Signature errors (01_DESIGN §6.2).
var (
	ErrSignatureRequired = errors.New("this decision needs an EIP-712 signature")                 // 400
	ErrBadSignature      = errors.New("malformed signature")                                      // 400
	ErrSignatureExpired  = errors.New("signature deadline passed or too far ahead")               // 400
	ErrSignerNotAllowed  = errors.New("signer is not your approved arbiter wallet")               // 403
	ErrNonceReused       = errors.New("nonce already used")                                       // 409
	ErrStaleCase         = errors.New("evidence changed since you signed: reload and sign again") // 409
	ErrWalletExists      = errors.New("you or this address already have a live arbiter wallet")   // 409
	ErrWalletNotFound    = fmt.Errorf("%w: arbiter wallet", ErrNotFound)                          // 404
)

// signatureTTL: a signature's deadline is at most this far ahead (real time).
const signatureTTL = 15 * time.Minute

// realNow is the clock of everything security-related (ADR-038 D7): wallet
// validity (registered_at, valid_from, revoked_at), when a signature was
// received (signed_at) and its deadline. The demo clock only moves business
// deadlines, so advancing it can never make a revoked wallet valid again.
func realNow() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }

// Signed is a staff EIP-712 signature as sent with a decide/approve call.
type Signed struct {
	Nonce        string // decimal, client-chosen (128-bit random)
	Deadline     int64  // unix seconds
	Signature    string // 0x + 65 bytes hex
	EvidenceHash string // 0x + 32 bytes hex: the evidence hash the client signed
}

func unhex(s string, n int) ([]byte, bool) {
	b, err := hex.DecodeString(strings.TrimPrefix(s, "0x"))
	return b, err == nil && len(b) == n
}

var maxUint256 = new(big.Int).Sub(new(big.Int).Lsh(big.NewInt(1), 256), big.NewInt(1))

func parseNonce(s string) (*big.Int, bool) {
	n, ok := new(big.Int).SetString(s, 10)
	return n, ok && n.Sign() >= 0 && n.Cmp(maxUint256) <= 0
}

// checkDeadline uses real time: a signature is valid for real, not on the demo clock.
func checkDeadline(deadline int64) error {
	real := time.Now()
	if deadline <= real.Unix() || deadline > real.Add(signatureTTL).Unix() {
		return ErrSignatureExpired
	}
	return nil
}

// signable: staff rulings on disputes are signed; violations are backlog (§6).
func signable(c *entity.Case) bool {
	return c.Kind == entity.KindOrderDispute || c.Kind == entity.KindSystemDispute || c.Kind == entity.KindPostRelease
}

func outcomeCode(outcome string) uint8 {
	if outcome == outcomeFavorBuyer {
		return eip712.OutcomeFavorBuyer
	}
	return eip712.OutcomeFavorSeller
}

// signedAmount is what the ruling moves to the buyer: the staff-set amount of
// a post_release ruling, else the order amount or 0.
func signedAmount(c *entity.Case, outcome string, amount *big.Int) *big.Int {
	switch {
	case c.Kind == entity.KindPostRelease && amount != nil:
		return new(big.Int).Set(amount)
	case c.Kind != entity.KindPostRelease && outcome == outcomeFavorBuyer && c.Amount != nil:
		return new(big.Int).Set(c.Amount)
	}
	return new(big.Int)
}

// decisionFor is the struct a staff wallet signs for this case and ruling.
func decisionFor(c *entity.Case, action uint8, outcome string, evidence [32]byte) eip712.Decision {
	return decisionAmount(c, action, outcome, nil, evidence)
}

// decisionAmount is decisionFor with a post_release ruling's amount.
func decisionAmount(c *entity.Case, action uint8, outcome string, amount *big.Int, evidence [32]byte) eip712.Decision {
	return eip712.Decision{CaseID: c.ID, Action: action, Outcome: outcomeCode(outcome),
		Amount: signedAmount(c, outcome, amount), Currency: c.Currency, EvidenceHash: evidence}
}

// verifySigned checks a staff signature inside the decision's transaction
// (role and state were checked by the caller first: §6.2 step 0) and records
// it with a decision_signed event, so its typed-data hash is chained and
// anchored. Off (DISPUTE_DECISION_SIGNATURE=off) and unsigned: nothing to do.
func (u *CaseUsecase) verifySigned(ctx context.Context, tx *repository.Tx, v Viewer, c *entity.Case, role string,
	action uint8, outcome string, amount *big.Int, sig *Signed, now time.Time) error {
	if !signable(c) {
		return nil
	}
	if sig == nil {
		if u.cfg.RequireSignature {
			return ErrSignatureRequired
		}
		return nil
	}
	nonce, ok := parseNonce(sig.Nonce)
	sigBytes, ok2 := unhex(sig.Signature, 65)
	claimed, ok3 := unhex(sig.EvidenceHash, 32)
	if !ok || !ok2 || !ok3 {
		return fmt.Errorf("%w: nonce (decimal uint256), signature (65 bytes hex), evidence_hash (32 bytes hex)", ErrBadSignature)
	}
	if err := checkDeadline(sig.Deadline); err != nil {
		return err
	}
	evidence, err := tx.EvidenceHash(ctx, c.ID)
	if err != nil {
		return err
	}
	if string(claimed) != string(evidence[:]) {
		return ErrStaleCase
	}
	d := decisionAmount(c, action, outcome, amount, evidence)
	d.Nonce, d.Deadline = nonce, big.NewInt(sig.Deadline)
	h := d.Digest(u.cfg.Domains.Decision)
	addr, err := eip712.Recover(h, sigBytes)
	if err != nil {
		return ErrBadSignature
	}
	received := realNow()
	w, err := tx.ActiveWallet(ctx, v.AccountID, eip712.Lower(addr), received)
	if errors.Is(err, repository.ErrNotFound) {
		return ErrSignerNotAllowed
	}
	if err != nil {
		return err
	}
	if err := tx.InsertDecisionSignature(ctx, &entity.DecisionSignature{ID: uuid.New(), CaseID: c.ID, Action: action,
		SignerAccount: v.AccountID, ArbiterWalletID: w.ID, SignerAddress: w.Address, Outcome: d.Outcome, Amount: d.Amount,
		Currency: d.Currency, EvidenceHash: evidence[:], Nonce: nonce, Deadline: sig.Deadline, TypedDataHash: h[:],
		Signature: sigBytes, SignedAt: received, ChainID: u.cfg.Domains.Decision.ChainID,
		DomainSalt: u.cfg.Domains.Decision.Salt[:]}); err != nil {
		if errors.Is(err, repository.ErrNonceReused) {
			return ErrNonceReused
		}
		return err
	}
	id := v.AccountID
	return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "decision_signed", Actor: actorOf(role),
		ActorID: &id, Payload: h[:], Summary: "Staff decision signed with an approved arbiter wallet"}, now)
}

// DecisionTypedData is the EIP-712 payload staff sign for a ruling on the
// case as it stands (current evidence hash and amount); the client adds a
// random nonce and a deadline ≤ 15 minutes away. action: decide | approve |
// appeal_decide. Nothing is written.
func (u *CaseUsecase) DecisionTypedData(ctx context.Context, v Viewer, caseNo, action, outcome string) (map[string]any, error) {
	return u.DecisionTypedDataAmount(ctx, v, caseNo, action, outcome, nil)
}

// DecisionTypedDataAmount is DecisionTypedData for a post_release ruling of amount.
func (u *CaseUsecase) DecisionTypedDataAmount(ctx context.Context, v Viewer, caseNo, action, outcome string, amount *big.Int) (map[string]any, error) {
	code := map[string]uint8{"decide": eip712.ActionDecide, "approve": eip712.ActionApprove,
		"appeal_decide": eip712.ActionAppealDecide}[action]
	if code == 0 {
		return nil, fmt.Errorf("%w: action must be decide, approve or appeal_decide", ErrValidation)
	}
	if outcome != outcomeFavorBuyer && outcome != outcomeFavorSeller {
		return nil, fmt.Errorf("%w: outcome must be favor_buyer or favor_seller", ErrValidation)
	}
	var out map[string]any
	_, err := u.onCase(ctx, v, caseNo, func(tx *repository.Tx, c *entity.Case, role string, _ time.Time) error {
		if !isStaff(role) {
			return ErrForbidden
		}
		if !signable(c) {
			return ErrInvalidState
		}
		evidence, err := tx.EvidenceHash(ctx, c.ID)
		if err != nil {
			return err
		}
		out = eip712.DecisionTypedData(u.cfg.Domains.Decision, decisionAmount(c, code, outcome, amount, evidence))
		return nil
	})
	return out, err
}

// SignatureCheck is one stored signature re-verified (§6.2 step 8).
type SignatureCheck struct {
	ID            uuid.UUID `json:"id"`
	Action        uint8     `json:"action"`
	SignerAddress string    `json:"signer_address"`
	TypedDataHash string    `json:"typed_data_hash"`
	SignedAt      time.Time `json:"signed_at"`
	Valid         bool      `json:"valid"`
	Reason        string    `json:"reason,omitempty"`
}

// VerifyStoredSignatures recomputes each signature's digest from the stored
// columns, recovers the signer and checks it is the registered wallet, valid
// when the decision was received (valid_from ≤ signed_at < revoked_at).
// A wallet revoked later does not break an earlier decision.
func (u *CaseUsecase) VerifyStoredSignatures(ctx context.Context, v Viewer, caseNo string) ([]SignatureCheck, error) {
	if !v.Moderator && !v.Admin {
		return nil, ErrForbidden
	}
	c, err := u.store.CaseByNo(ctx, caseNo)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.VerifyStoredSignatures: %w", err)
	}
	sigs, err := u.store.DecisionSignatures(ctx, c.ID)
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.VerifyStoredSignatures: %w", err)
	}
	out := make([]SignatureCheck, 0, len(sigs))
	for _, s := range sigs {
		chk := SignatureCheck{ID: s.ID, Action: s.Action, SignerAddress: s.SignerAddress,
			TypedDataHash: "0x" + hex.EncodeToString(s.TypedDataHash), SignedAt: s.SignedAt}
		chk.Reason, err = u.verifyOne(ctx, s)
		if err != nil {
			return nil, fmt.Errorf("CaseUsecase.VerifyStoredSignatures: %w", err)
		}
		chk.Valid = chk.Reason == ""
		out = append(out, chk)
	}
	return out, nil
}

// verifyOne checks a stored signature under the domain stored with it (chainId
// + salt), not the current config: changing EIP712_CHAIN_ID or APP_ENV later
// must not invalidate past rulings.
func (u *CaseUsecase) verifyOne(ctx context.Context, s *entity.DecisionSignature) (string, error) {
	if len(s.DomainSalt) != 32 || s.ChainID <= 0 {
		return "signed before the domain was recorded (pre-0009 dev data); not verifiable", nil
	}
	dom := u.cfg.Domains.Decision // name + version are fixed in code
	dom.ChainID = s.ChainID
	copy(dom.Salt[:], s.DomainSalt)
	var ev [32]byte
	copy(ev[:], s.EvidenceHash)
	d := eip712.Decision{CaseID: s.CaseID, Action: s.Action, Outcome: s.Outcome, Amount: s.Amount, Currency: s.Currency,
		EvidenceHash: ev, Nonce: s.Nonce, Deadline: big.NewInt(s.Deadline)}
	h := d.Digest(dom)
	if string(h[:]) != string(s.TypedDataHash) {
		return "stored fields do not hash to the stored typed-data hash", nil
	}
	addr, err := eip712.Recover(h, s.Signature)
	if err != nil {
		return "signature does not recover", nil
	}
	w, err := u.store.ArbiterWallet(ctx, s.ArbiterWalletID)
	if err != nil {
		return "", err
	}
	switch {
	case eip712.Lower(addr) != w.Address || w.Address != s.SignerAddress:
		return "signer is not the recorded arbiter wallet", nil
	case w.AccountID != s.SignerAccount:
		return "wallet belongs to another account", nil
	case !w.ValidAt(s.SignedAt):
		return "wallet was not valid when the decision was received", nil
	}
	return "", nil
}

// --- arbiter wallet registry (§6.3)

// RegisterWallet records a staff member's wallet, pending a second admin's
// approval. The signature proves they hold the key; the account comes from
// the gateway identity, never from the body.
func (u *CaseUsecase) RegisterWallet(ctx context.Context, v Viewer, wallet, nonce string, deadline int64,
	signature string) (*entity.ArbiterWallet, error) {
	const op = "CaseUsecase.RegisterWallet"
	if !v.Moderator && !v.Admin {
		return nil, ErrForbidden
	}
	n, ok := parseNonce(nonce)
	sigBytes, ok2 := unhex(signature, 65)
	if !common.IsHexAddress(wallet) || !ok || !ok2 {
		return nil, fmt.Errorf("%w: wallet (0x address), nonce (decimal uint256), signature (65 bytes hex)", ErrBadSignature)
	}
	if err := checkDeadline(deadline); err != nil {
		return nil, err
	}
	addr := common.HexToAddress(wallet)
	signer, err := eip712.Recover(eip712.Registration{AccountID: v.AccountID, Wallet: addr, Nonce: n,
		Deadline: big.NewInt(deadline)}.Digest(u.cfg.Domains.Registration), sigBytes)
	if err != nil || signer != addr {
		return nil, ErrSignerNotAllowed // not signed by the wallet being registered
	}
	w := &entity.ArbiterWallet{ID: uuid.New(), AccountID: v.AccountID, Address: eip712.Lower(addr), RegNonce: n,
		RegDeadline: time.Unix(deadline, 0).UTC(), ProofSig: sigBytes, RegisteredAt: realNow()}
	err = u.store.InTx(ctx, func(tx *repository.Tx) error { return tx.InsertArbiterWallet(ctx, w) })
	switch {
	case errors.Is(err, repository.ErrNonceReused):
		return nil, ErrNonceReused
	case errors.Is(err, repository.ErrDuplicate):
		return nil, ErrWalletExists
	case err != nil:
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return w, nil
}

// RegistrationTypedData is the EIP-712 payload for registering wallet as the
// caller's arbiter wallet (the client adds nonce and deadline).
func (u *CaseUsecase) RegistrationTypedData(v Viewer, wallet string) (map[string]any, error) {
	if !v.Moderator && !v.Admin {
		return nil, ErrForbidden
	}
	if !common.IsHexAddress(wallet) {
		return nil, fmt.Errorf("%w: wallet must be a 0x address", ErrValidation)
	}
	return eip712.RegistrationTypedData(u.cfg.Domains.Registration, v.AccountID, common.HexToAddress(wallet)), nil
}

// ApproveWallet is a second admin making a pending wallet valid from now.
func (u *CaseUsecase) ApproveWallet(ctx context.Context, v Viewer, id uuid.UUID) (*entity.ArbiterWallet, error) {
	return u.onWallet(ctx, v, id, func(w *entity.ArbiterWallet, now time.Time) error {
		if w.AccountID == v.AccountID {
			return ErrForbidden // nobody approves their own wallet
		}
		if w.State() != "pending" {
			return ErrInvalidState
		}
		by := v.AccountID
		w.ApprovedBy, w.ValidFrom = &by, &now
		return nil
	})
}

// RevokeWallet ends a wallet (or rejects a pending one). The row stays:
// decisions it signed before now keep verifying.
func (u *CaseUsecase) RevokeWallet(ctx context.Context, v Viewer, id uuid.UUID) (*entity.ArbiterWallet, error) {
	return u.onWallet(ctx, v, id, func(w *entity.ArbiterWallet, now time.Time) error {
		if w.State() == "revoked" {
			return ErrInvalidState
		}
		by := v.AccountID
		w.RevokedBy, w.RevokedAt = &by, &now
		return nil
	})
}

func (u *CaseUsecase) onWallet(ctx context.Context, v Viewer, id uuid.UUID,
	fn func(w *entity.ArbiterWallet, now time.Time) error) (*entity.ArbiterWallet, error) {
	if !v.Admin {
		return nil, ErrForbidden
	}
	var out *entity.ArbiterWallet
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		w, err := tx.LockArbiterWallet(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrWalletNotFound
		}
		if err != nil {
			return err
		}
		if err := fn(w, realNow()); err != nil {
			return err
		}
		out = w
		return tx.SaveArbiterWallet(ctx, w)
	})
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.onWallet: %w", err)
	}
	return out, nil
}

// Wallets lists arbiter wallets: admins see everyone's (optionally by
// state), other staff only their own.
func (u *CaseUsecase) Wallets(ctx context.Context, v Viewer, state string) ([]*entity.ArbiterWallet, error) {
	if !v.Moderator && !v.Admin {
		return nil, ErrForbidden
	}
	if state != "" && state != "pending" && state != "active" && state != "revoked" {
		return nil, fmt.Errorf("%w: state must be pending, active or revoked", ErrValidation)
	}
	var account *uuid.UUID
	if !v.Admin {
		account = &v.AccountID
	}
	ws, err := u.store.ArbiterWallets(ctx, account, state)
	if err != nil {
		return nil, fmt.Errorf("CaseUsecase.Wallets: %w", err)
	}
	return ws, nil
}
