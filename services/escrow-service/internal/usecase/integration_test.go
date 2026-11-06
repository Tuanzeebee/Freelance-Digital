package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"math/big"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// Integration tests run the usecases against a real, migrated Postgres:
//
//	TEST_DATABASE_URL=postgres://... go test ./internal/usecase/
//
// Skipped without it. Every test uses fresh random ids, so they share a DB.
const (
	treasury = "0x7777777777777777777777777777777777777777"
	buyerW   = "0xabcdef1111111111111111111111111111111111"
)

type env struct {
	t       *testing.T
	pool    *pgxpool.Pool
	store   *repository.Store
	orders  *OrderUsecase
	funding *FundingUsecase
	sandbox *provider.Sandbox
}

func newEnv(t *testing.T) *env {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	store := repository.NewStore(pool)
	sb := provider.NewSandbox("s", "970422", "0123456789", "FDASMART SANDBOX")
	return &env{t: t, pool: pool, store: store, sandbox: sb,
		orders: NewOrderUsecase(store, sb, OrderSettings{FeeBps: 800, QRTTL: 15 * time.Minute,
			WalletTTL: 30 * time.Minute, ChainID: 43113, Treasury: treasury}),
		funding: NewFundingUsecase(store, make([]byte, 32), 43113, treasury)}
}

// listed creates a listed offer (VND 150.000 / 0.01 AVAX) and returns it.
func (e *env) listed() entity.Offer {
	e.t.Helper()
	wei, _ := new(big.Int).SetString("10000000000000000", 10)
	o := entity.Offer{AssetID: uuid.New(), SellerID: uuid.New(), AssetVersion: 1, Title: "T",
		PriceVND: big.NewInt(150000), PriceAVAXWei: wei, VerificationLevel: "none", Listed: true,
		OccurredAt: time.Now().UTC()}
	if _, err := e.store.UpsertOffer(context.Background(), o); err != nil {
		e.t.Fatal(err)
	}
	return o
}

func (e *env) buyer() Viewer { return Viewer{AccountID: uuid.New()} }

func (e *env) create(b Viewer, assetID uuid.UUID, method string) *entity.Order {
	e.t.Helper()
	o, created, err := e.orders.Create(context.Background(), b, assetID, method)
	if err != nil || !created {
		e.t.Fatalf("create: %v created=%v", err, created)
	}
	return o
}

func (e *env) webhook(txn string, amount int64, content string) FundResult {
	e.t.Helper()
	body, _ := json.Marshal(provider.Webhook{TxnID: txn, Amount: amount, Content: content,
		AccountNo: "0123", AccountName: "NGUYEN A", ReceivedAt: time.Now().UTC()})
	in, err := e.sandbox.Parse(body, e.sandbox.Sign(body))
	if err != nil {
		e.t.Fatal(err)
	}
	res, err := e.funding.Fund(context.Background(), in)
	if err != nil {
		e.t.Fatal(err)
	}
	return res
}

func (e *env) chainConfirmed(o *entity.Order, tx, from, amount string) error {
	payload, _ := json.Marshal(map[string]any{"event_id": uuid.NewString(), "order_id": o.ID, "chain_id": 43113,
		"tx_hash": tx, "from": from, "to": treasury, "amount_wei": amount, "data": refHex(o.ChainRef),
		"at": time.Now().UTC()})
	return e.funding.ApplyChainConfirmed(context.Background(), payload)
}

func (e *env) order(id uuid.UUID) *entity.Order {
	e.t.Helper()
	o, err := e.store.GetOrder(context.Background(), id)
	if err != nil {
		e.t.Fatal(err)
	}
	return o
}

func (e *env) count(sql string, args ...any) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func (e *env) outbox(orderID uuid.UUID, key string) []map[string]any {
	e.t.Helper()
	return e.outboxBy(key, "order_id", orderID)
}

