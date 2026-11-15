package usecase

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// TopicEntitlementChanged tells asset- and job-service an account's plan limits (ADR-048 §7).
const TopicEntitlementChanged = "billing.entitlement.changed"

// AccountUsecase keeps billing's account projection in step with user-service events.
type AccountUsecase struct {
	store *repository.Store
	now   func() time.Time
}

// NewAccountUsecase returns an AccountUsecase; now is the clock (time.Now in production).
func NewAccountUsecase(store *repository.Store, now func() time.Time) *AccountUsecase {
	return &AccountUsecase{store: store, now: now}
}

// accountEvent is the part of user-service's account events billing reads.
type accountEvent struct {
	AccountID uuid.UUID  `json:"account_id"`
	At        *time.Time `json:"at"`
	KYCStatus string     `json:"kyc_status"`
	Complete  *bool      `json:"complete"`
}

func decodeAccountEvent(body []byte) (accountEvent, error) {
	var e accountEvent
	if err := json.Unmarshal(body, &e); err != nil {
		return e, fmt.Errorf("decode account event: %v: %w", err, queue.ErrPermanent)
	}
	if e.AccountID == uuid.Nil {
		return e, fmt.Errorf("account event without account_id: %w", queue.ErrPermanent)
	}
	return e, nil
}

// HandleRegistered creates the account and its Free wallet (auth.account.registered). Idempotent.
func (u *AccountUsecase) HandleRegistered(ctx context.Context, body []byte) error {
	e, err := decodeAccountEvent(body)
	if err != nil {
		return fmt.Errorf("AccountUsecase.HandleRegistered: %w", err)
	}
	at := u.now().UTC()
	if e.At != nil && !e.At.IsZero() {
		at = e.At.UTC()
	}
	if err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		_, err := ensureAccount(ctx, tx, e.AccountID, at)
		return err
	}); err != nil {
		return fmt.Errorf("AccountUsecase.HandleRegistered: %w", err)
	}
	return nil
}

// HandleKYCReviewed adds or removes the KYC bonus slots (profile.kyc_reviewed).
func (u *AccountUsecase) HandleKYCReviewed(ctx context.Context, body []byte) error {
	e, err := decodeAccountEvent(body)
	if err != nil {
		return fmt.Errorf("AccountUsecase.HandleKYCReviewed: %w", err)
	}
	if err := u.setFlag(ctx, e.AccountID, "kyc_verified", e.KYCStatus == "verified"); err != nil {
		return fmt.Errorf("AccountUsecase.HandleKYCReviewed: %w", err)
	}
	return nil
}

// HandleProfileCompleteness adds or removes the profile bonus slot (profile.completeness, D8).
func (u *AccountUsecase) HandleProfileCompleteness(ctx context.Context, body []byte) error {
	e, err := decodeAccountEvent(body)
	if err != nil {
		return fmt.Errorf("AccountUsecase.HandleProfileCompleteness: %w", err)
	}
	if e.Complete == nil {
		return fmt.Errorf("AccountUsecase.HandleProfileCompleteness: missing complete: %w", queue.ErrPermanent)
	}
	if err := u.setFlag(ctx, e.AccountID, "profile_complete", *e.Complete); err != nil {
		return fmt.Errorf("AccountUsecase.HandleProfileCompleteness: %w", err)
	}
	return nil
}

func (u *AccountUsecase) setFlag(ctx context.Context, id uuid.UUID, flag string, v bool) error {
	now := u.now().UTC()
	return u.store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := ensureAccount(ctx, tx, id, now); err != nil {
			return err
		}
		if _, err := tx.LockAccount(ctx, id); err != nil {
			return err
		}
		changed, err := tx.SetAccountFlag(ctx, id, flag, v, now)
		if err != nil || !changed {
			return err
		}
		return publishEntitlement(ctx, tx, id)
	})
}

// ensureAccount creates the account and its Free wallet (50 credits, a 30-day period from at) when
// missing, publishing the first entitlement. Accounts older than billing-service never sent
// auth.account.registered, so every entry point calls this (ADR-048 Part A ruling).
func ensureAccount(ctx context.Context, tx *repository.Tx, id uuid.UUID, at time.Time) (bool, error) {
	created, err := tx.InsertAccount(ctx, id, at)
	if err != nil || !created {
		return false, err
	}
	free, err := tx.Plan(ctx, entity.PlanFree)
	if err != nil {
		return false, err
	}
	if err := tx.InsertWallet(ctx, entity.Wallet{AccountID: id, Balance: free.PeriodCredits, PeriodGranted: free.PeriodCredits,
		PeriodStart: at, PeriodEnd: at.AddDate(0, 0, free.PeriodDays)}); err != nil {
		return false, err
	}
	if err := tx.InsertCreditTx(ctx, id, "grant", free.PeriodCredits, nil, "free_monthly"); err != nil {
		return false, err
	}
	return true, publishEntitlement(ctx, tx, id)
}

// entitlementEvent is the payload of billing.entitlement.changed. ProjectLimit nil = unlimited.
type entitlementEvent struct {
	AccountID         uuid.UUID `json:"account_id"`
	Plan              string    `json:"plan"`
	ProjectLimit      *int      `json:"project_limit"`
	OverflowGraceDays int       `json:"overflow_grace_days"`
	Version           int64     `json:"version"`
}

// publishEntitlement writes the account's current plan limits to the outbox. The caller holds the
// account row lock or has just created the account, so versions follow the order of changes.
func publishEntitlement(ctx context.Context, tx *repository.Tx, id uuid.UUID) error {
	acct, err := tx.LockAccount(ctx, id)
	if err != nil {
		return err
	}
	code, err := tx.LivePlanCode(ctx, id)
	if err != nil {
		return err
	}
	plan, err := tx.Plan(ctx, code)
	if err != nil {
		return err
	}
	v, err := tx.NextEntitlementVersion(ctx)
	if err != nil {
		return err
	}
	payload, err := json.Marshal(entitlementEvent{AccountID: id, Plan: code, ProjectLimit: EffectiveLimit(plan, acct),
		OverflowGraceDays: plan.OverflowGraceDays, Version: v})
	if err != nil {
		return fmt.Errorf("publishEntitlement: %w", err)
	}
	return tx.Enqueue(ctx, queue.ExchangePlatformEvents, TopicEntitlementChanged, payload)
}
