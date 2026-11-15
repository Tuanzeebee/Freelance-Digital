package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

func newAdmin(t *testing.T, at time.Time) (*AdminUsecase, *SubscriptionUsecase, *pgxpool.Pool) {
	t.Helper()
	subs, store, pool := newSubs(t, at)
	return NewAdminUsecase(store, fixedClock(at), subs, NewAccountUsecase(store, fixedClock(at))), subs, pool
}

// account creates a billing account with its Free wallet (50 credits).
func account(t *testing.T, a *AdminUsecase) uuid.UUID {
	t.Helper()
	id := uuid.New()
	if _, err := a.accounts.Me(context.Background(), id); err != nil {
		t.Fatal(err)
	}
	return id
}

func auditCount(t *testing.T, pool *pgxpool.Pool, action string, acct uuid.UUID) int {
	t.Helper()
	return countRows(t, pool, `SELECT count(*) FROM billing.admin_audit WHERE action=$1 AND account_id=$2`, action, acct)
}

// restorePlan puts a plan row back after a test edits the shared catalog.
func restorePlan(t *testing.T, pool *pgxpool.Pool, code string) {
	t.Helper()
	var p entity.Plan
	if err := pool.QueryRow(context.Background(), `SELECT price_vnd, intro_price_vnd, project_limit, period_credits
		FROM billing.plans WHERE code=$1`, code).Scan(&p.PriceVND, &p.IntroPriceVND, &p.ProjectLimit, &p.PeriodCredits); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if _, err := pool.Exec(context.Background(), `UPDATE billing.plans SET price_vnd=$2, intro_price_vnd=$3,
			project_limit=$4, period_credits=$5 WHERE code=$1`, code, p.PriceVND, p.IntroPriceVND, p.ProjectLimit, p.PeriodCredits); err != nil {
			t.Error(err)
		}
	})
}

var adminID = uuid.MustParse("00000000-0000-4000-8000-00000000ad01")

func TestAdminGrant_NoPlan_ManualPlanWalletAndEvents(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	acct := account(t, a)
	if err := a.Grant(context.Background(), adminID, acct, "plus", 14, "bù sự cố thanh toán"); err != nil {
		t.Fatal(err)
	}
	s := liveRow(t, pool, acct)
	if s == nil || s.plan != "plus" || s.status != "active" || !s.start.Equal(t0) || !s.end.Equal(t0.AddDate(0, 0, 14)) {
		t.Fatalf("sub = %+v", s)
	}
	var rail string
	var renew bool
	if err := pool.QueryRow(context.Background(), `SELECT rail, renew FROM billing.subscriptions WHERE account_id=$1`, acct).
		Scan(&rail, &renew); err != nil || rail != "manual" || renew {
		t.Fatalf("rail %q renew %v err %v", rail, renew, err)
	}
	if w := wallet(t, pool, acct); w.Balance != 300 || w.PeriodGranted != 300 || !w.PeriodEnd.Equal(t0.AddDate(0, 0, 14)) {
		t.Fatalf("wallet = %+v", w)
	}
	if subtxKinds(t, pool, acct)["activated"] != 1 || outboxCount(t, pool, TopicSubscriptionActivated, acct) != 1 {
		t.Fatal("activated history or event missing")
	}
	if ev := entitlementEvents(t, pool, acct); ev[len(ev)-1]["plan"] != "plus" {
		t.Fatalf("entitlement = %v", ev[len(ev)-1])
	}
	if auditCount(t, pool, "grant_plan", acct) != 1 {
		t.Fatal("no audit")
	}
}

func TestAdminGrant_SamePlanVietQR_ExtendsKeepsWallet(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	acct := account(t, a)
	end := t0.AddDate(0, 0, 10)
	liveSub(t, pool, acct, "plus", "active", end)
	before := wallet(t, pool, acct)
	if err := a.Grant(context.Background(), adminID, acct, "plus", 30, "khách VIP"); err != nil {
		t.Fatal(err)
	}
	if s := liveRow(t, pool, acct); s == nil || !s.end.Equal(end.AddDate(0, 0, 30)) || s.status != "active" {
		t.Fatalf("sub = %+v", s)
	}
	if w := wallet(t, pool, acct); w.Balance != before.Balance || !w.PeriodEnd.Equal(before.PeriodEnd) {
		t.Fatalf("wallet changed: %+v -> %+v", before, w)
	}
	if subtxKinds(t, pool, acct)["renewed"] != 1 || auditCount(t, pool, "extend_plan", acct) != 1 {
		t.Fatal("renewed history or audit missing")
	}
}

