package repository

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// onboardingPool connects to a disposable migrated DB and creates one fresh
// account (onboarding_completed_at NULL), removed again after the test.
func onboardingPool(t *testing.T) (*pgxpool.Pool, uuid.UUID) {
	t.Helper()
	raw := os.Getenv("PROFILE_TEST_DATABASE_URL")
	if raw == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("PROFILE_TEST_DATABASE_URL not set: disposable migrated DB required")
		}
		t.Skip("PROFILE_TEST_DATABASE_URL not set: disposable migrated DB required")
	}
	ctx := context.Background()
	pool, err := pgxpool.New(ctx, raw)
	if err != nil {
		t.Fatal(err)
	}
	id := uuid.New()
	if err := NewAccountRepository(pool).Create(ctx, &entity.Account{ID: id, Username: "u" + id.String()[:8], Email: id.String() + "@example.com"}); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM account_onboarding WHERE account_id=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM accounts WHERE id=$1`, id)
		pool.Close()
	})
	return pool, id
}

func sampleOnboarding(id uuid.UUID) *entity.Onboarding {
	return &entity.Onboarding{AccountID: id, Persona: "freelancer", Source: "youtube", Domains: []string{"web3_blockchain", "ui_ux_design"}, PrimaryGoal: "smart_escrow"}
}

func TestAccountRepository_MarkOnboarded_FirstCall_ReturnsTrue(t *testing.T) {
	pool, id := onboardingPool(t)
	ctx := context.Background()
	accounts := NewAccountRepository(pool)
	before, err := accounts.GetByID(ctx, id)
	if err != nil || before.OnboardingCompletedAt != nil {
		t.Fatalf("a new account must not be onboarded yet: %v %v", before, err)
	}
	ok, err := accounts.MarkOnboarded(ctx, id, time.Now())
	if err != nil || !ok {
		t.Fatalf("MarkOnboarded = %v, %v; want true, nil", ok, err)
	}
	after, err := accounts.GetByID(ctx, id)
	if err != nil || after.OnboardingCompletedAt == nil {
		t.Fatalf("onboarding_completed_at not set: %v %v", after, err)
	}
}

func TestAccountRepository_MarkOnboarded_SecondCall_ReturnsFalse(t *testing.T) {
	pool, id := onboardingPool(t)
	ctx := context.Background()
	accounts := NewAccountRepository(pool)
	if _, err := accounts.MarkOnboarded(ctx, id, time.Now()); err != nil {
		t.Fatal(err)
	}
	ok, err := accounts.MarkOnboarded(ctx, id, time.Now())
	if err != nil || ok {
		t.Fatalf("second MarkOnboarded = %v, %v; want false, nil", ok, err)
	}
}

func TestOnboardingRepository_Create_RollsBackWithTx(t *testing.T) {
	pool, id := onboardingPool(t)
	ctx := context.Background()
	boom := errors.New("boom")
	err := NewTx(pool).WithinTx(ctx, func(r Repos) error {
		if _, err := r.Accounts.MarkOnboarded(ctx, id, time.Now()); err != nil {
			return err
		}
		if err := r.Onboarding.Create(ctx, sampleOnboarding(id)); err != nil {
			return err
		}
		return boom
	})
	if !errors.Is(err, boom) {
		t.Fatalf("WithinTx = %v; want boom", err)
	}
	acct, err := NewAccountRepository(pool).GetByID(ctx, id)
	if err != nil || acct.OnboardingCompletedAt != nil {
		t.Fatalf("completion survived the rollback: %v %v", acct, err)
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM account_onboarding WHERE account_id=$1`, id).Scan(&n); err != nil || n != 0 {
		t.Fatalf("answers survived the rollback: %d %v", n, err)
	}
}

func TestOnboardingRepository_Create_RejectsUnknownSource(t *testing.T) {
	pool, id := onboardingPool(t)
	o := sampleOnboarding(id)
	o.Source = "radio"
	if err := NewOnboardingRepository(pool).Create(context.Background(), o); err == nil {
		t.Fatal("unknown source stored; the CHECK constraint must reject it")
	}
}

func TestOnboardingRepository_Create_StoresAnswers(t *testing.T) {
	pool, id := onboardingPool(t)
	ctx := context.Background()
	if err := NewOnboardingRepository(pool).Create(ctx, sampleOnboarding(id)); err != nil {
		t.Fatal(err)
	}
	var persona, source, goal string
	var domains []string
	err := pool.QueryRow(ctx, `SELECT persona, source, domains, primary_goal FROM account_onboarding WHERE account_id=$1`, id).Scan(&persona, &source, &domains, &goal)
	if err != nil || persona != "freelancer" || source != "youtube" || goal != "smart_escrow" || len(domains) != 2 || domains[0] != "web3_blockchain" {
		t.Fatalf("stored %q %q %v %q, %v", persona, source, domains, goal, err)
	}
}
