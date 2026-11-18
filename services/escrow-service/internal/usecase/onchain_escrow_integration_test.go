package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"math/big"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

const (
	escrowContract = "0x9999999999999999999999999999999999999999"
	sellerW        = "0x1234561111111111111111111111111111111111"
	quoteSig       = "0x" + "ab" + "cd"
)

var validSig = "0x" + strings.Repeat("ab", 65)

type sandboxEnv struct {
	*env
	quotes *QuoteUsecase
	settle *ChainSettleUsecase
	sb     *SandboxUsecase
}

func newSandboxEnv(t *testing.T) *sandboxEnv {
	t.Helper()
	e := newEnv(t)
	e.orders = NewOrderUsecase(e.store, e.sandbox, OrderSettings{FeeBps: 800, QRTTL: 15 * time.Minute, WalletTTL: 30 * time.Minute,
		ChainID: 43113, Treasury: treasury, Sandbox: SandboxSettings{Enabled: true, ChainID: 43113, Contract: escrowContract}})
	return &sandboxEnv{env: e, quotes: NewQuoteUsecase(e.store), settle: NewChainSettleUsecase(e.store), sb: NewSandboxUsecase(e.store)}
}

func (e *sandboxEnv) setSandbox(id uuid.UUID, on bool, at time.Time) {
	e.t.Helper()
	body, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "account_id": id, "sandbox": on, "at": at})
	if err := e.sb.Apply(context.Background(), body); err != nil {
		e.t.Fatal(err)
	}
}

func (e *sandboxEnv) sandboxBuyer() Viewer {
	return Viewer{AccountID: uuid.New(), Wallet: buyerW, Sandbox: true}
}

// sandboxOffer lists an asset of a sandbox seller who has an EVM payout account.
func (e *sandboxEnv) sandboxOffer() entity.Offer {
	e.t.Helper()
	o := e.listed()
	e.setSandbox(o.SellerID, true, time.Now().UTC())
	e.sellerAccount(o.SellerID, sellerW)
	return o
}

func (e *sandboxEnv) sellerAccount(seller uuid.UUID, wallet string) uuid.UUID {
	e.t.Helper()
	a := &entity.PayoutAccount{ID: uuid.New(), SellerID: seller, Kind: entity.AccountEVM, WalletAddress: wallet, CreatedAt: time.Now().UTC()}
	if err := e.store.InTx(context.Background(), func(tx *repository.Tx) error { return tx.ReplacePayoutAccount(context.Background(), a) }); err != nil {
		e.t.Fatal(err)
	}
	return a.ID
}

func (e *sandboxEnv) escrowOrder(b Viewer, offer entity.Offer) *entity.Order {
	e.t.Helper()
	return e.create(b, offer.AssetID, MethodEVMEscrow)
}

func (e *sandboxEnv) fundDeal(o *entity.Order) {
	e.t.Helper()
	if err := e.funding.ApplyEscrowFunded(context.Background(), e.fundedPayload(o)); err != nil {
		e.t.Fatal(err)
	}
}

func (e *sandboxEnv) fundedPayload(o *entity.Order) []byte {
	body, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "order_id": o.ID, "chain_id": 43113,
		"contract": escrowContract, "order_ref": refHex(o.ChainRef), "buyer": o.PayerWallet,
		"amount_wei": o.Amount.String(), "at": time.Now().UTC()})
	return body
}

func (e *sandboxEnv) completedDeal() (*entity.Order, Viewer) {
	e.t.Helper()
	b := e.sandboxBuyer()
	o := e.escrowOrder(b, e.sandboxOffer())
	e.fundDeal(o)
	if _, err := NewSettleUsecase(e.store, 100).Confirm(context.Background(), Viewer{AccountID: b.AccountID}, o.ID); err != nil {
		e.t.Fatal(err)
	}
	return e.order(o.ID), b
}

func (e *sandboxEnv) run() {
	e.t.Helper()
	if _, err := e.settle.Run(context.Background()); err != nil {
		e.t.Fatal(err)
	}
}

func (e *sandboxEnv) result(id uuid.UUID, kind, status, tx, reason string) error {
	body, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "command_id": id, "kind": kind,
		"status": status, "tx_hash": tx, "reason": reason, "at": time.Now().UTC()})
	return e.settle.ApplyResult(context.Background(), body)
}

