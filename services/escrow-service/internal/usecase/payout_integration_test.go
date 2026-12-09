package usecase

import (
	"context"
	"errors"
	"math/big"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

var admin = Viewer{AccountID: uuid.New(), Admin: true}

// completed returns a COMPLETED 150.000 VND order: payout 124.200, holdback
// 13.800 held 30 days, reserve 120.
func (e *env) completed() (*entity.Order, *PayoutUsecase) {
	e.t.Helper()
	o, s := e.funded()
	if _, err := s.Confirm(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID); err != nil {
		e.t.Fatal(err)
	}
	return e.order(o.ID), NewPayoutUsecase(e.store, make([]byte, 32))
}

func (e *env) id(sql string, args ...any) uuid.UUID {
	e.t.Helper()
	var id uuid.UUID
	if err := e.pool.QueryRow(context.Background(), sql, args...).Scan(&id); err != nil {
		e.t.Fatal(err)
	}
	return id
}

func (e *env) payoutID(orderID uuid.UUID, kind string) uuid.UUID {
	return e.id(`SELECT id FROM escrow.payouts WHERE order_id = $1 AND kind = $2`, orderID, kind)
}

func (e *env) releaseAll(p *PayoutUsecase) {
	e.t.Helper()
	for {
		n, err := p.ReleaseDueHoldbacks(context.Background())
		if err != nil {
			e.t.Fatal(err)
		}
		if n == 0 {
			return
		}
	}
}

func stepUp(id uuid.UUID) Viewer { return Viewer{AccountID: id, StepUp: true} }

var bankIn = AccountInput{Kind: entity.AccountBank, BankBIN: "970422", AccountNumber: "0123 456 789", AccountName: "nguyen van b"}

// spec test 1 (payout SCHEDULED) + 21 (one payout under racing workers is covered by UNIQUE(order_id, kind)).
func TestComplete_SchedulesPayoutAndHoldback(t *testing.T) {
	e := newEnv(t)
	o, _ := e.completed()
	if e.count(`SELECT count(*) FROM escrow.payouts WHERE order_id = $1 AND kind = 'main' AND amount = 124200
		AND status = 'SCHEDULED' AND seller_id = $2`, o.ID, o.SellerID) != 1 {
		t.Fatal("completion must schedule exactly one main payout of seller_net - holdback")
	}
	if e.count(`SELECT count(*) FROM escrow.holdbacks WHERE order_id = $1 AND amount = 13800 AND status = 'HELD'
		AND release_at = $2`, o.ID, o.CompletedAt.Add(30*24*time.Hour)) != 1 {
		t.Fatal("completion must hold 13.800 until completed_at + holdback_days")
	}
}

func TestMarkPayoutPaid_NeedsAccount_PaysOnce(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, p := e.completed()
	pid := e.payoutID(o.ID, entity.PayoutMain)

	if _, err := p.MarkPayoutPaid(ctx, Viewer{AccountID: o.SellerID}, pid, "FT1"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("seller marking own payout: %v", err)
	}
	if _, err := p.MarkPayoutPaid(ctx, admin, pid, "FT1"); !errors.Is(err, ErrPayoutAccountMissing) {
		t.Fatalf("no account: %v", err)
	}
	items, err := p.Payouts(ctx, admin, "")
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, it := range items {
		if it.Payout.ID == pid {
			found = it.Account == nil
		}
	}
	if !found {
		t.Fatal("scheduled payout without an account must be listed with account = nil")
	}

	if _, err := p.SetAccount(ctx, stepUp(o.SellerID), bankIn); err != nil {
		t.Fatal(err)
	}
	in, err := p.PayoutInstructions(ctx, admin, pid)
	if err != nil || in.AccountNumber != "0123456789" || in.AccountName != "NGUYEN VAN B" || in.BankBIN != "970422" {
		t.Fatalf("instructions: %+v %v", in, err)
	}
	if e.count(`SELECT count(*) FROM escrow.pii_access_log WHERE subject = 'payout' AND subject_id = $1 AND admin_id = $2`, pid, admin.AccountID) != 1 {
		t.Fatal("decrypting a payout destination must be audited")
	}
	if _, err := p.MarkPayoutPaid(ctx, admin, pid, "  "); !errors.Is(err, ErrValidation) {
		t.Fatalf("empty ref: %v", err)
	}
	paid, err := p.MarkPayoutPaid(ctx, admin, pid, "FT26092800001")
	if err != nil || paid.Status != "PAID" || paid.AccountID == nil {
		t.Fatalf("mark paid: %+v %v", paid, err)
	}
	if _, err := p.MarkPayoutPaid(ctx, admin, pid, "FT26092800001"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("paying twice: %v", err)
	}
	// seller_payable settled; the bank keeps fee + holdback (150.000 − 124.200)
	if e.ledger(o.ID, entity.AccountSellerPayable) != 0 || e.ledger(o.ID, entity.AccountBankClearing) != 25800 {
		t.Fatal("payout ledger")
	}
	if ev := e.outbox(o.ID, TopicPayoutPaid); len(ev) != 1 || ev[0]["amount"] != "124200" || ev[0]["kind"] != "main" {
		t.Fatalf("escrow.payout_paid = %v", ev)
	}
	if _, err := p.PayoutInstructions(ctx, admin, pid); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("instructions of a paid payout: %v", err)
	}
}