func TestAdminGrant_InGrace_BackToActive(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	acct := account(t, a)
	end := t0.AddDate(0, 0, -1)
	liveSub(t, pool, acct, "pro", "grace", end)
	if err := a.Grant(context.Background(), adminID, acct, "pro", 7, "gia hạn tay"); err != nil {
		t.Fatal(err)
	}
	if s := liveRow(t, pool, acct); s == nil || s.status != "active" || s.graceEnds != nil || !s.end.Equal(end.AddDate(0, 0, 7)) {
		t.Fatalf("sub = %+v", s)
	}
	// Extending a grace plan by too few days would still leave it ended.
	acct2 := account(t, a)
	liveSub(t, pool, acct2, "pro", "grace", t0.AddDate(0, 0, -3))
	if err := a.Grant(context.Background(), adminID, acct2, "pro", 2, "x"); !errors.Is(err, ErrValidation) {
		t.Fatalf("err = %v, want ErrValidation", err)
	}
}

func TestAdminGrant_Refusals(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	ctx := context.Background()
	stripeAcct := account(t, a)
	if _, err := pool.Exec(ctx, `INSERT INTO billing.subscriptions (id, account_id, plan_code, rail, status,
		current_period_start, current_period_end, stripe_subscription_id) VALUES ($1,$2,'plus','stripe','active',$3,$4,$5)`,
		uuid.New(), stripeAcct, t0, t0.AddDate(0, 0, 30), "sub_"+uuid.NewString()[:8]); err != nil {
		t.Fatal(err)
	}
	if err := a.Grant(ctx, adminID, stripeAcct, "plus", 30, "x"); !errors.Is(err, ErrStripeManaged) {
		t.Errorf("stripe: err = %v", err)
	}
	other := account(t, a)
	liveSub(t, pool, other, "plus", "active", t0.AddDate(0, 0, 5))
	if err := a.Grant(ctx, adminID, other, "pro", 30, "x"); !errors.Is(err, ErrPlanConflict) {
		t.Errorf("other plan: err = %v", err)
	}
	if err := a.Grant(ctx, adminID, adminID, "plus", 30, "x"); !errors.Is(err, ErrSelf) {
		t.Errorf("self: err = %v", err)
	}
	for _, c := range []struct {
		plan   string
		days   int
		reason string
	}{{"free", 30, "x"}, {"plus", 0, "x"}, {"plus", 366, "x"}, {"plus", 30, "  "}} {
		if err := a.Grant(ctx, adminID, other, c.plan, c.days, c.reason); !errors.Is(err, ErrValidation) {
			t.Errorf("%+v: err = %v, want ErrValidation", c, err)
		}
	}
	if auditCount(t, pool, "grant_plan", other)+auditCount(t, pool, "extend_plan", other) != 0 {
		t.Error("a refused grant was audited")
	}
}

func TestAdminAdjustCredits_AddAndTake(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	ctx := context.Background()
	acct := account(t, a)
	if err := a.AdjustCredits(ctx, adminID, acct, 25, "bù lượt AI lỗi"); err != nil {
		t.Fatal(err)
	}
	if w := wallet(t, pool, acct); w.Balance != 75 || w.PeriodGranted != 75 {
		t.Fatalf("wallet = %+v", w)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.credit_transactions WHERE account_id=$1 AND kind='adjust'
		AND amount=25 AND reason='bù lượt AI lỗi'`, acct); n != 1 {
		t.Fatalf("ledger rows = %d", n)
	}
	if err := a.AdjustCredits(ctx, adminID, acct, -76, "x"); !errors.Is(err, ErrInsufficientCredits) {
		t.Fatalf("over balance: err = %v", err)
	}
	if err := a.AdjustCredits(ctx, adminID, acct, -75, "thu hồi"); err != nil {
		t.Fatal(err)
	}
	if w := wallet(t, pool, acct); w.Balance != 0 {
		t.Fatalf("wallet = %+v", w)
	}
	if auditCount(t, pool, "adjust_credits", acct) != 2 {
		t.Fatal("audit rows")
	}
	for _, n := range []int{0, 10001, -10001} {
		if err := a.AdjustCredits(ctx, adminID, acct, n, "x"); !errors.Is(err, ErrValidation) {
			t.Errorf("%d: err = %v", n, err)
		}
	}
	if err := a.AdjustCredits(ctx, adminID, adminID, 5, "x"); !errors.Is(err, ErrSelf) {
		t.Errorf("self: err = %v", err)
	}
}

func TestAdminAdjustCredits_HeldUntouched(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	acct := account(t, a)
	if _, err := pool.Exec(context.Background(), `UPDATE billing.credit_wallets SET balance=10, held=15 WHERE account_id=$1`, acct); err != nil {
		t.Fatal(err)
	}
	if err := a.AdjustCredits(context.Background(), adminID, acct, -11, "x"); !errors.Is(err, ErrInsufficientCredits) {
		t.Fatalf("err = %v: held credits must not be taken", err)
	}
	if w := wallet(t, pool, acct); w.Balance != 10 || w.Held != 15 {
		t.Fatalf("wallet = %+v", w)
	}
}

func TestAdminRenewOff_VietQR_OffWithAudit(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	ctx := context.Background()
	acct := account(t, a)
	liveSub(t, pool, acct, "plus", "active", t0.AddDate(0, 0, 10))
	if err := a.RenewOff(ctx, adminID, acct, "khách yêu cầu qua email"); err != nil {
		t.Fatal(err)
	}
	var renew bool
	if err := pool.QueryRow(ctx, `SELECT renew FROM billing.subscriptions WHERE account_id=$1`, acct).Scan(&renew); err != nil || renew {
		t.Fatalf("renew %v err %v", renew, err)
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.subscription_transactions WHERE account_id=$1
		AND kind='renew_off' AND actor='admin'`, acct); n != 1 || auditCount(t, pool, "renew_off", acct) != 1 {
		t.Fatalf("history %d", n)
	}
	if err := a.RenewOff(ctx, adminID, account(t, a), "x"); !errors.Is(err, ErrNoLivePlan) {
		t.Fatalf("free account: err = %v", err)
	}
}