// outboxBy returns enqueued payloads of a routing key whose field equals id.
func (e *env) outboxBy(key, field string, id uuid.UUID) []map[string]any {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT payload FROM escrow.outbox
		WHERE routing_key = $1 AND payload->>$2 = $3 ORDER BY seq`, key, field, id.String())
	if err != nil {
		e.t.Fatal(err)
	}
	defer rows.Close()
	var out []map[string]any
	for rows.Next() {
		var m map[string]any
		if err := rows.Scan(&m); err != nil {
			e.t.Fatal(err)
		}
		out = append(out, m)
	}
	return out
}

// expireAll runs the expiry job until nothing is due (it works in batches
// of 100 and the DB is shared across tests).
func (e *env) expireAll() {
	e.t.Helper()
	for {
		n, err := e.orders.ExpireDue(context.Background())
		if err != nil {
			e.t.Fatal(err)
		}
		if n == 0 {
			return
		}
	}
}

func tx64(seed string) string { return "0x" + strings.Repeat(seed, 64)[:64] }

// --- create

func TestCreateOrder_QRWithoutWallet_SnapshotsServerPrice(t *testing.T) {
	e := newEnv(t)
	offer := e.listed()
	o := e.create(e.buyer(), offer.AssetID, MethodVietQR)
	if o.Rail != entity.RailFiatQR || o.Amount.Int64() != 150000 || o.PlatformFee.Int64() != 12000 ||
		o.HoldbackAmount.Int64() != 13800 || o.SellerID != offer.SellerID || o.ClaimWindowDays != 7 || !ValidOrderCode(o.OrderCode) {
		t.Fatalf("order = %+v", o)
	}
	if len(e.outbox(o.ID, TopicEscrowCreated)) != 1 {
		t.Fatal("escrow.created not enqueued")
	}
	// A later price change never touches the snapshot.
	offer.PriceVND, offer.OccurredAt = big.NewInt(1), time.Now().UTC().Add(time.Second)
	_, _ = e.store.UpsertOffer(context.Background(), offer)
	if e.order(o.ID).Amount.Int64() != 150000 {
		t.Fatal("snapshot changed with the offer")
	}
	e.orders.now = func() time.Time { return time.Date(2031, 1, 2, 3, 4, 5, 0, time.UTC) } // demo clock ahead
	v, err := e.orders.Get(context.Background(), Viewer{AccountID: o.BuyerID}, o.ID)
	if err != nil || v.QR == nil || v.QR.AmountVND != 150000 || v.QR.Content != o.OrderCode || v.Wallet != nil {
		t.Fatalf("buyer view = %+v, %v", v, err)
	}
	if !v.Now.Equal(time.Date(2031, 1, 2, 3, 4, 5, 0, time.UTC)) {
		t.Fatalf("view now %v: the web counts deadlines down from the business clock", v.Now)
	}
}

func TestCreateOrder_WalletRail_SnapshotsWeiWalletAndReference(t *testing.T) {
	e := newEnv(t)
	offer := e.listed()
	b := e.buyer()
	b.Wallet = buyerW[:2] + strings.ToUpper(buyerW[2:]) // checksum-style mixed case
	o := e.create(b, offer.AssetID, MethodFujiNative)
	if o.Currency != entity.CurrencyAVAXWei || o.Amount.String() != "10000000000000000" || o.PayerWallet != buyerW ||
		o.Destination != treasury || o.ChainID != 43113 || len(o.ChainRef) != 32 {
		t.Fatalf("order = %+v", o)
	}
	v, err := e.orders.Get(context.Background(), b, o.ID)
	if err != nil || v.Wallet == nil || v.Wallet.To != treasury || v.Wallet.AmountWei != "10000000000000000" ||
		v.Wallet.Data != refHex(o.ChainRef) || v.QR != nil {
		t.Fatalf("wallet view = %+v, %v", v, err)
	}
}

func TestCreateOrder_InvalidRequests_Rejected(t *testing.T) {
	e := newEnv(t)
	offer := e.listed()
	ctx := context.Background()
	unlisted := e.listed()
	unlisted.Listed, unlisted.OccurredAt = false, time.Now().UTC().Add(time.Second)
	_, _ = e.store.UpsertOffer(ctx, unlisted)
	noWallet := e.listed()
	noWallet.PriceAVAXWei, noWallet.OccurredAt = nil, time.Now().UTC().Add(time.Second)
	_, _ = e.store.UpsertOffer(ctx, noWallet)
	walletBuyer := Viewer{AccountID: uuid.New(), Wallet: buyerW}

	cases := []struct {
		name   string
		viewer Viewer
		asset  uuid.UUID
		method string
		want   error
	}{
		{"self purchase", Viewer{AccountID: offer.SellerID}, offer.AssetID, MethodVietQR, ErrSelfPurchase},
		{"unknown asset", e.buyer(), uuid.New(), MethodVietQR, ErrOfferUnavailable},
		{"delisted", e.buyer(), unlisted.AssetID, MethodVietQR, ErrOfferUnavailable},
		{"wallet rail without wallet", e.buyer(), offer.AssetID, MethodFujiNative, ErrWalletRequired},
		{"no AVAX price", walletBuyer, noWallet.AssetID, MethodFujiNative, ErrRailUnavailable},
		{"bad method", e.buyer(), offer.AssetID, "paypal", ErrValidation},
	}
	for _, tc := range cases {
		if _, _, err := e.orders.Create(ctx, tc.viewer, tc.asset, tc.method); !errors.Is(err, tc.want) {
			t.Errorf("%s: err = %v, want %v", tc.name, err, tc.want)
		}
	}
	noTreasury := NewOrderUsecase(e.store, e.sandbox, OrderSettings{FeeBps: 800, QRTTL: time.Minute})
	if _, _, err := noTreasury.Create(ctx, walletBuyer, offer.AssetID, MethodFujiNative); !errors.Is(err, ErrRailUnavailable) {
		t.Errorf("wallet rail disabled: err = %v", err)
	}
}

// spec test 3: a second create returns the open order; another rail is refused.
func TestCreateOrder_Again_ReturnsOpenOrderOrRefusesRailSwitch(t *testing.T) {
	e := newEnv(t)
	offer := e.listed()
	b := e.buyer()
	b.Wallet = buyerW
	first := e.create(b, offer.AssetID, MethodVietQR)
	again, created, err := e.orders.Create(context.Background(), b, offer.AssetID, MethodVietQR)
	if err != nil || created || again.ID != first.ID {
		t.Fatalf("again = %v %v %v", again, created, err)
	}
	var open *OrderOpenError
	if _, _, err := e.orders.Create(context.Background(), b, offer.AssetID, MethodFujiNative); !errors.As(err, &open) || open.OrderID != first.ID {
		t.Fatalf("rail switch: err = %v", err)
	}
}

func TestCreateOrder_Concurrent_OneOrder(t *testing.T) {
	e := newEnv(t)
	offer := e.listed()
	b := e.buyer()
	ids := make(chan uuid.UUID, 8)
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			o, _, err := e.orders.Create(context.Background(), b, offer.AssetID, MethodVietQR)
			if err != nil {
				t.Errorf("create: %v", err)
				return
			}
			ids <- o.ID
		}()
	}
	wg.Wait()
	close(ids)
	seen := map[uuid.UUID]bool{}
	for id := range ids {
		seen[id] = true
	}
	if len(seen) != 1 || e.count(`SELECT count(*) FROM escrow.orders WHERE buyer_id = $1`, b.AccountID) != 1 {
		t.Fatalf("concurrent creates made %d orders", len(seen))
	}
}

// --- QR funding

// spec test 7 + Ke_hoach TestWebhook_ValidPayment_CompletesExactlyOnce.
func TestFund_ValidQRWebhookTwice_FundsExactlyOnce(t *testing.T) {
	e := newEnv(t)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	txn := "TXN" + uuid.NewString()[:8]
	res := e.webhook(txn, 150000, "MBVCB.123 "+strings.ToLower(o.OrderCode)+" CT tu NGUYEN A")
	if res.Match != entity.MatchMatched || res.Duplicate {
		t.Fatalf("first = %+v", res)
	}
	if again := e.webhook(txn, 150000, o.OrderCode); !again.Duplicate {
		t.Fatalf("redelivery = %+v", again)
	}
	got := e.order(o.ID)
	if got.Status != entity.StatusClaimWindow || got.FundedAt == nil ||
		got.ClaimWindowEndsAt.Sub(*got.FundedAt) != 7*24*time.Hour {
		t.Fatalf("order = %+v", got)
	}
	if n := e.count(`SELECT count(*) FROM escrow.payments WHERE provider_txn_id = $1`, txn); n != 1 {
		t.Fatalf("%d payment rows", n)
	}
	pc := e.outbox(o.ID, TopicPaymentCompleted)
	if len(pc) != 1 {
		t.Fatalf("%d payment.completed events", len(pc))
	}
	// asset-service GrantFromPayment contract
	if pc[0]["payment_rail"] != "FIAT_QR" || pc[0]["amount_vnd"] != float64(150000) || pc[0]["amount_wei"] != nil ||
		pc[0]["buyer_id"] != o.BuyerID.String() || pc[0]["asset_id"] != o.AssetID.String() {
		t.Fatalf("payment.completed = %v", pc[0])
	}
	if _, err := time.Parse(time.RFC3339, pc[0]["paid_at"].(string)); err != nil {
		t.Fatalf("paid_at: %v", err)
	}
	var sealed []byte
	_ = e.pool.QueryRow(context.Background(), `SELECT payer_account_enc FROM escrow.payments WHERE provider_txn_id = $1`, txn).Scan(&sealed)
	if len(sealed) == 0 || strings.Contains(string(sealed), "0123") {
		t.Fatal("payer account must be stored sealed")
	}
	evs, _ := e.store.Events(context.Background(), o.ID)
	if len(evs) != 2 || evs[1].Actor != entity.ActorProviderWebhook || VerifyChain(evs) != -1 {
		t.Fatalf("events = %+v", evs)
	}
}

// SePay (ADR-037) does not always send the payer account: funding must not need it.
func TestFund_QRWebhookWithoutPayerAccount_Funds(t *testing.T) {
	e := newEnv(t)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	txn := "TXN" + uuid.NewString()[:8]
	body, _ := json.Marshal(provider.Webhook{TxnID: txn, Amount: 150000, Content: "CT tu NGUYEN A " + o.OrderCode,
		ReceivedAt: time.Now().UTC()}) // no AccountNo, no AccountName
	in, err := e.sandbox.Parse(body, e.sandbox.Sign(body))
	if err != nil {
		t.Fatal(err)
	}
	res, err := e.funding.Fund(context.Background(), in)
	if err != nil || res.Match != entity.MatchMatched || res.Duplicate {
		t.Fatalf("res = %+v err = %v", res, err)
	}
	if got := e.order(o.ID); got.Status != entity.StatusClaimWindow || got.FundedAt == nil {
		t.Fatalf("order = %+v", got)
	}
	if n := e.count(`SELECT count(*) FROM escrow.payments WHERE provider_txn_id = $1 AND payer_account_enc IS NULL`, txn); n != 1 {
		t.Fatalf("%d payment rows without payer account", n)
	}
}

// Ke_hoach TestWebhook_DuplicateConcurrent_NoDoubleCompletion.
func TestFund_SameWebhookConcurrently_OneCompletion(t *testing.T) {
	e := newEnv(t)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	body, _ := json.Marshal(provider.Webhook{TxnID: "C" + uuid.NewString()[:8], Amount: 150000, Content: o.OrderCode, ReceivedAt: time.Now().UTC()})
	in, _ := e.sandbox.Parse(body, e.sandbox.Sign(body))
	var wg sync.WaitGroup
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, err := e.funding.Fund(context.Background(), in); err != nil {
				t.Errorf("fund: %v", err)
			}
		}()
	}
	wg.Wait()
	if n := len(e.outbox(o.ID, TopicPaymentCompleted)); n != 1 {
		t.Fatalf("%d payment.completed events, want 1", n)
	}
}

// spec test 8.
func TestFund_WrongAmount_NotFundedFullRefundQueued(t *testing.T) {
	e := newEnv(t)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	if res := e.webhook("M"+uuid.NewString()[:8], 149000, o.OrderCode); res.Match != entity.MatchAmountMismatch {
		t.Fatalf("res = %+v", res)
	}
	if e.order(o.ID).Status != entity.StatusAwaitingPayment {
		t.Fatal("order must stay unpaid")
	}
	if n := e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND amount = 149000 AND reason = 'amount_mismatch' AND status = 'REQUESTED'`, o.ID); n != 1 {
		t.Fatalf("%d refunds", n)
	}
	if len(e.outbox(o.ID, TopicPaymentCompleted)) != 0 {
		t.Fatal("payment.completed must not be published")
	}
	// the buyer can still pay the right amount
	if res := e.webhook("M"+uuid.NewString()[:8], 150000, o.OrderCode); res.Match != entity.MatchMatched {
		t.Fatalf("correct payment after mismatch = %+v", res)
	}
}