func TestMarkPayoutPaid_WalletOrder_PaidToEVMInWei(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	b := Viewer{AccountID: uuid.New(), Wallet: buyerW}
	o := e.create(b, e.listed().AssetID, MethodFujiNative)
	if err := e.chainConfirmed(o, tx64(uuid.NewString()[:8]), buyerW, o.Amount.String()); err != nil {
		t.Fatal(err)
	}
	if _, err := NewSettleUsecase(e.store, 100).Confirm(ctx, b, o.ID); err != nil {
		t.Fatal(err)
	}
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	pid := e.payoutID(o.ID, entity.PayoutMain)
	// a BANK account does not pay an AVAX payout
	if _, err := p.SetAccount(ctx, stepUp(o.SellerID), bankIn); err != nil {
		t.Fatal(err)
	}
	if _, err := p.MarkPayoutPaid(ctx, admin, pid, "0xabc"); !errors.Is(err, ErrPayoutAccountMissing) {
		t.Fatalf("AVAX payout with only a bank account: %v", err)
	}
	if _, err := p.SetAccount(ctx, stepUp(o.SellerID), AccountInput{Kind: entity.AccountEVM, WalletAddress: "0xAAAA000000000000000000000000000000000001"}); err != nil {
		t.Fatal(err)
	}
	in, err := p.PayoutInstructions(ctx, admin, pid)
	if err != nil || in.WalletAddress != "0xaaaa000000000000000000000000000000000001" || in.AccountNumber != "" {
		t.Fatalf("EVM instructions: %+v %v", in, err)
	}
	if _, err := p.MarkPayoutPaid(ctx, admin, pid, tx64("d")); err != nil {
		t.Fatal(err)
	}
	// 0.01 AVAX: fee 8e14, net 9.2e15, holdback 9.2e14 → payout 8.28e15 leaves the treasury
	if n := e.count(`SELECT count(*) FROM escrow.ledger_entries WHERE order_id = $1 AND account = 'chain_clearing'
		AND currency = 'AVAX_WEI' AND amount = -8280000000000000`, o.ID); n != 1 {
		t.Fatal("AVAX payout must leave through chain_clearing, in wei")
	}
}

// spec test 23.
func TestPayoutAccount_StepUpSealedLast4Replace(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	seller := uuid.New()
	if _, err := p.SetAccount(ctx, Viewer{AccountID: seller}, bankIn); !errors.Is(err, ErrStepUpRequired) {
		t.Fatalf("no step-up: %v", err)
	}
	for name, in := range map[string]AccountInput{
		"short bin":     {Kind: entity.AccountBank, BankBIN: "9704", AccountNumber: "0123456789", AccountName: "A B"},
		"letters in no": {Kind: entity.AccountBank, BankBIN: "970422", AccountNumber: "01234x6789", AccountName: "A B"},
		"accented name": {Kind: entity.AccountBank, BankBIN: "970422", AccountNumber: "0123456789", AccountName: "Nguyễn Văn B"},
		"bad address":   {Kind: entity.AccountEVM, WalletAddress: "0x123"},
		"bad kind":      {Kind: "PAYPAL"},
	} {
		if _, err := p.SetAccount(ctx, stepUp(seller), in); !errors.Is(err, ErrValidation) {
			t.Errorf("%s: %v", name, err)
		}
	}
	a, err := p.SetAccount(ctx, stepUp(seller), bankIn)
	if err != nil || a.Last4 != "6789" {
		t.Fatalf("set: %+v %v", a, err)
	}
	if e.count(`SELECT count(*) FROM escrow.payout_accounts WHERE id = $1
		AND position(convert_to('0123456789','UTF8') in account_number_enc) = 0`, a.ID) != 1 {
		t.Fatal("account number must be stored sealed")
	}
	if _, err := p.SetAccount(ctx, stepUp(seller), AccountInput{Kind: entity.AccountBank, BankBIN: "970436",
		AccountNumber: "9999888877", AccountName: "NGUYEN VAN B"}); err != nil {
		t.Fatal(err)
	}
	as, _ := p.Accounts(ctx, Viewer{AccountID: seller})
	if len(as) != 1 || as[0].Last4 != "8877" || e.count(`SELECT count(*) FROM escrow.payout_accounts
		WHERE seller_id = $1 AND deleted_at IS NOT NULL`, seller) != 1 {
		t.Fatalf("replace must keep one active account and soft-delete the old one: %+v", as)
	}
	if err := p.DeleteAccount(ctx, Viewer{AccountID: uuid.New()}, as[0].ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("deleting someone else's account: %v", err)
	}
	if err := p.DeleteAccount(ctx, Viewer{AccountID: seller}, as[0].ID); err != nil {
		t.Fatal(err)
	}
	if as, _ := p.Accounts(ctx, Viewer{AccountID: seller}); len(as) != 0 {
		t.Fatal("deleted account still listed")
	}
}