func (e *sandboxEnv) commands(id uuid.UUID) []map[string]any {
	e.t.Helper()
	return e.outboxBy(TopicChainCommand, "command_id", id)
}

// --- sandbox projection

func TestSandbox_OlderEvent_Ignored(t *testing.T) {
	e := newSandboxEnv(t)
	id, now := uuid.New(), time.Now().UTC()
	e.setSandbox(id, true, now)
	e.setSandbox(id, false, now.Add(-time.Minute))
	if on, _ := e.store.IsSandbox(context.Background(), id); !on {
		t.Fatal("an older revoke overrode the grant")
	}
}

func TestSandbox_RevokeThenGrant_Latest(t *testing.T) {
	e := newSandboxEnv(t)
	id, now := uuid.New(), time.Now().UTC()
	e.setSandbox(id, false, now)
	e.setSandbox(id, true, now.Add(time.Second))
	if on, _ := e.store.IsSandbox(context.Background(), id); !on {
		t.Fatal("want sandbox on")
	}
}

func TestSandbox_BadPayload_Permanent(t *testing.T) {
	e := newSandboxEnv(t)
	if err := e.sb.Apply(context.Background(), []byte(`{}`)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("err = %v", err)
	}
}

// --- creating orders

func TestOrder_EVMEscrow_NonSandboxBuyer_403(t *testing.T) {
	e := newSandboxEnv(t)
	b := e.sandboxBuyer()
	b.Sandbox = false
	if _, _, err := e.orders.Create(context.Background(), b, e.sandboxOffer().AssetID, MethodEVMEscrow); !errors.Is(err, ErrSandboxRequired) {
		t.Fatalf("err = %v", err)
	}
}

func TestOrder_EVMEscrow_NonSandboxSeller_403(t *testing.T) {
	e := newSandboxEnv(t)
	if _, _, err := e.orders.Create(context.Background(), e.sandboxBuyer(), e.listed().AssetID, MethodEVMEscrow); !errors.Is(err, ErrSandboxRequired) {
		t.Fatalf("err = %v", err)
	}
}

func TestOrder_EVMEscrow_NoBuyerWallet_WalletRequired(t *testing.T) {
	e := newSandboxEnv(t)
	b := e.sandboxBuyer()
	b.Wallet = ""
	if _, _, err := e.orders.Create(context.Background(), b, e.sandboxOffer().AssetID, MethodEVMEscrow); !errors.Is(err, ErrWalletRequired) {
		t.Fatalf("err = %v", err)
	}
}

func TestOrder_EVMEscrow_NoSellerEVMAccount_409(t *testing.T) {
	e := newSandboxEnv(t)
	o := e.listed()
	e.setSandbox(o.SellerID, true, time.Now().UTC())
	if _, _, err := e.orders.Create(context.Background(), e.sandboxBuyer(), o.AssetID, MethodEVMEscrow); !errors.Is(err, ErrSellerWalletMissing) {
		t.Fatalf("err = %v", err)
	}
}

func TestOrder_SwitchOff_RailUnavailable(t *testing.T) {
	e := newSandboxEnv(t)
	e.orders.cfg.Sandbox.Enabled = false
	if _, _, err := e.orders.Create(context.Background(), e.sandboxBuyer(), e.sandboxOffer().AssetID, MethodEVMEscrow); !errors.Is(err, ErrRailUnavailable) {
		t.Fatalf("err = %v", err)
	}
}

func TestOrder_EVMEscrow_Created_PublishesQuoteRequested(t *testing.T) {
	e := newSandboxEnv(t)
	o := e.escrowOrder(e.sandboxBuyer(), e.sandboxOffer())
	if o.Rail != entity.RailOnchainWallet || o.Destination != escrowContract || o.Currency != entity.CurrencyAVAXWei {
		t.Fatalf("order = %+v", o)
	}
	msgs := e.outbox(o.ID, TopicQuoteRequested)
	if len(msgs) != 1 {
		t.Fatalf("quote requests = %d", len(msgs))
	}
	m := msgs[0]
	if m["amount_wei"] != "10000000000000000" || m["buyer"] != buyerW || m["seller"] != sellerW ||
		m["contract"] != escrowContract || m["order_ref"] != refHex(o.ChainRef) ||
		int64(m["deadline"].(float64)) != o.PaymentExpiresAt.Unix() {
		t.Fatalf("request = %+v", m)
	}
}