// spec test 9.
func TestFund_NoOrderCode_UnmatchedQueue(t *testing.T) {
	e := newEnv(t)
	txn := "U" + uuid.NewString()[:8]
	if res := e.webhook(txn, 5000, "chuyen tien khong ghi ma"); res.Match != entity.MatchUnmatched || res.OrderID != nil {
		t.Fatalf("res = %+v", res)
	}
	ps, err := e.funding.Unmatched(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, p := range ps {
		found = found || p.TxnID == txn
	}
	if !found {
		t.Fatal("unmatched payment not in the admin queue")
	}
}

// spec test 10.
func TestFund_LatePayment_AcceptedOnlyWhileOfferUnchanged(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	offer := e.listed()
	o := e.create(e.buyer(), offer.AssetID, MethodVietQR)
	e.orders.now = func() time.Time { return time.Now().Add(time.Hour) }
	e.expireAll()
	if e.order(o.ID).Status != entity.StatusExpired {
		t.Fatal("order not expired")
	}
	if res := e.webhook("L"+uuid.NewString()[:8], 150000, o.OrderCode); res.Match != entity.MatchLateAccepted {
		t.Fatalf("late res = %+v", res)
	}
	if e.order(o.ID).Status != entity.StatusClaimWindow {
		t.Fatal("late payment should fund the order")
	}

	delisted := e.listed()
	e.orders.now = time.Now // create at real time, then jump past its expiry
	o2 := e.create(e.buyer(), delisted.AssetID, MethodVietQR)
	e.orders.now = func() time.Time { return time.Now().Add(time.Hour) }
	e.expireAll()
	delisted.Listed, delisted.OccurredAt = false, time.Now().UTC().Add(time.Second)
	_, _ = e.store.UpsertOffer(ctx, delisted)
	if res := e.webhook("L"+uuid.NewString()[:8], 150000, o2.OrderCode); res.Match != entity.MatchLateAfterExpiry {
		t.Fatalf("late after delist = %+v", res)
	}
	if e.order(o2.ID).Status != entity.StatusExpired ||
		e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND reason = 'late_payment'`, o2.ID) != 1 {
		t.Fatal("late payment after delist must be refunded")
	}
}

// spec test 11.
func TestFund_SecondPaymentForPaidOrder_Refunded(t *testing.T) {
	e := newEnv(t)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	e.webhook("A"+uuid.NewString()[:8], 150000, o.OrderCode)
	if res := e.webhook("B"+uuid.NewString()[:8], 150000, o.OrderCode); res.Match != entity.MatchDuplicate {
		t.Fatalf("res = %+v", res)
	}
	if e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND reason = 'duplicate_payment'`, o.ID) != 1 ||
		len(e.outbox(o.ID, TopicPaymentCompleted)) != 1 {
		t.Fatal("second payment must be refunded, not granted again")
	}
}