// spec test 19 (release): only on the release date, once.
func TestReleaseHoldback_OnReleaseDate_Once(t *testing.T) {
	e := newEnv(t)
	o, p := e.completed()
	e.releaseAll(p)
	if e.count(`SELECT count(*) FROM escrow.holdbacks WHERE order_id = $1 AND status = 'HELD'`, o.ID) != 1 {
		t.Fatal("released before the release date")
	}
	p.now = later(31 * 24 * time.Hour)
	e.releaseAll(p)
	e.releaseAll(p)
	if e.count(`SELECT count(*) FROM escrow.payouts WHERE order_id = $1 AND kind = 'holdback' AND amount = 13800
		AND status = 'SCHEDULED'`, o.ID) != 1 ||
		e.count(`SELECT count(*) FROM escrow.holdbacks WHERE order_id = $1 AND status = 'RELEASED' AND released_payout_id IS NOT NULL`, o.ID) != 1 {
		t.Fatal("holdback must become exactly one holdback payout")
	}
	if e.ledger(o.ID, entity.AccountHoldbackLiability) != 0 || e.ledger(o.ID, entity.AccountSellerPayable) != -138000 {
		t.Fatal("release ledger")
	}
}

// Admin queues: admin only, known statuses, audited decryption only where there is PII.
func TestAdminQueues_GuardsAndWalletRefundDestination(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	user := Viewer{AccountID: uuid.New()}
	if _, err := p.Payouts(ctx, user, ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("payouts non-admin: %v", err)
	}
	if _, err := p.Refunds(ctx, user, ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("refunds non-admin: %v", err)
	}
	if _, err := p.Payouts(ctx, admin, "LOST"); !errors.Is(err, ErrValidation) {
		t.Fatalf("payouts bad status: %v", err)
	}
	if _, err := p.Refunds(ctx, admin, "LOST"); !errors.Is(err, ErrValidation) {
		t.Fatalf("refunds bad status: %v", err)
	}
	if _, err := p.PayoutInstructions(ctx, user, uuid.New()); !errors.Is(err, ErrForbidden) {
		t.Fatalf("payout instructions non-admin: %v", err)
	}
	if _, err := p.PayoutInstructions(ctx, admin, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("payout instructions unknown: %v", err)
	}
	if _, err := p.RefundInstructions(ctx, user, uuid.New()); !errors.Is(err, ErrForbidden) {
		t.Fatalf("refund instructions non-admin: %v", err)
	}
	if _, err := p.RefundInstructions(ctx, admin, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("refund instructions unknown: %v", err)
	}
	if _, err := p.MarkRefundExecuted(ctx, admin, uuid.New(), "x"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("mark unknown refund: %v", err)
	}
	if _, err := p.MarkPayoutPaid(ctx, admin, uuid.New(), "x"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("mark unknown payout: %v", err)
	}
	o, _ := e.completed()
	if _, err := p.PayoutInstructions(ctx, admin, e.payoutID(o.ID, entity.PayoutMain)); !errors.Is(err, ErrPayoutAccountMissing) {
		t.Fatalf("instructions without an account: %v", err)
	}

	// wallet payment from the wrong sender → refund to that sender, no PII to decrypt
	b := Viewer{AccountID: uuid.New(), Wallet: buyerW}
	wo := e.create(b, e.listed().AssetID, MethodFujiNative)
	stranger := "0x9999999999999999999999999999999999999999"
	if err := e.chainConfirmed(wo, tx64(uuid.NewString()[:8]), stranger, wo.Amount.String()); err != nil {
		t.Fatal(err)
	}
	rid := e.id(`SELECT id FROM escrow.refunds WHERE order_id = $1`, wo.ID)
	rs, err := p.Refunds(ctx, admin, "")
	listed := false
	for _, r := range rs {
		listed = listed || r.ID == rid
	}
	if err != nil || !listed {
		t.Fatalf("requested refund must be queued: %v", err)
	}
	in, err := p.RefundInstructions(ctx, admin, rid)
	if err != nil || in.PayerWallet != stranger || in.PayerAccount != "" ||
		e.count(`SELECT count(*) FROM escrow.pii_access_log WHERE subject_id = $1`, rid) != 0 {
		t.Fatalf("wallet refund goes back to the sending address, unaudited (no PII): %+v %v", in, err)
	}
	if _, err := p.MarkRefundExecuted(ctx, admin, rid, tx64("e")); err != nil {
		t.Fatal(err)
	}
	if _, err := p.RefundInstructions(ctx, admin, rid); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("instructions of an executed refund: %v", err)
	}
	if done, _ := p.Refunds(ctx, admin, "REFUNDED"); len(done) == 0 {
		t.Fatal("executed refunds listed under REFUNDED")
	}
}