func TestAdminUpdatePlan_LimitChange_RepublishesThatPlanOnly(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	ctx := context.Background()
	restorePlan(t, pool, "plus")
	onPlus, onFree := account(t, a), account(t, a)
	liveSub(t, pool, onPlus, "plus", "active", t0.AddDate(0, 0, 10))
	plusEvents, freeEvents := len(entitlementEvents(t, pool, onPlus)), len(entitlementEvents(t, pool, onFree))

	intro := int64(26000)
	limit := 12
	p, n, err := a.UpdatePlan(ctx, adminID, "plus", PlanInput{PriceVND: 130000, IntroPriceVND: &intro, ProjectLimit: &limit,
		PeriodCredits: 300}, "nới giới hạn")
	if err != nil {
		t.Fatal(err)
	}
	if p.ProjectLimit == nil || *p.ProjectLimit != 12 || n < 1 {
		t.Fatalf("plan %+v republished %d", p, n)
	}
	ev := entitlementEvents(t, pool, onPlus)
	if len(ev) != plusEvents+1 || ev[len(ev)-1]["project_limit"] != float64(12) {
		t.Fatalf("plus account events = %v", ev)
	}
	if len(entitlementEvents(t, pool, onFree)) != freeEvents {
		t.Fatal("a free account was told about a plus limit")
	}
	if n := countRows(t, pool, `SELECT count(*) FROM billing.admin_audit WHERE action='update_plan' AND target='plus'
		AND before->>'project_limit'='10' AND after->>'project_limit'='12'`); n < 1 {
		t.Fatal("audit before/after missing")
	}
	// Same limit again: nothing to republish.
	if _, n, err := a.UpdatePlan(ctx, adminID, "plus", PlanInput{PriceVND: 130000, IntroPriceVND: &intro, ProjectLimit: &limit,
		PeriodCredits: 300}, "lưu lại"); err != nil || n != 0 {
		t.Fatalf("unchanged limit: n=%d err=%v", n, err)
	}
}

func TestAdminUpdatePlan_PriceChange_OnlyNewInvoices(t *testing.T) {
	a, subs, pool := newAdmin(t, t0)
	ctx := context.Background()
	restorePlan(t, pool, "pro")
	acct := account(t, a)
	open := checkout(t, subs, acct, "pro", "new").Invoice
	if _, _, err := a.UpdatePlan(ctx, adminID, "pro", PlanInput{PriceVND: 600000, PeriodCredits: 800}, "tăng giá"); err != nil {
		t.Fatal(err)
	}
	var amount int64
	if err := pool.QueryRow(ctx, `SELECT amount_vnd FROM billing.invoices WHERE id=$1`, open.ID).Scan(&amount); err != nil || amount != 520000 {
		t.Fatalf("open invoice amount = %d err %v", amount, err)
	}
	if inv := checkout(t, subs, account(t, a), "pro", "new").Invoice; inv.AmountVND != 600000 {
		t.Fatalf("new invoice = %d", inv.AmountVND)
	}
}