func TestCreateOrder_AfterPurchase_AlreadyPurchased(t *testing.T) {
	e := newEnv(t)
	offer := e.listed()
	b := e.buyer()
	o := e.create(b, offer.AssetID, MethodVietQR)
	e.webhook("P"+uuid.NewString()[:8], 150000, o.OrderCode)
	if _, _, err := e.orders.Create(context.Background(), b, offer.AssetID, MethodVietQR); !errors.Is(err, ErrAlreadyPurchased) {
		t.Fatalf("err = %v", err)
	}
}

func TestCancel_OnlyBuyerWhileUnpaid(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	if _, err := e.orders.Cancel(ctx, e.buyer(), o.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger cancel: %v", err)
	}
	if got, err := e.orders.Cancel(ctx, Viewer{AccountID: o.BuyerID}, o.ID); err != nil || got.Status != entity.StatusCancelled {
		t.Fatalf("cancel: %v %v", got, err)
	}
	if _, err := e.orders.Cancel(ctx, Viewer{AccountID: o.BuyerID}, o.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("second cancel: %v", err)
	}
	if res := e.webhook("X"+uuid.NewString()[:8], 150000, o.OrderCode); res.Match != entity.MatchLateAfterExpiry {
		t.Fatalf("payment after cancel = %+v", res)
	}
}