// Racing workers release a holdback exactly once.
func TestReleaseHoldback_ConcurrentWorkers_OnePayout(t *testing.T) {
	e := newEnv(t)
	o, p := e.completed()
	p.now = later(31 * 24 * time.Hour)
	var wg sync.WaitGroup
	for i := 0; i < 4; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := p.ReleaseDueHoldbacks(context.Background()); err != nil {
				t.Errorf("worker: %v", err)
			}
		}()
	}
	wg.Wait()
	if n := e.count(`SELECT count(*) FROM escrow.payouts WHERE order_id = $1 AND kind = 'holdback'`, o.ID); n != 1 {
		t.Fatalf("%d holdback payouts", n)
	}
}

// spec tests 19 (clawback order) + 15 (never beyond what was paid).
func TestClawback_HoldbackFirstThenReserve_CappedAtPayment(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	open, _ := e.funded()
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	if _, err := p.Clawback(ctx, admin, open.ID, big.NewInt(1000)); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("clawback before completion: %v", err)
	}
	o, p := e.completed()
	if _, err := p.Clawback(ctx, Viewer{AccountID: o.BuyerID}, o.ID, big.NewInt(1000)); !errors.Is(err, ErrForbidden) {
		t.Fatalf("non-admin: %v", err)
	}
	for _, party := range []uuid.UUID{o.BuyerID, o.SellerID} {
		if _, err := p.Clawback(ctx, Viewer{AccountID: party, Admin: true}, o.ID, big.NewInt(1000)); !errors.Is(err, ErrPartyAdmin) {
			t.Fatalf("party admin clawback: %v", err)
		}
	}
	r1, err := p.Clawback(ctx, admin, o.ID, big.NewInt(10000))
	if err != nil || r1.FromHoldback.Int64() != 10000 || r1.FromReserve.Sign() != 0 {
		t.Fatalf("first clawback: %+v %v", r1, err)
	}
	r2, err := p.Clawback(ctx, admin, o.ID, big.NewInt(20000))
	if err != nil || r2.FromHoldback.Int64() != 3800 || r2.FromReserve.Int64() != 16200 {
		t.Fatalf("second clawback: %+v %v", r2, err)
	}
	if e.count(`SELECT count(*) FROM escrow.holdbacks WHERE order_id = $1 AND status = 'CLAWED_BACK'
		AND amount = 0 AND clawed_amount = 13800`, o.ID) != 1 {
		t.Fatal("holdback must be fully clawed back")
	}
	if e.ledger(o.ID, entity.AccountHoldbackLiability) != 0 || e.ledger(o.ID, entity.AccountReserveFund) != 16080 ||
		e.ledger(o.ID, entity.AccountBuyerRefundable) != -30000 {
		t.Fatal("clawback ledger: holdback first, then reserve")
	}
	if _, err := p.Clawback(ctx, admin, o.ID, big.NewInt(120001)); !errors.Is(err, ErrRefundExceedsPayment) {
		t.Fatalf("clawing back more than was paid: %v", err)
	}
	if _, err := p.Clawback(ctx, admin, o.ID, big.NewInt(120000)); err != nil {
		t.Fatalf("clawing back the rest: %v", err)
	}
	if e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND reason = 'clawback'`, o.ID) != 3 {
		t.Fatal("each clawback is one refund to the source payment")
	}
	p.now = later(31 * 24 * time.Hour)
	e.releaseAll(p)
	if e.count(`SELECT count(*) FROM escrow.payouts WHERE order_id = $1 AND kind = 'holdback'`, o.ID) != 0 {
		t.Fatal("a clawed-back holdback is never released")
	}
}

// spec tests 15 (refund to the source payment) + 20 (bank_clearing = in − out).
func TestMarkRefundExecuted_EndsDisputeAndSaysWhetherPurchaseIsUndone(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o, s := e.funded()
	_, _ = s.Dispute(ctx, Viewer{AccountID: o.BuyerID}, o.ID, "Archive is empty, nothing to use", "")
	if _, err := s.Resolve(ctx, admin, o.ID, OutcomeFavorBuyer); err != nil {
		t.Fatal(err)
	}
	p := NewPayoutUsecase(e.store, make([]byte, 32))
	rid := e.id(`SELECT id FROM escrow.refunds WHERE order_id = $1`, o.ID)
	in, err := p.RefundInstructions(ctx, admin, rid)
	if err != nil || in.PayerAccount != "0123" || in.PayerName != "NGUYEN A" || in.SourceTxn == "" {
		t.Fatalf("refund must go back to the payer of the source payment: %+v %v", in, err)
	}
	if _, err := p.MarkRefundExecuted(ctx, Viewer{AccountID: o.BuyerID}, rid, "FT9"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("non-admin: %v", err)
	}
	if _, err := p.MarkRefundExecuted(ctx, admin, rid, "FT26092899"); err != nil {
		t.Fatal(err)
	}
	if _, err := p.MarkRefundExecuted(ctx, admin, rid, "FT26092899"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("executing twice: %v", err)
	}
	got := e.order(o.ID)
	evs, _ := e.store.Events(ctx, o.ID)
	if got.Status != entity.StatusRefunded || VerifyChain(evs) != -1 {
		t.Fatalf("order = %s", got.Status)
	}
	if ev := e.outbox(o.ID, TopicEscrowRefunded); len(ev) != 1 || ev[0]["revokes_purchase"] != true || ev[0]["reason"] != "dispute_buyer" {
		t.Fatalf("escrow.refunded = %v", ev)
	}
	// spec 20: bank_clearing = money in − refunds executed − payouts paid
	if e.ledger(o.ID, entity.AccountBankClearing) != e.count(`SELECT (
			coalesce((SELECT sum(amount) FROM escrow.payments WHERE order_id = $1),0)
			- coalesce((SELECT sum(amount) FROM escrow.refunds WHERE order_id = $1 AND status = 'REFUNDED'),0)
			- coalesce((SELECT sum(amount) FROM escrow.payouts WHERE order_id = $1 AND status = 'PAID'),0))::int`, o.ID) ||
		e.ledger(o.ID, entity.AccountBankClearing) != 0 || e.ledger(o.ID, entity.AccountBuyerRefundable) != 0 {
		t.Fatal("bank_clearing must equal money in minus money out")
	}

	// a mismatch refund gives the wrong transfer back; the order is untouched
	o2 := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	e.webhook("M"+uuid.NewString()[:8], 100000, o2.OrderCode)
	r2 := e.id(`SELECT id FROM escrow.refunds WHERE order_id = $1`, o2.ID)
	if _, err := p.MarkRefundExecuted(ctx, admin, r2, "FT2"); err != nil {
		t.Fatal(err)
	}
	if e.order(o2.ID).Status != entity.StatusAwaitingPayment {
		t.Fatal("a mismatch refund must not change the order")
	}
	if ev := e.outbox(o2.ID, TopicEscrowRefunded); len(ev) != 1 || ev[0]["revokes_purchase"] != false {
		t.Fatalf("mismatch escrow.refunded = %v", ev)
	}

	// a clawback undoes the purchase only once everything is back
	o3, _ := e.completed()
	for i, amt := range []int64{50000, 100000} {
		if _, err := p.Clawback(ctx, admin, o3.ID, big.NewInt(amt)); err != nil {
			t.Fatal(err)
		}
		r := e.id(`SELECT id FROM escrow.refunds WHERE order_id = $1 AND status = 'REQUESTED'`, o3.ID)
		if _, err := p.MarkRefundExecuted(ctx, admin, r, "FT3"); err != nil {
			t.Fatal(err)
		}
		ev := e.outbox(o3.ID, TopicEscrowRefunded)
		if want := i == 1; len(ev) != i+1 || ev[i]["revokes_purchase"] != want {
			t.Fatalf("clawback %d: escrow.refunded = %v", i, ev)
		}
	}
	if e.order(o3.ID).Status != entity.StatusCompleted {
		t.Fatal("a clawback never reopens a completed order")
	}
}
