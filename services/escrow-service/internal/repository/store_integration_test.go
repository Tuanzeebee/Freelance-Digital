package repository

import (
	"context"
	"crypto/rand"
	"errors"
	"math/big"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

// Integration tests run against a real, already-migrated Postgres:
//
//	TEST_DATABASE_URL=postgres://... go test ./internal/repository/
//
// They are skipped when the variable is unset (plain `go test ./...`).
func testStore(t *testing.T) (*Store, *pgxpool.Pool) {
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
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(pool.Close)
	return NewStore(pool), pool
}

func pgCode(err error) string {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return pgErr.Code
	}
	return ""
}

func wei(s string) *big.Int {
	v, _ := new(big.Int).SetString(s, 10)
	return v
}

func qrOrder() *entity.Order {
	now := time.Now().UTC().Truncate(time.Microsecond)
	return &entity.Order{
		ID: uuid.New(), OrderCode: "FDA" + strings.ToUpper(uuid.NewString()[:7]), BuyerID: uuid.New(), SellerID: uuid.New(),
		AssetID: uuid.New(), AssetVersion: 1, Rail: entity.RailFiatQR, Currency: entity.CurrencyVND,
		Amount: big.NewInt(100000), PlatformFee: big.NewInt(8000), HoldbackAmount: big.NewInt(9200), SellerNet: big.NewInt(92000),
		VerificationLevel: "none", ClaimWindowDays: 7, HoldbackDays: 30,
		Status: entity.StatusAwaitingPayment, PaymentExpiresAt: now.Add(15 * time.Minute), CreatedAt: now,
	}
}

func walletOrder() *entity.Order {
	o := qrOrder()
	o.Rail, o.Currency = entity.RailOnchainWallet, entity.CurrencyAVAXWei
	// 123456.789 AVAX: far beyond int64
	o.Amount, o.PlatformFee = wei("123456789000000000000000"), wei("9876543120000000000000")
	o.SellerNet = new(big.Int).Sub(o.Amount, o.PlatformFee)
	o.HoldbackAmount = new(big.Int).Div(o.SellerNet, big.NewInt(10))
	o.PayerWallet, o.ChainID, o.Destination = "0x1111111111111111111111111111111111111111", 43113, "0x2222222222222222222222222222222222222222"
	o.ChainRef = make([]byte, 32)
	_, _ = rand.Read(o.ChainRef)
	return o
}

func insert(t *testing.T, s *Store, o *entity.Order) error {
	t.Helper()
	return s.InTx(context.Background(), func(tx *Tx) error { return tx.InsertOrder(context.Background(), o) })
}