func TestGet_Stranger_NotFound(t *testing.T) {
	e := newEnv(t)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	ctx := context.Background()
	if _, err := e.orders.Get(ctx, e.buyer(), o.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger: %v", err)
	}
	v, err := e.orders.Get(ctx, Viewer{AccountID: o.SellerID}, o.ID)
	if err != nil || v.QR != nil {
		t.Fatalf("seller sees payment instructions: %+v %v", v, err)
	}
	if _, err := e.orders.Get(ctx, Viewer{AccountID: uuid.New(), Admin: true}, o.ID); err != nil {
		t.Fatalf("admin: %v", err)
	}
}

// --- wallet rail

// Ke_hoach TestChainSubmission_TxHashNeverMarksPaid.
func TestChainSubmission_TxHash_NeverMarksPaidAndBindsOneOrder(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	b := Viewer{AccountID: uuid.New(), Wallet: buyerW}
	o := e.create(b, e.listed().AssetID, MethodFujiNative)
	tx := tx64(uuid.NewString()[:8])
	cs, err := e.orders.SubmitChainTx(ctx, b, o.ID, tx[:2]+strings.ToUpper(tx[2:]))
	if err != nil || cs.TxHash != tx {
		t.Fatalf("submit: %+v %v", cs, err)
	}
	if e.order(o.ID).Status != entity.StatusAwaitingPayment {
		t.Fatal("a tx hash alone must never fund the order")
	}
	if _, err := e.orders.SubmitChainTx(ctx, b, o.ID, tx); err != nil { // idempotent
		t.Fatalf("resubmit: %v", err)
	}
	if n := len(e.outbox(o.ID, TopicChainSubmitted)); n != 1 {
		t.Fatalf("%d chain_submitted events", n)
	}
	sub := e.outbox(o.ID, TopicChainSubmitted)[0]
	if sub["expected_to"] != treasury || sub["expected_data"] != refHex(o.ChainRef) || sub["expected_amount_wei"] != o.Amount.String() {
		t.Fatalf("chain_submitted = %v", sub)
	}
	other := e.create(b, e.listed().AssetID, MethodFujiNative)
	if _, err := e.orders.SubmitChainTx(ctx, b, other.ID, tx); !errors.Is(err, ErrTxAlreadyUsed) {
		t.Fatalf("reuse: %v", err)
	}
	if _, err := e.orders.SubmitChainTx(ctx, b, o.ID, "0x12"); !errors.Is(err, ErrValidation) {
		t.Fatalf("bad hash: %v", err)
	}
	qr := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	if _, err := e.orders.SubmitChainTx(ctx, Viewer{AccountID: qr.BuyerID}, qr.ID, tx64("9")); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("QR order: %v", err)
	}
}