func TestOrder_OpenTreasuryOrder_BlocksEscrowOrder(t *testing.T) {
	e := newSandboxEnv(t)
	b, offer := e.sandboxBuyer(), e.listed()
	treasuryOrder := e.create(b, offer.AssetID, MethodFujiNative)
	e.setSandbox(offer.SellerID, true, time.Now().UTC()) // the seller joins the sandbox afterwards
	e.sellerAccount(offer.SellerID, sellerW)
	_, _, err := e.orders.Create(context.Background(), b, offer.AssetID, MethodEVMEscrow)
	var open *OrderOpenError
	if !errors.As(err, &open) || open.OrderID != treasuryOrder.ID {
		t.Fatalf("err = %v", err)
	}
}

func TestOrder_EVMEscrow_SecondCreateReturnsSameOrder(t *testing.T) {
	e := newSandboxEnv(t)
	b, offer := e.sandboxBuyer(), e.sandboxOffer()
	first := e.escrowOrder(b, offer)
	again, created, err := e.orders.Create(context.Background(), b, offer.AssetID, MethodEVMEscrow)
	if err != nil || created || again.ID != first.ID {
		t.Fatalf("again = %v created=%v err=%v", again, created, err)
	}
}

func TestOrder_QuoteSigned_ViewHasEscrowPayment(t *testing.T) {
	e := newSandboxEnv(t)
	b := e.sandboxBuyer()
	o := e.escrowOrder(b, e.sandboxOffer())
	v, err := e.orders.Get(context.Background(), b, o.ID)
	if err != nil || v.Wallet != nil || v.Escrow == nil || v.Escrow.Signature != "" {
		t.Fatalf("before signature: %+v %v", v, err)
	}
	body, _ := json.Marshal(map[string]any{"order_id": o.ID, "signature": validSig})
	if err := e.quotes.ApplySigned(context.Background(), body); err != nil {
		t.Fatal(err)
	}
	v, err = e.orders.Get(context.Background(), b, o.ID)
	if err != nil {
		t.Fatal(err)
	}
	p := v.Escrow
	if p.Signature != validSig || p.Contract != escrowContract || p.Buyer != buyerW || p.Seller != sellerW ||
		p.AmountWei != o.Amount.String() || p.OrderRef != refHex(o.ChainRef) || p.Deadline != o.PaymentExpiresAt.Unix() {
		t.Fatalf("payment = %+v", p)
	}
}

func TestOrder_QuoteSignedAfterExpiry_Ignored(t *testing.T) {
	e := newSandboxEnv(t)
	b := e.sandboxBuyer()
	o := e.escrowOrder(b, e.sandboxOffer())
	e.quotes.now = func() time.Time { return o.PaymentExpiresAt.Add(time.Second) }
	body, _ := json.Marshal(map[string]any{"order_id": o.ID, "signature": validSig})
	if err := e.quotes.ApplySigned(context.Background(), body); err != nil {
		t.Fatal(err)
	}
	if c, _ := e.store.ContractOrder(context.Background(), o.ID); c.QuoteSignature != "" {
		t.Fatal("late signature stored")
	}
}

func TestQuote_BadSignature_Permanent(t *testing.T) {
	e := newSandboxEnv(t)
	body, _ := json.Marshal(map[string]any{"order_id": uuid.New(), "signature": quoteSig})
	if err := e.quotes.ApplySigned(context.Background(), body); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("err = %v", err)
	}
}

func TestEscrowAvailable_FollowsViewerSellerAndSwitch(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	sandboxAsset, plainAsset := e.sandboxOffer().AssetID, e.listed().AssetID
	b := e.sandboxBuyer()
	for _, c := range []struct {
		v    Viewer
		id   *uuid.UUID
		want bool
	}{{b, nil, true}, {b, &sandboxAsset, true}, {b, &plainAsset, false}, {Viewer{AccountID: uuid.New()}, nil, false}} {
		if got, err := e.orders.EscrowAvailable(ctx, c.v, c.id); err != nil || got != c.want {
			t.Fatalf("%+v: got %v err %v", c, got, err)
		}
	}
	e.orders.cfg.Sandbox.Enabled = false
	if got, _ := e.orders.EscrowAvailable(ctx, b, nil); got {
		t.Fatal("switch off must hide the rail")
	}
}

