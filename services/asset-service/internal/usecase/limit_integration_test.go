package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

var lt0 = time.Date(2026, 11, 14, 8, 0, 0, 0, time.UTC)

type limitFx struct {
	pool   *pgxpool.Pool
	limits *LimitUsecase
	market *MarketUsecase
}

func newLimitFx(t *testing.T, at time.Time) *limitFx {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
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
	limits := NewLimitUsecase(repository.NewLimitRepository(pool))
	market := NewMarketUsecase(repository.NewAssetRepository(pool), nil, nil)
	market.Limits = limits
	return &limitFx{pool: pool, limits: limits, market: market}
}

// asset makes a registered, priced asset of owner; listed puts it on sale at listedAt.
func (fx *limitFx) asset(t *testing.T, owner uuid.UUID, price int64, listed bool, listedAt time.Time) uuid.UUID {
	t.Helper()
	a := &entity.Asset{ID: uuid.New(), OwnerID: owner, ContentHash: uuid.NewString()[:32] + uuid.NewString()[:32],
		Title: "asset " + uuid.NewString()[:4], Status: entity.StatusDraft, Tags: []string{"go"}}
	if err := repository.NewAssetRepository(fx.pool).Create(context.Background(), a, "user"); err != nil {
		t.Fatal(err)
	}
	sale := entity.SaleDraft
	if listed {
		sale = entity.SaleListed
	}
	if _, err := fx.pool.Exec(context.Background(), `UPDATE assets SET status='REGISTERED', sale_status=$2,
		price_vnd=$3, price_avax_wei=1, listed_at=$4 WHERE id=$1`, a.ID, sale, price, listedAt); err != nil {
		t.Fatal(err)
	}
	return a.ID
}

func (fx *limitFx) entitlement(t *testing.T, owner uuid.UUID, plan string, limit *int, version int64) {
	t.Helper()
	body, _ := json.Marshal(map[string]any{"account_id": owner, "plan": plan, "project_limit": limit, "version": version})
	if err := fx.limits.OnEntitlement(context.Background(), body); err != nil {
		t.Fatal(err)
	}
}

func ip(n int) *int { return &n }

// D12: after a downgrade the listings over the limit stay on sale; only a new listing is refused.
func TestDowngrade_OverLimit_ListingsStayOnSale_NewOneRefused(t *testing.T) {
	fx := newLimitFx(t, lt0)
	owner := uuid.New()
	fx.entitlement(t, owner, "plus", ip(10), 1)
	var ids []uuid.UUID
	for i := 0; i < 5; i++ {
		ids = append(ids, fx.asset(t, owner, 1, true, lt0))
	}
	fx.entitlement(t, owner, "free", ip(3), 2)
	for _, id := range ids {
		var sale string
		_ = fx.pool.QueryRow(context.Background(), `SELECT sale_status FROM assets WHERE id=$1`, id).Scan(&sale)
		if sale != entity.SaleListed {
			t.Fatalf("listing %s is %s after the downgrade", id, sale)
		}
	}
	if _, err := fx.market.List(context.Background(), owner, fx.asset(t, owner, 1, false, lt0)); !errors.Is(err, ErrProjectLimit) {
		t.Fatalf("new listing err = %v", err)
	}
	st, err := fx.limits.Status(context.Background(), owner)
	if err != nil || st.Active != 5 || st.Limit == nil || *st.Limit != 3 {
		t.Fatalf("status = %+v err = %v", st, err)
	}
}

func TestMarketList_AtLimit_403(t *testing.T) {
	fx := newLimitFx(t, lt0)
	owner := uuid.New()
	for i := 0; i < 3; i++ {
		fx.asset(t, owner, 100000, true, lt0)
	}
	extra := fx.asset(t, owner, 100000, false, lt0)
	_, err := fx.market.List(context.Background(), owner, extra)
	var le *LimitError
	if !errors.Is(err, ErrProjectLimit) || !errors.As(err, &le) || le.Active != 3 || le.Limit != 3 {
		t.Fatalf("err = %v", err)
	}
}

func TestMarketList_NoEntitlementRow_Limit3(t *testing.T) {
	fx := newLimitFx(t, lt0)
	owner := uuid.New()
	fx.asset(t, owner, 1, true, lt0)
	fx.asset(t, owner, 1, true, lt0)
	third := fx.asset(t, owner, 1, false, lt0)
	if _, err := fx.market.List(context.Background(), owner, third); err != nil {
		t.Fatalf("third listing: %v", err)
	}
	if _, err := fx.market.List(context.Background(), owner, fx.asset(t, owner, 1, false, lt0)); !errors.Is(err, ErrProjectLimit) {
		t.Fatalf("fourth listing err = %v", err)
	}
}

func TestMarketList_ProNil_Unlimited(t *testing.T) {
	fx := newLimitFx(t, lt0)
	owner := uuid.New()
	fx.entitlement(t, owner, "pro", nil, 1)
	for i := 0; i < 4; i++ {
		fx.asset(t, owner, 1, true, lt0)
	}
	if _, err := fx.market.List(context.Background(), owner, fx.asset(t, owner, 1, false, lt0)); err != nil {
		t.Fatalf("pro listing: %v", err)
	}
}

func TestMarketList_Concurrent_TwoAtLastSlot_OneWins(t *testing.T) {
	fx := newLimitFx(t, lt0)
	owner := uuid.New()
	fx.asset(t, owner, 1, true, lt0)
	fx.asset(t, owner, 1, true, lt0)
	ids := []uuid.UUID{fx.asset(t, owner, 1, false, lt0), fx.asset(t, owner, 1, false, lt0)}
	var wg sync.WaitGroup
	errs := make([]error, 2)
	for i, id := range ids {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, errs[i] = fx.market.List(context.Background(), owner, id)
		}()
	}
	wg.Wait()
	ok, limited := 0, 0
	for _, err := range errs {
		switch {
		case err == nil:
			ok++
		case errors.Is(err, ErrProjectLimit):
			limited++
		default:
			t.Fatalf("unexpected: %v", err)
		}
	}
	if ok != 1 || limited != 1 {
		t.Fatalf("ok=%d limited=%d", ok, limited)
	}
}

func TestOnEntitlement_OldVersion_Ignored(t *testing.T) {
	fx := newLimitFx(t, lt0)
	owner := uuid.New()
	fx.entitlement(t, owner, "plus", ip(10), 5)
	fx.entitlement(t, owner, "free", ip(3), 4) // late, older
	var plan string
	_ = fx.pool.QueryRow(context.Background(), `SELECT plan FROM plan_limits WHERE account_id=$1`, owner).Scan(&plan)
	if plan != "plus" {
		t.Fatalf("plan = %s", plan)
	}
}
