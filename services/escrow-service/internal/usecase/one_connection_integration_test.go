package usecase

import (
	"context"
	"encoding/json"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/provider"
	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/repository"
)

// oneConnStore has a single DB connection: code that asks the pool for another one while
// its transaction holds this one can never get it. With a real pool the same code deadlocks
// as soon as as many requests as connections do it at once (2026-12-01).
func oneConnStore(t *testing.T) (context.Context, *repository.Store) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	t.Cleanup(cancel)
	cfg, err := pgxpool.ParseConfig(os.Getenv("TEST_DATABASE_URL"))
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns = 1
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return ctx, repository.NewStore(pool)
}

func TestTopup_Confirm_OneConnection_NoDeadlock(t *testing.T) {
	e := newSandboxEnv(t)
	w, token := e.newTopup(e.topups(), e.topupBuyer())
	ctx, store := oneConnStore(t)
	e.store = store
	if _, err := e.topups().Confirm(ctx, w.ID, token); err != nil {
		t.Fatal(err)
	}
}

func TestFund_LatePayment_OneConnection_NoDeadlock(t *testing.T) {
	e := newEnv(t)
	o := e.create(e.buyer(), e.listed().AssetID, MethodVietQR)
	e.orders.now = func() time.Time { return time.Now().Add(time.Hour) }
	e.expireAll()
	ctx, store := oneConnStore(t)
	body, _ := json.Marshal(provider.Webhook{TxnID: "1C" + uuid.NewString()[:8], Amount: 150000, Content: o.OrderCode,
		AccountNo: "0123", AccountName: "NGUYEN A", ReceivedAt: time.Now().UTC()})
	in, err := e.sandbox.Parse(body, e.sandbox.Sign(body))
	if err != nil {
		t.Fatal(err)
	}
	res, err := NewFundingUsecase(store, make([]byte, 32), 43113, treasury).Fund(ctx, in)
	if err != nil || res.Match != entity.MatchLateAccepted {
		t.Fatalf("res = %+v, err = %v", res, err)
	}
}
