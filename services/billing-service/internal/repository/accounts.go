package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

// ErrNotFound is returned when a looked-up row does not exist.
var ErrNotFound = errors.New("not found")

const planCols = `code, price_vnd, intro_price_vnd, period_days, project_limit, overflow_grace_days,
	kyc_bonus_slots, profile_bonus_slots, period_credits, COALESCE(stripe_price_id, '')`

func scanPlan(r pgx.Row) (entity.Plan, error) {
	var p entity.Plan
	err := r.Scan(&p.Code, &p.PriceVND, &p.IntroPriceVND, &p.PeriodDays, &p.ProjectLimit, &p.OverflowGraceDays,
		&p.KYCBonusSlots, &p.ProfileBonusSlots, &p.PeriodCredits, &p.StripePriceID)
	return p, err
}

// Plan reads one plan.
func (t *Tx) Plan(ctx context.Context, code string) (entity.Plan, error) {
	p, err := scanPlan(t.tx.QueryRow(ctx, `SELECT `+planCols+` FROM billing.plans WHERE code = $1`, code))
	if errors.Is(err, pgx.ErrNoRows) {
		return p, fmt.Errorf("Tx.Plan %s: %w", code, ErrNotFound)
	}
	if err != nil {
		return p, fmt.Errorf("Tx.Plan: %w", err)
	}
	return p, nil
}

// InsertAccount creates the account row if it is missing and reports whether it did.
func (t *Tx) InsertAccount(ctx context.Context, id uuid.UUID, at time.Time) (bool, error) {
	tag, err := t.tx.Exec(ctx, `INSERT INTO billing.accounts (account_id, created_at, updated_at)
		VALUES ($1, $2, $2) ON CONFLICT (account_id) DO NOTHING`, id, at)
	if err != nil {
		return false, fmt.Errorf("Tx.InsertAccount: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// LockAccount reads an account FOR NO KEY UPDATE, serialising every change of its plan, limits and
// wallet. NO KEY: rows referencing the account (credit_transactions, …) still pass their FK check,
// so a rollover holding the wallet cannot deadlock with a payment holding the account.
func (t *Tx) LockAccount(ctx context.Context, id uuid.UUID) (entity.Account, error) {
	a := entity.Account{ID: id}
	var stripe *string
	err := t.tx.QueryRow(ctx, `SELECT kyc_verified, profile_complete, intro_used_at, stripe_customer_id
		FROM billing.accounts WHERE account_id = $1 FOR NO KEY UPDATE`, id).Scan(&a.KYCVerified, &a.ProfileComplete, &a.IntroUsedAt, &stripe)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, fmt.Errorf("Tx.LockAccount: %w", ErrNotFound)
	}
	if err != nil {
		return a, fmt.Errorf("Tx.LockAccount: %w", err)
	}
	if stripe != nil {
		a.StripeCustomerID = *stripe
	}
	return a, nil
}

// SetAccountFlag sets kyc_verified or profile_complete and reports whether the value changed.
func (t *Tx) SetAccountFlag(ctx context.Context, id uuid.UUID, flag string, v bool, at time.Time) (bool, error) {
	var col string
	switch flag {
	case "kyc_verified", "profile_complete":
		col = flag // whitelisted identifier, never user input
	default:
		return false, fmt.Errorf("Tx.SetAccountFlag: unknown flag %q", flag)
	}
	tag, err := t.tx.Exec(ctx, `UPDATE billing.accounts SET `+col+` = $2, updated_at = $3
		WHERE account_id = $1 AND `+col+` <> $2`, id, v, at)
	if err != nil {
		return false, fmt.Errorf("Tx.SetAccountFlag: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// LivePlanCode is the plan of the account's active or grace subscription, or free.
func (t *Tx) LivePlanCode(ctx context.Context, id uuid.UUID) (string, error) {
	var code string
	err := t.tx.QueryRow(ctx, `SELECT plan_code FROM billing.subscriptions
		WHERE account_id = $1 AND status IN ('active','grace')`, id).Scan(&code)
	if errors.Is(err, pgx.ErrNoRows) {
		return entity.PlanFree, nil
	}
	if err != nil {
		return "", fmt.Errorf("Tx.LivePlanCode: %w", err)
	}
	return code, nil
}

// NextEntitlementVersion draws the next billing.entitlement.changed version.
func (t *Tx) NextEntitlementVersion(ctx context.Context) (int64, error) {
	var v int64
	if err := t.tx.QueryRow(ctx, `SELECT nextval('billing.entitlement_version_seq')`).Scan(&v); err != nil {
		return 0, fmt.Errorf("Tx.NextEntitlementVersion: %w", err)
	}
	return v, nil
}