func TestAdminUpdatePlan_Invalid(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	ctx := context.Background()
	restorePlan(t, pool, "free")
	restorePlan(t, pool, "plus")
	i := func(v int64) *int64 { return &v }
	n := func(v int) *int { return &v }
	for name, c := range map[string]struct {
		code string
		in   PlanInput
	}{
		"free with price":  {"free", PlanInput{PriceVND: 1000, ProjectLimit: n(3), PeriodCredits: 50}},
		"free with intro":  {"free", PlanInput{IntroPriceVND: i(1), ProjectLimit: n(3), PeriodCredits: 50}},
		"plus price 0":     {"plus", PlanInput{PriceVND: 0, PeriodCredits: 300}},
		"intro not below":  {"plus", PlanInput{PriceVND: 130000, IntroPriceVND: i(130000), PeriodCredits: 300}},
		"intro on pro":     {"pro", PlanInput{PriceVND: 520000, IntroPriceVND: i(1000), PeriodCredits: 800}},
		"limit 0":          {"plus", PlanInput{PriceVND: 130000, ProjectLimit: n(0), PeriodCredits: 300}},
		"negative credits": {"plus", PlanInput{PriceVND: 130000, PeriodCredits: -1}},
		"unknown plan":     {"gold", PlanInput{PriceVND: 1, PeriodCredits: 1}},
	} {
		_, _, err := a.UpdatePlan(ctx, adminID, c.code, c.in, "x")
		if !errors.Is(err, ErrValidation) && !errors.Is(err, repository.ErrNotFound) {
			t.Errorf("%s: err = %v", name, err)
		}
	}
	if _, _, err := a.UpdatePlan(ctx, adminID, "free", PlanInput{ProjectLimit: n(4), PeriodCredits: 60}, ""); !errors.Is(err, ErrValidation) {
		t.Errorf("no reason: err = %v", err)
	}
}

func TestAdminUpdateAIAction_RulesAndAudit(t *testing.T) {
	a, _, pool := newAdmin(t, t0)
	ctx := context.Background()
	code := "job_brief_optimize"
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `UPDATE billing.ai_actions SET short_cost=10, long_cost=15, long_threshold_chars=1000,
			max_input_chars=8000, enabled=true WHERE code=$1`, code)
	})
	for name, in := range map[string]AIActionInput{
		"short 0":         {ShortCost: 0, LongCost: 15, LongThresholdChars: 1000, MaxInputChars: 8000},
		"long below":      {ShortCost: 10, LongCost: 5, LongThresholdChars: 1000, MaxInputChars: 8000},
		"max below limit": {ShortCost: 10, LongCost: 15, LongThresholdChars: 1000, MaxInputChars: 999},
	} {
		if err := a.UpdateAIAction(ctx, adminID, code, in, "x"); !errors.Is(err, ErrValidation) {
			t.Errorf("%s: err = %v", name, err)
		}
	}
	if err := a.UpdateAIAction(ctx, adminID, code, AIActionInput{ShortCost: 12, LongCost: 18, LongThresholdChars: 1200,
		MaxInputChars: 8000, Enabled: false}, "tạm tắt"); err != nil {
		t.Fatal(err)
	}
	plans, err := a.Plans(ctx)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, x := range plans.AIActions {
		if x.Code == code {
			found = x.ShortCost == 12 && !x.Enabled
		}
	}
	if !found || len(plans.Plans) != 3 || len(plans.Audit) == 0 || plans.Audit[0].Action != "update_ai_action" {
		t.Fatalf("plans = %+v", plans)
	}
}

func TestAdminManualPlan_SweepGraceThenFree_NoReminder(t *testing.T) {
	a, subs, pool := newAdmin(t, t0)
	ctx := context.Background()
	acct := account(t, a)
	if err := a.Grant(ctx, adminID, acct, "plus", 5, "dùng thử"); err != nil {
		t.Fatal(err)
	}
	if err := subs.Sweep(ctx, t0.AddDate(0, 0, 4)); err != nil {
		t.Fatal(err)
	}
	if outboxCount(t, pool, TopicRenewalDue, acct) != 0 {
		t.Fatal("a granted plan was reminded to renew")
	}
	if err := subs.Sweep(ctx, t0.AddDate(0, 0, 5)); err != nil {
		t.Fatal(err)
	}
	if s := liveRow(t, pool, acct); s == nil || s.status != "grace" {
		t.Fatalf("sub = %+v", s)
	}
	if err := subs.Sweep(ctx, t0.AddDate(0, 0, 9)); err != nil {
		t.Fatal(err)
	}
	if s := liveRow(t, pool, acct); s != nil {
		t.Fatalf("still live: %+v", s)
	}
}
