package usecase

import (
	"context"
	"crypto/ecdsa"
	"encoding/hex"
	"errors"
	"math/big"
	"strings"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/eip712"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// arbiter is a staff member and the key of their wallet (fresh per test, so
// tests sharing the DB never collide on the live-address index).
type arbiter struct {
	v    Viewer
	key  *ecdsa.PrivateKey
	addr common.Address
	w    *entity.ArbiterWallet
}

func newKey(t *testing.T) (*ecdsa.PrivateKey, common.Address) {
	t.Helper()
	k, err := crypto.GenerateKey()
	if err != nil {
		t.Fatal(err)
	}
	return k, crypto.PubkeyToAddress(k.PublicKey)
}

func signHex(t *testing.T, k *ecdsa.PrivateKey, d [32]byte) string {
	t.Helper()
	sig, err := crypto.Sign(d[:], k) // v = 0/1: Recover accepts it as wallets' 27/28
	if err != nil {
		t.Fatal(err)
	}
	return "0x" + hex.EncodeToString(sig)
}

func randNonce() *big.Int {
	n, _ := new(big.Int).SetString(strings.ReplaceAll(uuid.NewString(), "-", ""), 16)
	return n
}

func soon() int64 { return time.Now().Add(5 * time.Minute).Unix() }

// testDomains are the domains newEnv's usecase verifies against ("test" salt).
var testDomains = eip712.NewDomains(43113, "test")

// registration signs ArbiterRegistration for account with key.
func registration(t *testing.T, k *ecdsa.PrivateKey, account uuid.UUID, wallet common.Address, nonce *big.Int, deadline int64) string {
	return registrationIn(t, testDomains.Registration, k, account, wallet, nonce, deadline)
}

func registrationIn(t *testing.T, dom eip712.Domain, k *ecdsa.PrivateKey, account uuid.UUID, wallet common.Address, nonce *big.Int, deadline int64) string {
	return signHex(t, k, eip712.Registration{AccountID: account, Wallet: wallet, Nonce: nonce, Deadline: big.NewInt(deadline)}.Digest(dom))
}

// arbiter registers a wallet for v and has approver (another admin) approve it.
func (e *env) arbiter(v, approver Viewer) arbiter {
	e.t.Helper()
	k, addr := newKey(e.t)
	n := randNonce()
	w, err := e.cases.RegisterWallet(context.Background(), v, addr.Hex(), n.String(), soon(), registration(e.t, k, v.AccountID, addr, n, soon()))
	if err != nil {
		e.t.Fatalf("register: %v", err)
	}
	if w, err = e.cases.ApproveWallet(context.Background(), approver, w.ID); err != nil {
		e.t.Fatalf("approve wallet: %v", err)
	}
	return arbiter{v: v, key: k, addr: addr, w: w}
}

func (e *env) evidenceHash(caseNo string) [32]byte {
	e.t.Helper()
	var h [32]byte
	c := e.get(caseNo)
	if err := e.store.InTx(context.Background(), func(tx *repository.Tx) error {
		var err error
		h, err = tx.EvidenceHash(context.Background(), c.ID)
		return err
	}); err != nil {
		e.t.Fatal(err)
	}
	return h
}

// signFor is what a staff wallet sends for a ruling on the case as it stands.
func (e *env) signFor(k *ecdsa.PrivateKey, caseNo string, action uint8, outcome string) *Signed {
	return e.signIn(testDomains.Decision, k, caseNo, action, outcome)
}

// signIn is signFor under domain dom (another chain, app or environment).
func (e *env) signIn(dom eip712.Domain, k *ecdsa.PrivateKey, caseNo string, action uint8, outcome string) *Signed {
	e.t.Helper()
	ev := e.evidenceHash(caseNo)
	d := decisionFor(e.get(caseNo), action, outcome, ev)
	d.Nonce, d.Deadline = randNonce(), big.NewInt(soon())
	return &Signed{Nonce: d.Nonce.String(), Deadline: d.Deadline.Int64(), Signature: signHex(e.t, k, d.Digest(dom)),
		EvidenceHash: "0x" + hex.EncodeToString(ev[:])}
}

func (e *env) signatures(caseNo string) int {
	return e.count(`SELECT count(*) FROM dispute.decision_signatures WHERE case_id = $1`, e.get(caseNo).ID)
}

// §6.3: proof of the key, nonce once, second admin approves, revoke keeps the row.
func TestRegisterWallet_ProofNonceApprovalRevocation(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	mod, a1, a2 := staff(true), staff(false), staff(false)
	k, addr := newKey(t)
	other, _ := newKey(t)
	n := randNonce()
	good := registration(t, k, mod.AccountID, addr, n, soon())

	for name, tc := range map[string]struct {
		v        Viewer
		wallet   string
		deadline int64
		sig      string
		want     error
	}{
		"not staff":                  {Viewer{AccountID: uuid.New()}, addr.Hex(), soon(), good, ErrForbidden},
		"not an address":             {mod, "0x1234", soon(), good, ErrBadSignature},
		"short signature":            {mod, addr.Hex(), soon(), "0xabcd", ErrBadSignature},
		"deadline passed":            {mod, addr.Hex(), time.Now().Add(-time.Second).Unix(), registration(t, k, mod.AccountID, addr, n, time.Now().Add(-time.Second).Unix()), ErrSignatureExpired},
		"deadline > 15 minutes":      {mod, addr.Hex(), time.Now().Add(20 * time.Minute).Unix(), registration(t, k, mod.AccountID, addr, n, time.Now().Add(20*time.Minute).Unix()), ErrSignatureExpired},
		"another key signed":         {mod, addr.Hex(), soon(), registration(t, other, mod.AccountID, addr, n, soon()), ErrSignerNotAllowed},
		"signed for another account": {mod, addr.Hex(), soon(), registration(t, k, uuid.New(), addr, n, soon()), ErrSignerNotAllowed},
		"signed with the staging salt": {mod, addr.Hex(), soon(),
			registrationIn(t, eip712.NewDomains(43113, "staging").Registration, k, mod.AccountID, addr, n, soon()), ErrSignerNotAllowed},
	} {
		if _, err := e.cases.RegisterWallet(ctx, tc.v, tc.wallet, n.String(), tc.deadline, tc.sig); !errors.Is(err, tc.want) {
			t.Errorf("%s: %v, want %v", name, err, tc.want)
		}
	}
	w, err := e.cases.RegisterWallet(ctx, mod, addr.Hex(), n.String(), soon(), good)
	if err != nil || w.State() != "pending" || w.Address != strings.ToLower(addr.Hex()) || w.AccountID != mod.AccountID {
		t.Fatalf("register: %+v %v", w, err)
	}
	n2 := randNonce()
	if _, err := e.cases.RegisterWallet(ctx, mod, addr.Hex(), n2.String(), soon(),
		registration(t, k, mod.AccountID, addr, n2, soon())); !errors.Is(err, ErrWalletExists) {
		t.Fatalf("second live wallet: %v", err)
	}
	for name, v := range map[string]Viewer{"self": {AccountID: mod.AccountID, Admin: true}, "moderator": staff(true)} {
		if _, err := e.cases.ApproveWallet(ctx, v, w.ID); !errors.Is(err, ErrForbidden) {
			t.Errorf("approve by %s: %v", name, err)
		}
	}
	if _, err := e.cases.ApproveWallet(ctx, a1, uuid.New()); !errors.Is(err, ErrWalletNotFound) {
		t.Fatalf("unknown wallet: %v", err)
	}
	if w, err = e.cases.ApproveWallet(ctx, a1, w.ID); err != nil || w.State() != "active" || *w.ApprovedBy != a1.AccountID {
		t.Fatalf("approve: %+v %v", w, err)
	}
	if _, err := e.cases.ApproveWallet(ctx, a2, w.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("approve twice: %v", err)
	}
	mine, _ := e.cases.Wallets(ctx, mod, "")
	all, _ := e.cases.Wallets(ctx, a2, "active")
	if len(mine) != 1 || mine[0].ID != w.ID || !containsWallet(all, w.ID) {
		t.Fatalf("lists: mine %d, admin active has it %v", len(mine), containsWallet(all, w.ID))
	}
	if w, err = e.cases.RevokeWallet(ctx, a2, w.ID); err != nil || w.State() != "revoked" {
		t.Fatalf("revoke: %+v %v", w, err)
	}
	if _, err := e.cases.RevokeWallet(ctx, a2, w.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("revoke twice: %v", err)
	}
	// the registration signature cannot be replayed once the wallet is gone
	if _, err := e.cases.RegisterWallet(ctx, mod, addr.Hex(), n.String(), soon(), good); !errors.Is(err, ErrNonceReused) {
		t.Fatalf("replayed registration: %v", err)
	}
	// a pending wallet rejected (revoked) can never be approved after
	k3, addr3 := newKey(t)
	n3 := randNonce()
	p, err := e.cases.RegisterWallet(ctx, mod, addr3.Hex(), n3.String(), soon(), registration(t, k3, mod.AccountID, addr3, n3, soon()))
	if err != nil {
		t.Fatal(err)
	}
	_, _ = e.cases.RevokeWallet(ctx, a1, p.ID)
	if _, err := e.cases.ApproveWallet(ctx, a2, p.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("approving a rejected registration: %v", err)
	}

	// the DB holds the line too: no delete, no edit, no self-approval
	for name, sql := range map[string]string{
		"delete":        `DELETE FROM dispute.arbiter_wallets WHERE id = $1`,
		"edit address":  `UPDATE dispute.arbiter_wallets SET address = '0x' || repeat('0', 40) WHERE id = $1`,
		"re-revoke":     `UPDATE dispute.arbiter_wallets SET revoked_at = revoked_at + interval '1 day' WHERE id = $1`,
		"approve after": `UPDATE dispute.arbiter_wallets SET approved_by = gen_random_uuid(), valid_from = now() WHERE id = $1`,
	} {
		id := w.ID
		if name == "approve after" {
			id = p.ID
		}
		if _, err := e.pool.Exec(ctx, sql, id); err == nil {
			t.Errorf("DB allowed %s", name)
		}
	}
	k4, addr4 := newKey(t)
	n4 := randNonce()
	q, _ := e.cases.RegisterWallet(ctx, a1, addr4.Hex(), n4.String(), soon(), registration(t, k4, a1.AccountID, addr4, n4, soon()))
	if _, err := e.pool.Exec(ctx, `UPDATE dispute.arbiter_wallets SET approved_by = account_id, valid_from = now() WHERE id = $1`,
		q.ID); err == nil {
		t.Error("DB allowed self-approval")
	}
}

func containsWallet(ws []*entity.ArbiterWallet, id uuid.UUID) bool {
	for _, w := range ws {
		if w.ID == id {
			return true
		}
	}
	return false
}

// S2 + §6.2: with signatures required every way of getting it wrong is
// refused without writing anything; the right signature rules and is chained.
func TestDecideSigned_Required_RejectsEachFaultThenRules(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	e.cases.cfg.RequireSignature = true
	d := e.review("VND", "150000")
	mod, a1 := staff(true), staff(false)
	if _, err := e.cases.Claim(ctx, mod, d.caseNo); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.Decide(ctx, mod, d.caseNo, "favor_buyer", reason60); !errors.Is(err, ErrSignatureRequired) {
		t.Fatalf("unsigned: %v", err)
	}
	// a wallet that is only registered (not approved) cannot sign
	pk, paddr := newKey(t)
	n := randNonce()
	pending, err := e.cases.RegisterWallet(ctx, mod, paddr.Hex(), n.String(), soon(), registration(t, pk, mod.AccountID, paddr, n, soon()))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.DecideSigned(ctx, mod, d.caseNo, "favor_buyer", reason60,
		e.signFor(pk, d.caseNo, eip712.ActionDecide, "favor_buyer")); !errors.Is(err, ErrSignerNotAllowed) {
		t.Fatalf("pending wallet: %v", err)
	}
	_, _ = e.cases.RevokeWallet(ctx, a1, pending.ID)
	arb := e.arbiter(mod, a1)
	someone := e.arbiter(staff(true), a1) // another moderator's approved wallet

	expired := e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_buyer")
	expired.Deadline = time.Now().Add(-time.Minute).Unix()
	tooFar := e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_buyer")
	tooFar.Deadline = time.Now().Add(time.Hour).Unix()
	short := e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_buyer")
	short.Signature = short.Signature[:20]
	badNonce := e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_buyer")
	badNonce.Nonce = "-1"
	ev := e.evidenceHash(d.caseNo)
	regAsDecision := &Signed{Nonce: "7", Deadline: soon(), EvidenceHash: "0x" + hex.EncodeToString(ev[:]),
		Signature: registration(t, arb.key, mod.AccountID, arb.addr, big.NewInt(7), soon())}
	underDomain := func(dom eip712.Domain) *Signed { // the arbiter's own wallet, signing under another domain
		return e.signIn(dom, arb.key, d.caseNo, eip712.ActionDecide, "favor_buyer")
	}
	anvilChain, renamed := testDomains.Decision, testDomains.Decision
	anvilChain.ChainID, renamed.Name = 31337, "Prova escrow-service"
	staging := eip712.NewDomains(43113, "staging").Decision // same chain, another environment's salt
	stranger, _ := newKey(t)                                // never registered
	for name, tc := range map[string]struct {
		v       Viewer
		outcome string
		sig     *Signed
		want    error
	}{
		"deadline passed":                    {mod, "favor_buyer", expired, ErrSignatureExpired},
		"deadline > 15 minutes":              {mod, "favor_buyer", tooFar, ErrSignatureExpired},
		"short signature":                    {mod, "favor_buyer", short, ErrBadSignature},
		"negative nonce":                     {mod, "favor_buyer", badNonce, ErrBadSignature},
		"signed favor_seller, sent buyer":    {mod, "favor_buyer", e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_seller"), ErrSignerNotAllowed},
		"signed as approve":                  {mod, "favor_buyer", e.signFor(arb.key, d.caseNo, eip712.ActionApprove, "favor_buyer"), ErrSignerNotAllowed},
		"another staff member's wallet":      {mod, "favor_buyer", e.signFor(someone.key, d.caseNo, eip712.ActionDecide, "favor_buyer"), ErrSignerNotAllowed},
		"registration signature as decision": {mod, "favor_buyer", regAsDecision, ErrSignerNotAllowed},
		"signed on chain 31337 (Anvil)":      {mod, "favor_buyer", underDomain(anvilChain), ErrSignerNotAllowed},
		"signed under another domain name":   {mod, "favor_buyer", underDomain(renamed), ErrSignerNotAllowed},
		"signed with the staging salt":       {mod, "favor_buyer", underDomain(staging), ErrSignerNotAllowed},
		"key with no arbiter wallet":         {mod, "favor_buyer", e.signFor(stranger, d.caseNo, eip712.ActionDecide, "favor_buyer"), ErrSignerNotAllowed},
		"role lost (§6.2 step 0)":            {Viewer{AccountID: mod.AccountID}, "favor_buyer", e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_buyer"), ErrNotFound},
	} {
		if _, err := e.cases.DecideSigned(ctx, tc.v, d.caseNo, tc.outcome, reason60, tc.sig); !errors.Is(err, tc.want) {
			t.Errorf("%s: %v, want %v", name, err, tc.want)
		}
	}
	// the amount is bound: a signature over another amount does not recover to the wallet
	c := e.get(d.caseNo)
	forged := decisionFor(c, eip712.ActionDecide, "favor_buyer", ev)
	forged.Amount, forged.Nonce, forged.Deadline = big.NewInt(1), randNonce(), big.NewInt(soon())
	if _, err := e.cases.DecideSigned(ctx, mod, d.caseNo, "favor_buyer", reason60, &Signed{Nonce: forged.Nonce.String(),
		Deadline: forged.Deadline.Int64(), Signature: signHex(t, arb.key, forged.Digest(testDomains.Decision)),
		EvidenceHash: "0x" + hex.EncodeToString(ev[:])}); !errors.Is(err, ErrSignerNotAllowed) {
		t.Fatalf("other amount: %v", err)
	}
	// new evidence after signing → STALE_CASE, staff reload and sign again
	stale := e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_buyer")
	e.newEvidence(d.buyer, d.caseNo)
	if _, err := e.cases.DecideSigned(ctx, mod, d.caseNo, "favor_buyer", reason60, stale); !errors.Is(err, ErrStaleCase) {
		t.Fatalf("stale evidence: %v", err)
	}
	if e.signatures(d.caseNo) != 0 || e.get(d.caseNo).Status != entity.StatusInReview {
		t.Fatal("a refused signature must write nothing")
	}

	good := e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_buyer")
	c, err = e.cases.DecideSigned(ctx, mod, d.caseNo, "favor_buyer", reason60, good)
	if err != nil || c.Status != entity.StatusAppealWindow {
		t.Fatalf("signed decision: %+v %v", c, err)
	}
	var typed, payload []byte
	var wallet string
	if err := e.pool.QueryRow(ctx, `SELECT s.typed_data_hash, s.signer_address, ev.payload_hash
		FROM dispute.decision_signatures s JOIN dispute.case_events ev ON ev.case_id = s.case_id AND ev.action = 'decision_signed'
		WHERE s.case_id = $1 AND s.action = 1 AND s.amount = 150000`, c.ID).Scan(&typed, &wallet, &payload); err != nil {
		t.Fatalf("signature row + decision_signed event: %v", err)
	}
	if string(typed) != string(payload) || wallet != strings.ToLower(arb.addr.Hex()) {
		t.Fatal("the chained payload is the typed-data hash, signed by the arbiter wallet")
	}
	e.chainIntact(d.caseNo)

	// the same (signer, nonce) on another case → NONCE_REUSED
	d2 := e.review("VND", "90000")
	_, _ = e.cases.Claim(ctx, mod, d2.caseNo)
	again := e.signFor(arb.key, d2.caseNo, eip712.ActionDecide, "favor_seller")
	ev2 := decisionFor(e.get(d2.caseNo), eip712.ActionDecide, "favor_seller", e.evidenceHash(d2.caseNo))
	ev2.Nonce, _ = new(big.Int).SetString(good.Nonce, 10)
	ev2.Deadline = big.NewInt(again.Deadline)
	again.Nonce, again.Signature = good.Nonce, signHex(t, arb.key, ev2.Digest(testDomains.Decision))
	if _, err := e.cases.DecideSigned(ctx, mod, d2.caseNo, "favor_seller", reason60, again); !errors.Is(err, ErrNonceReused) {
		t.Fatalf("nonce reused: %v", err)
	}
	checks, err := e.cases.VerifyStoredSignatures(ctx, mod, d.caseNo)
	if err != nil || len(checks) != 1 || !checks[0].Valid {
		t.Fatalf("verify stored: %+v %v", checks, err)
	}
	if _, err := e.cases.VerifyStoredSignatures(ctx, d.buyer, d.caseNo); !errors.Is(err, ErrForbidden) {
		t.Fatalf("parties do not call the staff verify: %v", err)
	}
}

// Four-eyes: the proposal and the approval each carry a signature; the
// approver signs the proposed outcome; a rejection needs none.
func TestApproveSigned_FourEyes_TwoSignatures(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	e.cases.cfg.RequireSignature = true
	d := e.review("VND", "5000000") // above the moderator limit
	a1, a2, a3 := staff(false), staff(false), staff(false)
	p, q := e.arbiter(a1, a3), e.arbiter(a2, a3)
	_, _ = e.cases.Claim(ctx, a1, d.caseNo)
	if c, err := e.cases.DecideSigned(ctx, a1, d.caseNo, "favor_buyer", reason60,
		e.signFor(p.key, d.caseNo, eip712.ActionDecide, "favor_buyer")); err != nil || c.Status != entity.StatusAwaitingApproval {
		t.Fatalf("signed proposal: %+v %v", c, err)
	}
	if _, err := e.cases.Approve(ctx, a2, d.caseNo, true, ""); !errors.Is(err, ErrSignatureRequired) {
		t.Fatalf("unsigned approval: %v", err)
	}
	// one person cannot sign both steps: not with their own wallet, nor the approver with the proposer's
	if _, err := e.cases.ApproveSigned(ctx, a1, d.caseNo, true, "", e.signFor(p.key, d.caseNo, eip712.ActionApprove,
		"favor_buyer")); !errors.Is(err, ErrForbidden) {
		t.Fatalf("proposer approving their own proposal: %v", err)
	}
	if _, err := e.cases.ApproveSigned(ctx, a2, d.caseNo, true, "", e.signFor(p.key, d.caseNo, eip712.ActionApprove,
		"favor_buyer")); !errors.Is(err, ErrSignerNotAllowed) {
		t.Fatalf("approver signing with the proposer's wallet: %v", err)
	}
	if _, err := e.cases.ApproveSigned(ctx, a2, d.caseNo, true, "", e.signFor(q.key, d.caseNo, eip712.ActionApprove,
		"favor_seller")); !errors.Is(err, ErrSignerNotAllowed) {
		t.Fatalf("approver signed another outcome: %v", err)
	}
	c, err := e.cases.ApproveSigned(ctx, a2, d.caseNo, true, "", e.signFor(q.key, d.caseNo, eip712.ActionApprove, "favor_buyer"))
	if err != nil || c.Status != entity.StatusAppealWindow {
		t.Fatalf("signed approval: %+v %v", c, err)
	}
	if e.count(`SELECT count(*) FROM dispute.decision_signatures WHERE case_id = $1 AND
		((action = 1 AND signer_account = $2) OR (action = 2 AND signer_account = $3)) AND amount = 5000000`,
		c.ID, a1.AccountID, a2.AccountID) != 2 {
		t.Fatal("proposal and approval signatures")
	}
	checks, _ := e.cases.VerifyStoredSignatures(ctx, a3, d.caseNo)
	if len(checks) != 2 || !checks[0].Valid || !checks[1].Valid {
		t.Fatalf("both verify: %+v", checks)
	}

	// rejecting a proposal is not signed
	d2 := e.review("VND", "6000000")
	_, _ = e.cases.Claim(ctx, a1, d2.caseNo)
	_, _ = e.cases.DecideSigned(ctx, a1, d2.caseNo, "favor_seller", reason60, e.signFor(p.key, d2.caseNo, eip712.ActionDecide, "favor_seller"))
	if c, err := e.cases.Approve(ctx, a2, d2.caseNo, false, "Rationale does not address the build log"); err != nil ||
		c.Status != entity.StatusInReview {
		t.Fatalf("unsigned rejection: %+v %v", c, err)
	}
}

// §6.2 step 8: a wallet revoked after signing leaves the old decision valid;
// a decision received after revocation is refused; tampered rows fail.
func TestVerifyStoredSignatures_RevokedLater_OldStillValid(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	e.cases.cfg.RequireSignature = true
	d := e.review("VND", "150000")
	mod, a1 := staff(true), staff(false)
	arb := e.arbiter(mod, a1)
	_, _ = e.cases.Claim(ctx, mod, d.caseNo)
	if _, err := e.cases.DecideSigned(ctx, mod, d.caseNo, "favor_seller", reason60,
		e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_seller")); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cases.RevokeWallet(ctx, a1, arb.w.ID); err != nil {
		t.Fatal(err)
	}
	checks, err := e.cases.VerifyStoredSignatures(ctx, a1, d.caseNo)
	if err != nil || len(checks) != 1 || !checks[0].Valid {
		t.Fatalf("revoked after signing: %+v %v", checks, err)
	}
	d2 := e.review("VND", "150000")
	_, _ = e.cases.Claim(ctx, mod, d2.caseNo)
	if _, err := e.cases.DecideSigned(ctx, mod, d2.caseNo, "favor_seller", reason60,
		e.signFor(arb.key, d2.caseNo, eip712.ActionDecide, "favor_seller")); !errors.Is(err, ErrSignerNotAllowed) {
		t.Fatalf("signed with a revoked wallet: %v", err)
	}

	// tampering (in memory: the table is append-only) is caught
	sigs, _ := e.store.DecisionSignatures(ctx, e.get(d.caseNo).ID)
	s := *sigs[0]
	s.Amount = big.NewInt(150000)
	if r, _ := e.cases.verifyOne(ctx, &s); r == "" {
		t.Fatal("changed amount still verifies")
	}
	s = *sigs[0]
	s.SignedAt = arb.w.ValidFrom.Add(-time.Second)
	if r, _ := e.cases.verifyOne(ctx, &s); r == "" {
		t.Fatal("signed before the wallet was valid still verifies")
	}
	s = *sigs[0]
	s.SignerAccount = uuid.New()
	if r, _ := e.cases.verifyOne(ctx, &s); r == "" {
		t.Fatal("wallet of another account still verifies")
	}
	if _, err := e.pool.Exec(ctx, `UPDATE dispute.decision_signatures SET amount = 1 WHERE id = $1`, sigs[0].ID); err == nil {
		t.Fatal("decision_signatures must be append-only")
	}
}

// Each row keeps the domain it was verified under; re-verification uses it,
// not the current config. A row without one (pre-0009) is reported, not passed.
func TestVerifyStoredSignatures_StoredDomain_NotCurrentConfig(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	e.cases.cfg.RequireSignature = true
	d := e.review("VND", "150000")
	mod, a1 := staff(true), staff(false)
	arb := e.arbiter(mod, a1)
	_, _ = e.cases.Claim(ctx, mod, d.caseNo)
	if _, err := e.cases.DecideSigned(ctx, mod, d.caseNo, "favor_seller", reason60,
		e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_seller")); err != nil {
		t.Fatal(err)
	}
	sigs, _ := e.store.DecisionSignatures(ctx, e.get(d.caseNo).ID)
	if len(sigs) != 1 || sigs[0].ChainID != 43113 || string(sigs[0].DomainSalt) != string(testDomains.Decision.Salt[:]) {
		t.Fatalf("stored domain: %+v", sigs)
	}

	e.cases.cfg.Domains = eip712.NewDomains(31337, "staging") // config moved on
	checks, err := e.cases.VerifyStoredSignatures(ctx, a1, d.caseNo)
	if err != nil || len(checks) != 1 || !checks[0].Valid {
		t.Fatalf("verified against the current config, not the stored domain: %+v %v", checks, err)
	}
	s := *sigs[0]
	s.DomainSalt = func() []byte { x := eip712.EnvSalt("staging"); return x[:] }()
	if r, _ := e.cases.verifyOne(ctx, &s); r == "" {
		t.Fatal("a changed stored salt still verifies")
	}
	s = *sigs[0]
	s.ChainID = 31337
	if r, _ := e.cases.verifyOne(ctx, &s); r == "" {
		t.Fatal("a changed stored chain id still verifies")
	}
	s = *sigs[0]
	s.DomainSalt, s.ChainID = nil, 0
	if r, _ := e.cases.verifyOne(ctx, &s); r == "" {
		t.Fatal("a row without a recorded domain must not pass")
	}
	if _, err := e.pool.Exec(ctx, `INSERT INTO dispute.decision_signatures (id, case_id, action, signer_account,
		arbiter_wallet_id, signer_address, outcome, amount, currency, evidence_hash, nonce, deadline, typed_data_hash,
		signature, signed_at) SELECT gen_random_uuid(), case_id, action, signer_account, arbiter_wallet_id, signer_address,
		outcome, amount, currency, evidence_hash, nonce + 1, deadline, typed_data_hash, signature, signed_at
		FROM dispute.decision_signatures WHERE id = $1`, sigs[0].ID); err == nil {
		t.Fatal("a new row without chain_id/domain_salt must be refused")
	}
}

// Appeal rulings on disputes are signed with action appeal_decide.
func TestDecideAppeal_Signed(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d, _ := e.decided("favor_buyer")
	e.cases.cfg.RequireSignature = true
	ev := e.newEvidence(d.seller, d.caseNo)
	if _, err := e.cases.Appeal(ctx, d.seller, d.caseNo, AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{ev}}); err != nil {
		t.Fatal(err)
	}
	a, a2 := staff(false), staff(false)
	arb := e.arbiter(a, a2)
	_, _ = e.cases.Claim(ctx, a, d.caseNo)
	if _, err := e.cases.DecideSigned(ctx, a, d.caseNo, "favor_seller", reason60,
		e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_seller")); !errors.Is(err, ErrSignerNotAllowed) {
		t.Fatalf("appeal signed as a first decision: %v", err)
	}
	c, err := e.cases.DecideSigned(ctx, a, d.caseNo, "favor_seller", reason60, e.signFor(arb.key, d.caseNo, eip712.ActionAppealDecide, "favor_seller"))
	if err != nil || c.Status != entity.StatusFinal || e.signatures(d.caseNo) != 1 {
		t.Fatalf("signed appeal: %+v %v", c, err)
	}
}

// DecisionTypedData returns what the wallet signs; signing it verbatim works.
func TestDecisionTypedData_MatchesWhatIsVerified(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	d := e.review("VND", "150000")
	if _, err := e.cases.DecisionTypedData(ctx, d.buyer, d.caseNo, "decide", "favor_buyer"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("party: %v", err)
	}
	if _, err := e.cases.DecisionTypedData(ctx, staff(true), d.caseNo, "veto", "favor_buyer"); !errors.Is(err, ErrValidation) {
		t.Fatalf("bad action: %v", err)
	}
	td, err := e.cases.DecisionTypedData(ctx, staff(true), d.caseNo, "decide", "favor_buyer")
	if err != nil {
		t.Fatal(err)
	}
	ev := e.evidenceHash(d.caseNo)
	msg := td["message"].(map[string]any)
	if msg["amount"] != "150000" || msg["currency"] != "VND" || msg["evidenceHash"] != "0x"+hex.EncodeToString(ev[:]) ||
		msg["caseId"] != "0x"+hex.EncodeToString(eip712.UUIDWord(e.get(d.caseNo).ID)) {
		t.Fatalf("typed data: %v", msg)
	}
	rt, err := e.cases.RegistrationTypedData(staff(false), "0x70997970C51812dc3A010C7d01b50e0d17dc79C8")
	if err != nil || rt["primaryType"] != "ArbiterRegistration" {
		t.Fatalf("registration typed data: %v %v", rt, err)
	}
}

// One clock for the whole case: evidence a party adds right after a ruling
// made on the demo clock counts as after it (P5 E2E regression: with a 2 s
// offset the evidence usecase, still on real time, made the appeal 400).
func TestClock_CaseEvidenceReportsShareTheDemoClock(t *testing.T) {
	old := Clock
	Clock = func() time.Time { return time.Now().Add(2 * time.Second) }
	t.Cleanup(func() { Clock = old })
	e := newEnv(t)
	d, _ := e.decided("favor_buyer")
	ev := e.newEvidence(d.seller, d.caseNo)
	if _, err := e.cases.Appeal(context.Background(), d.seller, d.caseNo,
		AppealRequest{Reason: reason120, EvidenceIDs: []uuid.UUID{ev}}); err != nil {
		t.Fatalf("appeal with evidence added after the ruling: %v", err)
	}
	// The web counts deadlines down from the business clock it gets with the case.
	if det, err := e.cases.Detail(context.Background(), d.seller, d.caseNo); err != nil || time.Until(det.Now) < time.Second {
		t.Fatalf("detail now %v (%v), want the demo clock (+2s)", det.Now, err)
	}
	if e.evidence.now == nil || e.reports.now == nil || e.cases.now().Sub(e.evidence.now()) > time.Second ||
		e.cases.now().Sub(e.reports.now()) > time.Second {
		t.Fatal("case, evidence and report usecases must start on the same clock")
	}
}

// §5: dispute follows escrow's demo clock offset, only ever forward.
func TestDevClock_ApplyClockAdvanced_ForwardOnly(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	t.Cleanup(func() { _, _ = e.pool.Exec(context.Background(), `DELETE FROM dispute.dev_clock`) })
	clk := NewDevClock(e.store)
	for _, bad := range []string{`{}`, `{"offset_seconds":-1}`, `{"offset_seconds":999999999999}`, `nope`} {
		if err := clk.ApplyClockAdvanced(ctx, []byte(bad)); err == nil {
			t.Errorf("accepted %s", bad)
		}
	}
	for _, p := range []string{`{"offset_seconds":691200}`, `{"offset_seconds":3600}`} { // +8 days, then a stale smaller one
		if err := clk.ApplyClockAdvanced(ctx, []byte(p)); err != nil {
			t.Fatal(err)
		}
	}
	if off, _ := e.store.DevClockOffset(ctx); off != 8*24*time.Hour {
		t.Fatalf("offset %s, want 192h (largest seen)", off)
	}
	if got := clk.Now(); got.Before(time.Now().Add(8*24*time.Hour - time.Minute)) {
		t.Fatalf("dev clock %v did not move", got)
	}
	// a case usecase on it sees deadlines pass: the seller's 72h answer window
	d := e.open()
	e.cases.now = clk.Now
	t.Cleanup(func() { e.cases.now = time.Now })
	for i := 0; i < 50 && e.get(d.caseNo).Status == entity.StatusAwaitingSeller; i++ {
		_, _ = e.cases.AdvanceDue(ctx)
	}
	if e.get(d.caseNo).Status == entity.StatusAwaitingSeller {
		t.Fatal("72h response window did not pass on the demo clock")
	}
}

// ADR-038 D7: security times are real time even when the demo clock is ahead.
// Wallet validity (registered_at, valid_from, revoked_at), signed_at and the
// signature deadline follow time.Now; case events follow the business clock.
func TestSecurityTimes_RealClock_DemoClockOnlyBusiness(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	e.cases.cfg.RequireSignature = true
	d, d2 := e.review("VND", "150000"), e.review("VND", "150000") // both IN_REVIEW, then the demo clock jumps
	ahead := 10 * 24 * time.Hour
	e.cases.now = func() time.Time { return time.Now().Add(ahead) }
	near := func(at time.Time) bool { return time.Since(at).Abs() < time.Minute }

	mod, a1 := staff(true), staff(false)
	arb := e.arbiter(mod, a1)
	if !near(arb.w.RegisteredAt) || !near(*arb.w.ValidFrom) {
		t.Fatalf("wallet times on the demo clock: registered %s valid_from %s", arb.w.RegisteredAt, arb.w.ValidFrom)
	}
	_, _ = e.cases.Claim(ctx, mod, d.caseNo)
	if _, err := e.cases.DecideSigned(ctx, mod, d.caseNo, "favor_seller", reason60,
		e.signFor(arb.key, d.caseNo, eip712.ActionDecide, "favor_seller")); err != nil {
		t.Fatalf("a deadline 5 real minutes ahead is valid whatever the demo clock says: %v", err)
	}
	var signedAt, eventAt time.Time
	if err := e.pool.QueryRow(ctx, `SELECT s.signed_at, ev.created_at FROM dispute.decision_signatures s
		JOIN dispute.case_events ev ON ev.case_id = s.case_id AND ev.action = 'decision_signed'
		WHERE s.case_id = $1`, e.get(d.caseNo).ID).Scan(&signedAt, &eventAt); err != nil {
		t.Fatal(err)
	}
	if !near(signedAt) || !near(eventAt.Add(-ahead)) {
		t.Fatalf("signed_at %s must be real time, the event %s business time", signedAt, eventAt)
	}
	w, err := e.cases.RevokeWallet(ctx, a1, arb.w.ID)
	if err != nil || !near(*w.RevokedAt) {
		t.Fatalf("revoked_at on the demo clock: %+v %v", w, err)
	}
	checks, err := e.cases.VerifyStoredSignatures(ctx, a1, d.caseNo)
	if err != nil || len(checks) != 1 || !checks[0].Valid {
		t.Fatalf("signed before the revocation, on one clock: %+v %v", checks, err)
	}
	// revoked in real time: no demo jump makes the wallet sign again
	_, _ = e.cases.Claim(ctx, mod, d2.caseNo)
	if _, err := e.cases.DecideSigned(ctx, mod, d2.caseNo, "favor_seller", reason60,
		e.signFor(arb.key, d2.caseNo, eip712.ActionDecide, "favor_seller")); !errors.Is(err, ErrSignerNotAllowed) {
		t.Fatalf("revoked wallet: %v", err)
	}
}