// --- funding

func TestFund_EscrowFunded_ClaimWindowAndLedger(t *testing.T) {
	e := newSandboxEnv(t)
	o := e.escrowOrder(e.sandboxBuyer(), e.sandboxOffer())
	e.fundDeal(o)
	if got := e.order(o.ID); got.Status != entity.StatusClaimWindow {
		t.Fatalf("status = %s", got.Status)
	}
	if len(e.outbox(o.ID, TopicPaymentCompleted)) != 1 {
		t.Fatal("payment.completed missing")
	}
}

func TestFund_EscrowFundedTwice_Duplicate(t *testing.T) {
	e := newSandboxEnv(t)
	o := e.escrowOrder(e.sandboxBuyer(), e.sandboxOffer())
	e.fundDeal(o)
	e.fundDeal(o)
	if n := e.count(`SELECT count(*) FROM escrow.payments WHERE order_id = $1`, o.ID); n != 1 {
		t.Fatalf("payments = %d", n)
	}
	if len(e.outbox(o.ID, TopicPaymentCompleted)) != 1 {
		t.Fatal("paid twice")
	}
}

func TestFund_EscrowFunded_WrongContract_Permanent(t *testing.T) {
	e := newSandboxEnv(t)
	o := e.escrowOrder(e.sandboxBuyer(), e.sandboxOffer())
	var m map[string]any
	_ = json.Unmarshal(e.fundedPayload(o), &m)
	m["contract"] = treasury
	body, _ := json.Marshal(m)
	if err := e.funding.ApplyEscrowFunded(context.Background(), body); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("err = %v", err)
	}
	if e.order(o.ID).Status != entity.StatusAwaitingPayment {
		t.Fatal("funded from the wrong contract")
	}
}

func TestFund_EscrowFunded_TreasuryOrder_Permanent(t *testing.T) {
	e := newSandboxEnv(t)
	o := e.create(e.sandboxBuyer(), e.listed().AssetID, MethodFujiNative)
	if err := e.funding.ApplyEscrowFunded(context.Background(), e.fundedPayload(o)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("err = %v", err)
	}
}