func TestChainConfirmed_ValidTwice_FundsOnce(t *testing.T) {
	e := newEnv(t)
	b := Viewer{AccountID: uuid.New(), Wallet: buyerW}
	o := e.create(b, e.listed().AssetID, MethodFujiNative)
	tx := tx64(uuid.NewString()[:8])
	if _, err := e.orders.SubmitChainTx(context.Background(), b, o.ID, tx); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := e.chainConfirmed(o, tx, buyerW[:2]+strings.ToUpper(buyerW[2:]), o.Amount.String()); err != nil {
			t.Fatal(err)
		}
	}
	if e.order(o.ID).Status != entity.StatusClaimWindow {
		t.Fatal("verified payment must fund the order")
	}
	pc := e.outbox(o.ID, TopicPaymentCompleted)
	if len(pc) != 1 || pc[0]["payment_rail"] != "ONCHAIN_WALLET" || pc[0]["amount_wei"] != o.Amount.String() ||
		pc[0]["amount_vnd"] != nil || pc[0]["tx_hash"] != tx {
		t.Fatalf("payment.completed = %v", pc)
	}
	cs, _ := e.store.LatestChainSubmission(context.Background(), o.ID)
	if cs.Status != "CONFIRMED" {
		t.Fatalf("submission = %+v", cs)
	}
}

