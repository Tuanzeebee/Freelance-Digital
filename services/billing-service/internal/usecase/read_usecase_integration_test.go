package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/queue"
)

func TestAccountUsecase_Catalog_ThreePlansTwoActions(t *testing.T) {
	store, _ := newTestStore(t)
	cat, err := NewAccountUsecase(store, fixedClock(t0)).Catalog(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(cat.Plans) != 3 || cat.Plans[0].Code != "free" || cat.Plans[2].Code != "pro" || len(cat.AIActions) != 2 {
		t.Fatalf("catalog = %+v", cat)
	}
}

func TestAccountUsecase_Me_NewAccount_FreeAndCreatesWallet(t *testing.T) {
	store, _ := newTestStore(t)
	me, err := NewAccountUsecase(store, fixedClock(t0)).Me(context.Background(), uuid.New())
	if err != nil {
		t.Fatal(err)
	}
	if me.Plan != "free" || me.Subscription != nil || me.ProjectLimit == nil || *me.ProjectLimit != 3 ||
		!me.IntroAvailable || me.Wallet.Balance != 50 || !me.Wallet.PeriodEnd.Equal(t0.AddDate(0, 0, 30)) {
		t.Fatalf("me = %+v", me)
	}
}

func TestAccountUsecase_Me_PlusActive_Limit10IntroUsed(t *testing.T) {
	store, pool := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	if _, err := u.Me(context.Background(), id); err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `UPDATE billing.accounts SET intro_used_at = $2, kyc_verified = true WHERE account_id = $1`, id, t0); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO billing.subscriptions (id, account_id, plan_code, rail, status,
		current_period_start, current_period_end) VALUES ($1,$2,'plus','vietqr','active',$3,$4)`,
		uuid.New(), id, t0, t0.AddDate(0, 0, 30)); err != nil {
		t.Fatal(err)
	}
	me, err := u.Me(ctx, id)
	if err != nil {
		t.Fatal(err)
	}
	// KYC bonus applies only to free: Plus is a flat 10.
	if me.Plan != "plus" || me.Subscription == nil || me.Subscription.Status != "active" ||
		me.ProjectLimit == nil || *me.ProjectLimit != 10 || me.IntroAvailable {
		t.Fatalf("me = %+v", me)
	}
}

func TestAccountUsecase_CreditHistory_NumberedPagesNewestFirst(t *testing.T) {
	store, pool := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	if _, err := u.Me(context.Background(), id); err != nil { // first grant
		t.Fatal(err)
	}
	for i := 0; i < 24; i++ { // 25 rows in total
		if _, err := pool.Exec(context.Background(), `INSERT INTO billing.credit_transactions (account_id, kind, amount, reason)
			VALUES ($1,'adjust',$2,'test')`, id, i+1); err != nil {
			t.Fatal(err)
		}
	}
	page1, total, err := u.CreditHistory(context.Background(), id, entity.CreditTxQuery{Page: 1, Size: 20})
	if err != nil {
		t.Fatal(err)
	}
	if total != 25 || len(page1) != 20 || page1[0].Amount != 24 || page1[0].ID <= page1[19].ID {
		t.Fatalf("page1 len=%d total=%d first=%+v", len(page1), total, page1[0])
	}
	page2, _, err := u.CreditHistory(context.Background(), id, entity.CreditTxQuery{Page: 2, Size: 20})
	if err != nil {
		t.Fatal(err)
	}
	if len(page2) != 5 || page2[4].Kind != "grant" {
		t.Fatalf("page2 len=%d last=%+v", len(page2), page2[len(page2)-1])
	}
	oldest, _, err := u.CreditHistory(context.Background(), id, entity.CreditTxQuery{Page: 1, Size: 20, Asc: true})
	if err != nil {
		t.Fatal(err)
	}
	if oldest[0].Kind != "grant" || oldest[0].ID >= oldest[1].ID {
		t.Fatalf("oldest first=%+v", oldest[0])
	}
}

func TestAccountUsecase_CreditHistory_DateRange_FromInclusiveToExclusive(t *testing.T) {
	store, pool := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	id := uuid.New()
	if _, err := u.Me(context.Background(), id); err != nil {
		t.Fatal(err)
	}
	day := time.Date(2026, 11, 10, 0, 0, 0, 0, time.UTC)
	for i, at := range []time.Time{day.Add(-time.Second), day, day.Add(23 * time.Hour), day.Add(24 * time.Hour)} {
		if _, err := pool.Exec(context.Background(), `INSERT INTO billing.credit_transactions (account_id, kind, amount, reason, created_at)
			VALUES ($1,'adjust',$2,'test',$3)`, id, i+1, at); err != nil {
			t.Fatal(err)
		}
	}
	from, to := day, day.Add(24*time.Hour)
	got, total, err := u.CreditHistory(context.Background(), id, entity.CreditTxQuery{Page: 1, Size: 20, From: &from, To: &to})
	if err != nil {
		t.Fatal(err)
	}
	if total != 2 || len(got) != 2 || got[0].Amount != 3 || got[1].Amount != 2 {
		t.Fatalf("total=%d got=%+v", total, got)
	}
}

func TestAccountUsecase_CreditHistory_BadQuery_ErrValidation(t *testing.T) {
	store, _ := newTestStore(t)
	u := NewAccountUsecase(store, fixedClock(t0))
	a, b := t0, t0.Add(-time.Hour)
	for name, q := range map[string]entity.CreditTxQuery{
		"page 0": {Page: 0, Size: 20}, "size 0": {Page: 1, Size: 0}, "size 101": {Page: 1, Size: 101},
		"from after to": {Page: 1, Size: 20, From: &a, To: &b},
	} {
		if _, _, err := u.CreditHistory(context.Background(), uuid.New(), q); !errors.Is(err, ErrValidation) {
			t.Errorf("%s: err=%v, want ErrValidation", name, err)
		}
	}
}

func TestAccountUsecase_ProfileCompleteness_MissingField_Permanent(t *testing.T) {
	store, _ := newTestStore(t)
	err := NewAccountUsecase(store, fixedClock(t0)).HandleProfileCompleteness(context.Background(),
		body(t, map[string]any{"account_id": uuid.New()}))
	if !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("err=%v, want ErrPermanent", err)
	}
}

func TestAccountUsecase_Registered_NoAt_UsesClock(t *testing.T) {
	store, pool := newTestStore(t)
	id := uuid.New()
	if err := NewAccountUsecase(store, fixedClock(t0)).HandleRegistered(context.Background(),
		body(t, map[string]any{"account_id": id})); err != nil {
		t.Fatal(err)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.credit_wallets WHERE account_id=$1 AND period_start=$2`, id, t0); n != 1 {
		t.Fatal("wallet period should start at the clock when the event has no at")
	}
}

func TestPaymentCode_CharOutsideAlphabet_Invalid(t *testing.T) {
	code, _ := NewPaymentCode()
	if ValidPaymentCode(code[:4] + "0" + code[5:]) { // 0 is excluded from the alphabet
		t.Fatal("a code with 0 must not validate")
	}
	if ValidPaymentCode(code[:9]) {
		t.Fatal("a short code must not validate")
	}
}