func TestFund_EscrowFundedAfterExpiry_LatePath(t *testing.T) {
	e := newSandboxEnv(t)
	offer := e.sandboxOffer()
	o := e.escrowOrder(e.sandboxBuyer(), offer)
	if _, err := e.pool.Exec(context.Background(), `UPDATE escrow.orders SET payment_expires_at = now() - interval '1 minute' WHERE id = $1`, o.ID); err != nil {
		t.Fatal(err)
	}
	e.expireAll()
	// The asset left the market meanwhile: the money must go back on chain.
	offer.Listed, offer.OccurredAt = false, time.Now().UTC().Add(time.Second)
	if _, err := e.store.UpsertOffer(context.Background(), offer); err != nil {
		t.Fatal(err)
	}
	e.fundDeal(o)
	if n := e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND reason = 'late_payment'`, o.ID); n != 1 {
		t.Fatalf("late refunds = %d", n)
	}
	e.run()
	refundID := e.id(`SELECT id FROM escrow.refunds WHERE order_id = $1`, o.ID)
	if c := e.commands(refundID); len(c) != 1 || c[0]["kind"] != "refund" || c[0]["amount_wei"] != o.Amount.String() {
		t.Fatalf("commands = %+v", c)
	}
}

func TestSweep_AsksAboutSignedAndRequestsUnsigned(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	signed := e.escrowOrder(e.sandboxBuyer(), e.sandboxOffer())
	body, _ := json.Marshal(map[string]any{"order_id": signed.ID, "signature": validSig})
	if err := e.quotes.ApplySigned(ctx, body); err != nil {
		t.Fatal(err)
	}
	unsigned := e.escrowOrder(e.sandboxBuyer(), e.sandboxOffer())
	paid := e.escrowOrder(e.sandboxBuyer(), e.sandboxOffer())
	e.fundDeal(paid)
	plain := e.create(e.sandboxBuyer(), e.listed().AssetID, MethodVietQR)
	if _, err := e.quotes.Sweep(ctx); err != nil {
		t.Fatal(err)
	}
	if n := len(e.outbox(signed.ID, TopicEscrowLookup)); n != 1 {
		t.Fatalf("signed lookups = %d", n)
	}
	if n := len(e.outbox(unsigned.ID, TopicQuoteRequested)); n != 2 {
		t.Fatalf("unsigned requests = %d", n)
	}
	if n := len(e.outbox(paid.ID, TopicEscrowLookup)) + len(e.outbox(plain.ID, TopicEscrowLookup)); n != 0 {
		t.Fatalf("paid/plain lookups = %d", n)
	}
}

func TestSubmitChainTx_EscrowOrder_PublishesLookup(t *testing.T) {
	e := newSandboxEnv(t)
	b := e.sandboxBuyer()
	o := e.escrowOrder(b, e.sandboxOffer())
	if _, err := e.orders.SubmitChainTx(context.Background(), b, o.ID, tx64("c")); err != nil {
		t.Fatal(err)
	}
	if len(e.outbox(o.ID, TopicEscrowLookup)) != 1 || len(e.outbox(o.ID, TopicChainSubmitted)) != 0 {
		t.Fatal("a contract order must be looked up, not verified as a treasury transfer")
	}
	e.fundDeal(o)
	if cs, _ := e.store.LatestChainSubmission(context.Background(), o.ID); cs == nil || cs.Status != "CONFIRMED" {
		t.Fatalf("submission = %+v", cs)
	}
}

// --- settlement

func TestChainSettle_ScheduledPayout_DispatchesReleaseWithFee(t *testing.T) {
	e := newSandboxEnv(t)
	o, _ := e.completedDeal()
	e.run()
	payout := e.payoutID(o.ID, entity.PayoutMain)
	c := e.commands(payout)
	if len(c) != 1 || c[0]["kind"] != "release" || c[0]["order_ref"] != refHex(o.ChainRef) || c[0]["fee_wei"] != o.PlatformFee.String() {
		t.Fatalf("commands = %+v", c)
	}
	want := new(big.Int).Sub(o.SellerNet, o.HoldbackAmount).String()
	if c[0]["seller_amount_wei"] != want {
		t.Fatalf("seller amount = %v, want %s", c[0]["seller_amount_wei"], want)
	}
	e.run() // nothing new
	if len(e.commands(payout)) != 1 {
		t.Fatal("dispatched twice")
	}
}

func TestChainSettle_Succeeded_PayoutPaidWithTxRef(t *testing.T) {
	e := newSandboxEnv(t)
	o, _ := e.completedDeal()
	e.run()
	id := e.payoutID(o.ID, entity.PayoutMain)
	if err := e.result(id, "release", "SUCCEEDED", tx64("a"), ""); err != nil {
		t.Fatal(err)
	}
	p, err := e.store.GetPayout(context.Background(), id)
	if err != nil || p.Status != "PAID" || p.ExecutedRef != tx64("a") {
		t.Fatalf("payout = %+v %v", p, err)
	}
	if len(e.outboxBy(TopicPayoutPaid, "payout_id", id)) != 1 {
		t.Fatal("escrow.payout_paid missing")
	}
}

func TestChainSettle_DuplicateResult_AppliesOnce(t *testing.T) {
	e := newSandboxEnv(t)
	o, _ := e.completedDeal()
	e.run()
	id := e.payoutID(o.ID, entity.PayoutMain)
	for i := 0; i < 2; i++ {
		if err := e.result(id, "release", "SUCCEEDED", tx64("a"), ""); err != nil {
			t.Fatal(err)
		}
	}
	if n := len(e.outboxBy(TopicPayoutPaid, "payout_id", id)); n != 1 {
		t.Fatalf("paid events = %d", n)
	}
}

func TestChainSettle_HoldbackPayout_FeeZero(t *testing.T) {
	e := newSandboxEnv(t)
	o, _ := e.completedDeal()
	e.run()
	if _, err := e.pool.Exec(context.Background(), `UPDATE escrow.holdbacks SET release_at = now() - interval '1 minute' WHERE order_id = $1`, o.ID); err != nil {
		t.Fatal(err)
	}
	e.releaseAll(NewPayoutUsecase(e.store, make([]byte, 32)))
	e.run()
	c := e.commands(e.payoutID(o.ID, entity.PayoutHoldback))
	if len(c) != 1 || c[0]["fee_wei"] != "0" || c[0]["seller_amount_wei"] != o.HoldbackAmount.String() {
		t.Fatalf("commands = %+v", c)
	}
}

func TestChainSettle_SellerChangedAccount_ReleasesToQuotedSeller(t *testing.T) {
	e := newSandboxEnv(t)
	o, _ := e.completedDeal()
	quoted, err := e.store.ContractOrder(context.Background(), o.ID)
	if err != nil {
		t.Fatal(err)
	}
	e.sellerAccount(o.SellerID, "0x2222222222222222222222222222222222222222") // replaces the active account
	e.run()
	id := e.payoutID(o.ID, entity.PayoutMain)
	if c := e.commands(id); len(c) != 1 || c[0]["to"] != nil {
		t.Fatalf("a release must carry no address: %+v", c)
	}
	if err := e.result(id, "release", "SUCCEEDED", tx64("b"), ""); err != nil {
		t.Fatal(err)
	}
	p, _ := e.store.GetPayout(context.Background(), id)
	if p.AccountID == nil || *p.AccountID != quoted.SellerAccountID {
		t.Fatalf("paid to account %v, want the quoted %s", p.AccountID, quoted.SellerAccountID)
	}
}

func TestChainSettle_RequestedRefund_DispatchesAndCompletes(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	b := e.sandboxBuyer()
	o := e.escrowOrder(b, e.sandboxOffer())
	e.fundDeal(o)
	s := NewSettleUsecase(e.store, 100)
	if _, err := s.Dispute(ctx, Viewer{AccountID: b.AccountID}, o.ID, "broken file", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Resolve(ctx, admin, o.ID, OutcomeFavorBuyer); err != nil {
		t.Fatal(err)
	}
	e.run()
	id := e.id(`SELECT id FROM escrow.refunds WHERE order_id = $1`, o.ID)
	if c := e.commands(id); len(c) != 1 || c[0]["kind"] != "refund" || c[0]["amount_wei"] != o.Amount.String() {
		t.Fatalf("commands = %+v", c)
	}
	if err := e.result(id, "refund", "SUCCEEDED", tx64("d"), ""); err != nil {
		t.Fatal(err)
	}
	if got := e.order(o.ID); got.Status != entity.StatusRefunded {
		t.Fatalf("status = %s", got.Status)
	}
	if len(e.outbox(o.ID, TopicEscrowRefunded)) != 1 {
		t.Fatal("escrow.refunded missing")
	}
}

func TestChainSettle_Failed_RetriedThenStops(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	o, _ := e.completedDeal()
	e.run()
	id := e.payoutID(o.ID, entity.PayoutMain)
	clock := time.Now().UTC()
	e.settle.now = func() time.Time { return clock }
	for attempt := 1; attempt < settleMaxAttempts; attempt++ {
		if err := e.result(id, "release", "FAILED", "", "rpc_down"); err != nil {
			t.Fatal(err)
		}
		clock = clock.Add(10 * time.Minute)
		e.run()
		if n := len(e.commands(id)); n != attempt+1 {
			t.Fatalf("attempt %d: commands = %d", attempt, n)
		}
	}
	if err := e.result(id, "release", "FAILED", "", "reverted"); err != nil {
		t.Fatal(err)
	}
	var status, reason string
	if err := e.pool.QueryRow(ctx, `SELECT status, reason FROM escrow.chain_dispatches WHERE command_id = $1`, id).Scan(&status, &reason); err != nil {
		t.Fatal(err)
	}
	if status != entity.DispatchFailed || reason != "reverted" {
		t.Fatalf("dispatch = %s %s", status, reason)
	}
	// The relayer gave up, so an admin may now settle it by hand.
	if _, err := NewPayoutUsecase(e.store, make([]byte, 32)).MarkPayoutPaid(ctx, admin, id, "manual-1"); err != nil {
		t.Fatalf("admin after failure: %v", err)
	}
}

func TestChainSettle_NoResult_ResentThenFails(t *testing.T) {
	e := newSandboxEnv(t)
	o, _ := e.completedDeal()
	e.run()
	id := e.payoutID(o.ID, entity.PayoutMain)
	clock := time.Now().UTC()
	e.settle.now = func() time.Time { return clock }
	for i := 0; i < settleMaxAttempts; i++ {
		clock = clock.Add(settleResultWait + time.Second)
		e.run()
	}
	if n := len(e.commands(id)); n != settleMaxAttempts {
		t.Fatalf("commands = %d", n)
	}
	if n := e.count(`SELECT count(*) FROM escrow.chain_dispatches WHERE command_id = $1 AND status = 'FAILED' AND reason = 'no_result'`, id); n != 1 {
		t.Fatal("dispatch did not give up")
	}
}

func TestChainSettle_SuccessAfterGivingUp_StillApplies(t *testing.T) {
	e := newSandboxEnv(t)
	o, _ := e.completedDeal()
	e.run()
	id := e.payoutID(o.ID, entity.PayoutMain)
	if _, err := e.pool.Exec(context.Background(), `UPDATE escrow.chain_dispatches SET status = 'FAILED' WHERE command_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	if err := e.result(id, "release", "SUCCEEDED", tx64("e"), ""); err != nil {
		t.Fatal(err)
	}
	if p, _ := e.store.GetPayout(context.Background(), id); p.Status != "PAID" {
		t.Fatalf("status = %s", p.Status)
	}
}