// Ke_hoach TestChainConfirmation_WrongChainFromToValueOrReference_Rejected.
func TestChainConfirmed_WrongSenderOrValue_RefundedToSource(t *testing.T) {
	e := newEnv(t)
	b := Viewer{AccountID: uuid.New(), Wallet: buyerW}
	o := e.create(b, e.listed().AssetID, MethodFujiNative)
	stranger := "0x2222222222222222222222222222222222222222"
	if err := e.chainConfirmed(o, tx64(uuid.NewString()[:8]), stranger, o.Amount.String()); err != nil {
		t.Fatal(err)
	}
	if err := e.chainConfirmed(o, tx64(uuid.NewString()[:8]), buyerW, "1"); err != nil {
		t.Fatal(err)
	}
	if e.order(o.ID).Status != entity.StatusAwaitingPayment {
		t.Fatal("mismatched chain payments must not fund")
	}
	if e.count(`SELECT count(*) FROM escrow.refunds r JOIN escrow.payments p ON p.id = r.payment_id
		WHERE r.order_id = $1 AND r.reason = 'wrong_sender' AND p.payer_wallet = $2`, o.ID, stranger) != 1 ||
		e.count(`SELECT count(*) FROM escrow.refunds WHERE order_id = $1 AND reason = 'amount_mismatch'`, o.ID) != 1 {
		t.Fatal("refunds must go back to the sending wallet")
	}
}

func TestChainConfirmed_NotOurChainOrTreasury_DroppedPermanently(t *testing.T) {
	e := newEnv(t)
	for name, patch := range map[string]map[string]any{
		"chain": {"chain_id": 1}, "treasury": {"to": "0x0000000000000000000000000000000000000001"},
		"amount": {"amount_wei": "0"}, "hash": {"tx_hash": "0x12"},
	} {
		m := map[string]any{"chain_id": 43113, "tx_hash": tx64("a"), "from": buyerW, "to": treasury,
			"amount_wei": "5", "data": "0x00", "at": time.Now()}
		for k, v := range patch {
			m[k] = v
		}
		payload, _ := json.Marshal(m)
		if err := e.funding.ApplyChainConfirmed(context.Background(), payload); !errors.Is(err, queue.ErrPermanent) {
			t.Errorf("%s: err = %v, want ErrPermanent", name, err)
		}
	}
}