func TestStore_WalletOrder_RoundTripsWeiExactly(t *testing.T) {
	s, _ := testStore(t)
	ctx := context.Background()
	o := walletOrder()
	if err := insert(t, s, o); err != nil {
		t.Fatal(err)
	}
	var got *entity.Order
	if err := s.InTx(ctx, func(tx *Tx) error {
		var err error
		got, err = tx.LockOrder(ctx, o.ID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if got.Amount.Cmp(o.Amount) != 0 || got.SellerNet.Cmp(o.SellerNet) != 0 || got.HoldbackAmount.Cmp(o.HoldbackAmount) != 0 ||
		got.PayerWallet != o.PayerWallet || got.ChainID != 43113 || string(got.ChainRef) != string(o.ChainRef) || got.Rail != entity.RailOnchainWallet {
		t.Fatalf("round trip mismatch: %+v", got)
	}
}

func TestStore_RailConstraints_RejectMixedRailRows(t *testing.T) {
	s, _ := testStore(t)
	qrWithWallet := qrOrder()
	qrWithWallet.PayerWallet = "0x1111111111111111111111111111111111111111"
	walletNoRef := walletOrder()
	walletNoRef.ChainRef = nil
	wrongCurrency := qrOrder()
	wrongCurrency.Currency = entity.CurrencyAVAXWei
	badNet := qrOrder()
	badNet.SellerNet = big.NewInt(1)
	selfBuy := qrOrder()
	selfBuy.SellerID = selfBuy.BuyerID
	for name, o := range map[string]*entity.Order{"qr+wallet": qrWithWallet, "wallet without ref": walletNoRef,
		"qr in wei": wrongCurrency, "seller_net": badNet, "self purchase": selfBuy} {
		if err := insert(t, s, o); pgCode(err) != "23514" {
			t.Errorf("%s: err = %v, want check violation", name, err)
		}
	}
}

func TestStore_SecondOpenOrderSameBuyerAsset_Rejected(t *testing.T) {
	s, _ := testStore(t)
	a := qrOrder()
	if err := insert(t, s, a); err != nil {
		t.Fatal(err)
	}
	b := qrOrder()
	b.BuyerID, b.AssetID = a.BuyerID, a.AssetID
	if err := insert(t, s, b); pgCode(err) != "23505" {
		t.Fatalf("err = %v, want unique violation", err)
	}
}

func TestStore_LockOrder_BlocksConcurrentWriter(t *testing.T) {
	s, pool := testStore(t)
	ctx := context.Background()
	o := qrOrder()
	if err := insert(t, s, o); err != nil {
		t.Fatal(err)
	}
	err := s.InTx(ctx, func(tx *Tx) error {
		if _, err := tx.LockOrder(ctx, o.ID); err != nil {
			return err
		}
		// A second transaction must not get the row while we hold it.
		lockErr := pgx.BeginFunc(ctx, pool, func(other pgx.Tx) error {
			if _, err := other.Exec(ctx, `SET LOCAL lock_timeout = '200ms'`); err != nil {
				return err
			}
			_, err := (&Tx{tx: other}).LockOrder(ctx, o.ID)
			return err
		})
		if pgCode(lockErr) != "55P03" {
			t.Errorf("concurrent lock: err = %v, want lock_not_available", lockErr)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestStore_SaveOrderAndEvents_PersistAndStayAppendOnly(t *testing.T) {
	s, pool := testStore(t)
	ctx := context.Background()
	o := qrOrder()
	if err := insert(t, s, o); err != nil {
		t.Fatal(err)
	}
	now := time.Now().UTC().Truncate(time.Microsecond)
	ends := now.Add(7 * 24 * time.Hour)
	ev := entity.OrderEvent{ID: uuid.New(), OrderID: o.ID, Seq: 1, ToStatus: entity.StatusAwaitingPayment,
		Actor: entity.ActorBuyer, EventHash: []byte{1}, CreatedAt: now}
	err := s.InTx(ctx, func(tx *Tx) error {
		o.Status, o.FundedAt, o.ClaimWindowEndsAt, o.UpdatedAt = entity.StatusClaimWindow, &now, &ends, now
		if err := tx.SaveOrder(ctx, o); err != nil {
			return err
		}
		return tx.AppendEvent(ctx, ev)
	})
	if err != nil {
		t.Fatal(err)
	}
	evs, err := s.Events(ctx, o.ID)
	if err != nil || len(evs) != 1 || evs[0].FromStatus != "" || !evs[0].CreatedAt.Equal(now) {
		t.Fatalf("events = %+v, %v", evs, err)
	}
	err = s.InTx(ctx, func(tx *Tx) error {
		seq, hash, err := tx.LastEvent(ctx, o.ID)
		if err != nil || seq != 1 || hash[0] != 1 {
			t.Errorf("last event = %d %v %v", seq, hash, err)
		}
		got, err := tx.LockOrder(ctx, o.ID)
		if err != nil || got.Status != entity.StatusClaimWindow || !got.ClaimWindowEndsAt.Equal(ends) {
			t.Errorf("saved order = %+v, %v", got, err)
		}
		return tx.AppendEvent(ctx, ev) // same seq again
	})
	if pgCode(err) != "23505" {
		t.Fatalf("duplicate seq: err = %v, want unique violation", err)
	}
	if _, err := pool.Exec(ctx, `UPDATE escrow.order_events SET actor = 'admin' WHERE order_id = $1`, o.ID); pgCode(err) != "55000" {
		t.Fatalf("event update: err = %v, want append-only rejection", err)
	}
}

func TestStore_Ledger_BalancedCommitsUnbalancedRollsBack(t *testing.T) {
	s, pool := testStore(t)
	ctx := context.Background()
	o := qrOrder()
	if err := insert(t, s, o); err != nil {
		t.Fatal(err)
	}
	entry := func(g uuid.UUID, acct string, cur entity.Currency, v *big.Int) entity.LedgerEntry {
		return entity.LedgerEntry{TxnGroup: g, OrderID: &o.ID, Account: acct, Currency: cur, Amount: v}
	}
	g := uuid.New()
	balanced := []entity.LedgerEntry{
		entry(g, entity.AccountBankClearing, entity.CurrencyVND, big.NewInt(100000)),
		entry(g, entity.AccountEscrowLiability, entity.CurrencyVND, big.NewInt(-100000)),
		entry(g, entity.AccountChainClearing, entity.CurrencyAVAXWei, wei("5000000000000000000")),
		entry(g, entity.AccountEscrowLiability, entity.CurrencyAVAXWei, wei("-5000000000000000000")),
	}
	if err := s.InTx(ctx, func(tx *Tx) error { return tx.PostLedger(ctx, balanced) }); err != nil {
		t.Fatalf("balanced txn: %v", err)
	}

	cases := map[string][]entity.LedgerEntry{
		"off by one": {
			entry(uuid.Nil, entity.AccountBankClearing, entity.CurrencyVND, big.NewInt(100)),
			entry(uuid.Nil, entity.AccountEscrowLiability, entity.CurrencyVND, big.NewInt(-99))},
		// sums to zero overall, but not per currency
		"cross currency": {
			entry(uuid.Nil, entity.AccountBankClearing, entity.CurrencyVND, big.NewInt(100)),
			entry(uuid.Nil, entity.AccountEscrowLiability, entity.CurrencyAVAXWei, big.NewInt(-100))},
	}
	for name, entries := range cases {
		g := uuid.New()
		for i := range entries {
			entries[i].TxnGroup = g
		}
		err := s.InTx(ctx, func(tx *Tx) error {
			if err := tx.PostLedger(ctx, entries); err != nil {
				return err
			}
			return tx.Enqueue(ctx, "fdasmart.events", "test.rollback", []byte(`{"k":"`+g.String()+`"}`))
		})
		if pgCode(err) != "23514" {
			t.Errorf("%s: err = %v, want check violation at commit", name, err)
		}
		var n int
		_ = pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM escrow.ledger_entries WHERE txn_group = $1)
			+ (SELECT count(*) FROM escrow.outbox WHERE payload->>'k' = $1::text)`, g).Scan(&n)
		if n != 0 {
			t.Errorf("%s: %d rows survived the rollback", name, n)
		}
	}
	if _, err := pool.Exec(ctx, `DELETE FROM escrow.ledger_entries WHERE txn_group = $1`, g); pgCode(err) != "55000" {
		t.Fatalf("ledger delete: err = %v, want append-only rejection", err)
	}
}

func TestStore_UpsertOffer_IgnoresStaleAndKeepsPricesOnDelist(t *testing.T) {
	s, _ := testStore(t)
	ctx := context.Background()
	t0 := time.Now().UTC().Truncate(time.Microsecond)
	o := entity.Offer{AssetID: uuid.New(), SellerID: uuid.New(), AssetVersion: 1, Title: "A",
		PriceVND: big.NewInt(150000), PriceAVAXWei: wei("10000000000000000"), VerificationLevel: "none", Listed: true, OccurredAt: t0}
	if ok, err := s.UpsertOffer(ctx, o); err != nil || !ok {
		t.Fatalf("insert: %v %v", ok, err)
	}
	newer := o
	newer.PriceVND, newer.OccurredAt = big.NewInt(200000), t0.Add(time.Minute)
	if ok, err := s.UpsertOffer(ctx, newer); err != nil || !ok {
		t.Fatalf("newer: %v %v", ok, err)
	}
	stale := o
	stale.PriceVND = big.NewInt(1)
	if ok, err := s.UpsertOffer(ctx, stale); err != nil || ok {
		t.Fatalf("stale event applied: %v %v", ok, err)
	}
	delisted := entity.Offer{AssetID: o.AssetID, SellerID: o.SellerID, AssetVersion: 1, VerificationLevel: "none",
		Listed: false, OccurredAt: t0.Add(2 * time.Minute)}
	if ok, err := s.UpsertOffer(ctx, delisted); err != nil || !ok {
		t.Fatalf("delist: %v %v", ok, err)
	}
	got, err := s.GetOffer(ctx, o.AssetID)
	if err != nil || got.Listed || got.PriceVND.Int64() != 200000 || got.PriceAVAXWei.String() != "10000000000000000" || got.Title != "A" {
		t.Fatalf("offer = %+v, %v", got, err)
	}
	if _, err := s.GetOffer(ctx, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("missing offer: %v", err)
	}
}

func TestStore_PublishPending_StopsAtFirstFailureAndRetries(t *testing.T) {
	s, pool := testStore(t)
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `UPDATE escrow.outbox SET published_at = now() WHERE published_at IS NULL`); err != nil {
		t.Fatal(err)
	}
	if err := s.InTx(ctx, func(tx *Tx) error {
		for _, k := range []string{"a", "b", "c"} {
			if err := tx.Enqueue(ctx, "fdasmart.events", "test."+k, []byte(`{}`)); err != nil {
				return err
			}
		}
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	var sent []string
	n, err := s.PublishPending(ctx, 10, func(_ uuid.UUID, _, key string, _ []byte) error {
		if key == "test.b" {
			return errors.New("broker down")
		}
		sent = append(sent, key)
		return nil
	})
	if err == nil || n != 1 || len(sent) != 1 || sent[0] != "test.a" {
		t.Fatalf("first round: n=%d sent=%v err=%v", n, sent, err)
	}
	n, err = s.PublishPending(ctx, 10, func(_ uuid.UUID, _, key string, _ []byte) error {
		sent = append(sent, key)
		return nil
	})
	if err != nil || n != 2 || strings.Join(sent, ",") != "test.a,test.b,test.c" {
		t.Fatalf("retry round: n=%d sent=%v err=%v", n, sent, err)
	}
}