func TestChainSettle_UnknownCommand_Permanent(t *testing.T) {
	e := newSandboxEnv(t)
	if err := e.result(uuid.New(), "release", "SUCCEEDED", tx64("a"), ""); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("err = %v", err)
	}
}

func TestPayout_AdminMarkPaid_EscrowOrder_Conflict(t *testing.T) {
	e := newSandboxEnv(t)
	o, _ := e.completedDeal()
	e.run()
	_, err := NewPayoutUsecase(e.store, make([]byte, 32)).MarkPayoutPaid(context.Background(), admin, e.payoutID(o.ID, entity.PayoutMain), "manual")
	if !errors.Is(err, ErrChainManaged) {
		t.Fatalf("err = %v", err)
	}
}

func TestChainSettle_FiatOrder_NotDispatched(t *testing.T) {
	e := newSandboxEnv(t)
	o, _ := e.completed()
	e.run()
	if c := e.commands(e.payoutID(o.ID, entity.PayoutMain)); len(c) != 0 {
		t.Fatalf("VND payout reached the relayer: %+v", c)
	}
}

// --- post-release claims on contract orders

func TestOrderView_EscrowCompleted_ClaimAvailable(t *testing.T) {
	e := newSandboxEnv(t)
	o, b := e.completedDeal()
	v, err := e.orders.Get(context.Background(), b, o.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !v.ClaimsAfterRelease || v.PostRelease == nil || !v.PostRelease.Available || v.PostRelease.Blocked != "" ||
		v.PostRelease.MaxAmount.Cmp(o.HoldbackAmount) != 0 {
		t.Fatalf("view = %+v", v.PostRelease)
	}
}

func TestOpenClaim_EscrowOrder_UpheldRefundsThroughContract(t *testing.T) {
	e := newSandboxEnv(t)
	ctx := context.Background()
	o, b := e.completedDeal()
	e.run() // the main release
	s := NewSettleUsecase(e.store, 100)
	in := ClaimInput{Category: "not_working", Reason: claimReason, RequestedAmount: o.HoldbackAmount}
	if _, err := s.OpenClaim(ctx, Viewer{AccountID: b.AccountID}, o.ID, in); err != nil {
		t.Fatal(err)
	}
	if err := s.ApplyDisputeResolved(ctx, postReleaseMsg(o, OutcomeFavorBuyer, o.HoldbackAmount.String())); err != nil {
		t.Fatal(err)
	}
	e.run()
	id := e.id(`SELECT id FROM escrow.refunds WHERE order_id = $1`, o.ID)
	if c := e.commands(id); len(c) != 1 || c[0]["kind"] != "refund" || c[0]["amount_wei"] != o.HoldbackAmount.String() {
		t.Fatalf("commands = %+v", c)
	}
	if err := e.result(id, "refund", "SUCCEEDED", tx64("e"), ""); err != nil {
		t.Fatal(err)
	}
	if e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND status = 'REFUNDED'`, o.ID) != 1 {
		t.Fatal("the refund was not recorded")
	}
	if got := e.order(o.ID); got.Status != entity.StatusCompleted || e.claimStatus(o.ID) != entity.ClaimUpheld {
		t.Fatalf("order %s, claim %s", got.Status, e.claimStatus(o.ID))
	}
}