func TestChainRejected_RecordsReason(t *testing.T) {
	e := newEnv(t)
	b := Viewer{AccountID: uuid.New(), Wallet: buyerW}
	o := e.create(b, e.listed().AssetID, MethodFujiNative)
	tx := tx64(uuid.NewString()[:8])
	_, _ = e.orders.SubmitChainTx(context.Background(), b, o.ID, tx)
	payload, _ := json.Marshal(map[string]any{"order_id": o.ID, "tx_hash": tx, "reason": "TX_REVERTED"})
	if err := e.funding.ApplyChainRejected(context.Background(), payload); err != nil {
		t.Fatal(err)
	}
	v, _ := e.orders.Get(context.Background(), b, o.ID)
	if v.ChainSubmission.Status != "REJECTED" || v.ChainSubmission.Reason != "TX_REVERTED" || v.Order.Status != entity.StatusAwaitingPayment {
		t.Fatalf("view = %+v", v.ChainSubmission)
	}
}

// spec test 20 (partial): every ledger transaction balances per currency,
// and for an order the clearing side equals the money received for it
// (paid once, overpaid once, then a duplicate payment).
func TestLedger_AfterAllFlows_Balanced(t *testing.T) {
	e := newEnv(t)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	e.webhook("G"+uuid.NewString()[:8], 151000, o.OrderCode) // mismatch → refund
	e.webhook("G"+uuid.NewString()[:8], 150000, o.OrderCode) // funds
	e.webhook("G"+uuid.NewString()[:8], 150000, o.OrderCode) // duplicate → refund
	if n := e.count(`SELECT count(*) FROM (SELECT txn_group, currency FROM escrow.ledger_entries
		GROUP BY txn_group, currency HAVING sum(amount) <> 0) x`); n != 0 {
		t.Fatalf("%d unbalanced ledger transactions", n)
	}
	received := e.count(`SELECT sum(amount)::int FROM escrow.payments WHERE order_id = $1`, o.ID)
	clearing := e.count(`SELECT sum(amount)::int FROM escrow.ledger_entries WHERE order_id = $1 AND account = 'bank_clearing'`, o.ID)
	refundable := e.count(`SELECT -sum(amount)::int FROM escrow.ledger_entries WHERE order_id = $1 AND account = 'buyer_refundable'`, o.ID)
	refunds := e.count(`SELECT sum(amount)::int FROM escrow.refunds WHERE order_id = $1`, o.ID)
	if received != 451000 || clearing != received || refundable != 301000 || refunds != refundable {
		t.Fatalf("received %d clearing %d refundable %d refunds %d", received, clearing, refundable, refunds)
	}
}

func TestMine_ListsOwnOrdersByRoleAndAsset(t *testing.T) {
	e := newEnv(t)
	ctx := context.Background()
	offer := e.listed()
	b := e.buyer()
	o := e.create(b, offer.AssetID, MethodVietQR)
	other := e.create(b, e.listed().AssetID, MethodVietQR)
	all, err := e.orders.Mine(ctx, b, false, nil, "")
	if err != nil || len(all) != 2 || all[0].Order.ID != other.ID || all[0].Title != "T" {
		t.Fatalf("buyer orders = %+v %v", all, err)
	}
	one, _ := e.orders.Mine(ctx, b, false, &offer.AssetID, "")
	if len(one) != 1 || one[0].Order.ID != o.ID {
		t.Fatalf("filtered = %+v", one)
	}
	sales, _ := e.orders.Mine(ctx, Viewer{AccountID: offer.SellerID}, true, nil, "")
	if len(sales) != 1 || sales[0].Order.ID != o.ID {
		t.Fatalf("seller orders = %+v", sales)
	}
	if none, _ := e.orders.Mine(ctx, e.buyer(), false, nil, ""); len(none) != 0 {
		t.Fatalf("stranger sees %d orders", len(none))
	}
}
