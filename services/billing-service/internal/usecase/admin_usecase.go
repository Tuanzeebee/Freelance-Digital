package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// Errors of the admin writes (docs/superpowers/specs/2026-11-15-billing-admin-design.md §3.2).
var (
	ErrSelf          = errors.New("an admin cannot act on their own account")
	ErrStripeManaged = errors.New("plan is billed by Stripe")
	ErrPlanConflict  = errors.New("account has another live plan")
)

// Limits of the admin writes.
const (
	MaxGrantDays    = 365
	MaxCreditAdjust = 10000
	maxReason       = 500
)

// AdminUsecase is what Prova Admin changes in billing. Every write takes the admin's reason and
// leaves one billing.admin_audit row in the same transaction.
type AdminUsecase struct {
	store    *repository.Store
	now      func() time.Time
	subs     *SubscriptionUsecase
	accounts *AccountUsecase
}

// NewAdminUsecase returns an AdminUsecase.
func NewAdminUsecase(store *repository.Store, now func() time.Time, subs *SubscriptionUsecase, accounts *AccountUsecase) *AdminUsecase {
	return &AdminUsecase{store: store, now: now, subs: subs, accounts: accounts}
}

func checkReason(reason string) (string, error) {
	reason = strings.TrimSpace(reason)
	if reason == "" || utf8.RuneCountInString(reason) > maxReason {
		return "", fmt.Errorf("%w: reason is required (max %d)", ErrValidation, maxReason)
	}
	return reason, nil
}

// checkTarget refuses an empty reason and writes on the admin's own account.
func checkTarget(admin, acct uuid.UUID, reason string) (string, error) {
	if admin == acct {
		return "", ErrSelf
	}
	return checkReason(reason)
}

func audit(ctx context.Context, tx *repository.Tx, e entity.AuditEntry, before, after any) error {
	var err error
	if before != nil {
		if e.Before, err = json.Marshal(before); err != nil {
			return fmt.Errorf("audit: %w", err)
		}
	}
	if after != nil {
		if e.After, err = json.Marshal(after); err != nil {
			return fmt.Errorf("audit: %w", err)
		}
	}
	return tx.InsertAudit(ctx, e)
}

// Me is the account's billing state as the account itself sees it.
func (u *AdminUsecase) Me(ctx context.Context, acct uuid.UUID) (Me, error) {
	return u.accounts.Me(ctx, acct)
}

// Grant gives plan for days without an invoice, or extends the same live plan by days (§3.3).
// A plan Stripe bills, or another live plan, is refused: changing them would desync the payer.
func (u *AdminUsecase) Grant(ctx context.Context, admin, acct uuid.UUID, plan string, days int, reason string) error {
	reason, err := checkTarget(admin, acct, reason)
	if err != nil {
		return fmt.Errorf("AdminUsecase.Grant: %w", err)
	}
	if (plan != entity.PlanPlus && plan != entity.PlanPro) || days < 1 || days > MaxGrantDays {
		return fmt.Errorf("AdminUsecase.Grant: plan plus|pro, days 1-%d: %w", MaxGrantDays, ErrValidation)
	}
	now := u.now().UTC().Truncate(time.Microsecond)
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := ensureAccount(ctx, tx, acct, now); err != nil {
			return err
		}
		if _, err := tx.LockAccount(ctx, acct); err != nil {
			return err
		}
		live, err := tx.LockLiveSubscription(ctx, acct)
		if err != nil {
			return err
		}
		p, err := tx.Plan(ctx, plan)
		if err != nil {
			return err
		}
		entry := entity.AuditEntry{AdminID: admin, AccountID: &acct, Target: plan, Reason: reason}
		hist := repository.SubTx{AccountID: &acct, PlanTo: plan, Actor: "admin", Note: reason}
		switch {
		case live == nil:
			id, end := uuid.New(), now.AddDate(0, 0, days)
			if err := tx.InsertSubscription(ctx, entity.Subscription{ID: id, AccountID: acct, PlanCode: plan,
				Rail: entity.RailManual, CurrentPeriodStart: now, CurrentPeriodEnd: end}); err != nil {
				return err
			}
			if err := resetWallet(ctx, tx, acct, p, now, end); err != nil {
				return err
			}
			hist.SubscriptionID, hist.Kind, hist.PlanFrom = &id, "activated", entity.PlanFree
			if _, err := tx.InsertSubTx(ctx, hist); err != nil {
				return err
			}
			if err := enqueue(ctx, tx, TopicSubscriptionActivated, map[string]any{"account_id": acct, "plan": plan,
				"kind": "activated", "period_end": end}); err != nil {
				return err
			}
			if err := publishEntitlement(ctx, tx, acct); err != nil {
				return err
			}
			entry.Action = "grant_plan"
			return audit(ctx, tx, entry, nil, map[string]any{"plan": plan, "days": days, "period_end": end})
		case live.Rail == entity.RailStripe && live.StripeSubscriptionID != "":
			return ErrStripeManaged
		case live.PlanCode != plan:
			return ErrPlanConflict
		}
		end := live.CurrentPeriodEnd.AddDate(0, 0, days)
		if !end.After(now) {
			return fmt.Errorf("%w: the extended period would already be over", ErrValidation)
		}
		if err := tx.ExtendPeriod(ctx, live.ID, end); err != nil {
			return err
		}
		hist.SubscriptionID, hist.Kind, hist.PlanFrom = &live.ID, "renewed", plan
		if _, err := tx.InsertSubTx(ctx, hist); err != nil {
			return err
		}
		entry.Action = "extend_plan"
		return audit(ctx, tx, entry, map[string]any{"status": live.Status, "period_end": live.CurrentPeriodEnd},
			map[string]any{"status": entity.SubActive, "period_end": end, "days": days})
	})
	if err != nil {
		return fmt.Errorf("AdminUsecase.Grant: %w", err)
	}
	return nil
}

// AdjustCredits adds amount (negative takes) to the spendable balance; held credits are never taken.
// The ledger reason is the admin's reason: the account sees it in its credit history.
func (u *AdminUsecase) AdjustCredits(ctx context.Context, admin, acct uuid.UUID, amount int, reason string) error {
	reason, err := checkTarget(admin, acct, reason)
	if err != nil {
		return fmt.Errorf("AdminUsecase.AdjustCredits: %w", err)
	}
	if amount == 0 || amount > MaxCreditAdjust || amount < -MaxCreditAdjust {
		return fmt.Errorf("AdminUsecase.AdjustCredits: amount ±1-%d: %w", MaxCreditAdjust, ErrValidation)
	}
	now := u.now().UTC()
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := ensureAccount(ctx, tx, acct, now); err != nil {
			return err
		}
		if _, err := tx.LockAccount(ctx, acct); err != nil {
			return err
		}
		w, err := tx.LockWallet(ctx, acct)
		if err != nil {
			return err
		}
		if w.Balance+amount < 0 {
			return ErrInsufficientCredits
		}
		if err := tx.AdjustBalance(ctx, acct, amount); err != nil {
			return err
		}
		if err := tx.InsertCreditTx(ctx, acct, "adjust", amount, nil, reason); err != nil {
			return err
		}
		return audit(ctx, tx, entity.AuditEntry{AdminID: admin, Action: "adjust_credits", AccountID: &acct, Reason: reason},
			map[string]any{"balance": w.Balance}, map[string]any{"balance": w.Balance + amount, "amount": amount})
	})
	if err != nil {
		return fmt.Errorf("AdminUsecase.AdjustCredits: %w", err)
	}
	return nil
}

// RenewOff turns renewal off for the account's live plan, as the account itself can (Stripe:
// cancel at period end).
func (u *AdminUsecase) RenewOff(ctx context.Context, admin, acct uuid.UUID, reason string) error {
	reason, err := checkTarget(admin, acct, reason)
	if err != nil {
		return fmt.Errorf("AdminUsecase.RenewOff: %w", err)
	}
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		if err := u.subs.setRenew(ctx, tx, acct, false, "admin", reason); err != nil {
			return err
		}
		return audit(ctx, tx, entity.AuditEntry{AdminID: admin, Action: "renew_off", AccountID: &acct, Reason: reason}, nil, nil)
	})
	if err != nil {
		return fmt.Errorf("AdminUsecase.RenewOff: %w", err)
	}
	return nil
}

// AdminPlans is the plan configuration screen: every plan and AI action, how many accounts are on
// each plan, and the latest configuration changes.
type AdminPlans struct {
	Plans     []entity.Plan       `json:"plans"`
	AIActions []entity.AIAction   `json:"ai_actions"`
	Accounts  map[string]int      `json:"accounts"`
	Audit     []entity.AuditEntry `json:"audit"`
}

// Plans reads the plan configuration.
func (u *AdminUsecase) Plans(ctx context.Context) (AdminPlans, error) {
	var out AdminPlans
	var err error
	if out.Plans, err = u.store.Plans(ctx); err != nil {
		return out, fmt.Errorf("AdminUsecase.Plans: %w", err)
	}
	if out.AIActions, err = u.store.AllAIActions(ctx); err != nil {
		return out, fmt.Errorf("AdminUsecase.Plans: %w", err)
	}
	if out.Accounts, err = u.store.PlanAccountCounts(ctx); err != nil {
		return out, fmt.Errorf("AdminUsecase.Plans: %w", err)
	}
	if out.Audit, err = u.store.RecentConfigAudit(ctx, 50); err != nil {
		return out, fmt.Errorf("AdminUsecase.Plans: %w", err)
	}
	return out, nil
}

// PlanInput is what an admin may change on a plan. ProjectLimit nil is unlimited.
type PlanInput struct {
	PriceVND      int64  `json:"price_vnd"`
	IntroPriceVND *int64 `json:"intro_price_vnd"`
	ProjectLimit  *int   `json:"project_limit"`
	PeriodCredits int    `json:"period_credits"`
}

func (in PlanInput) validate(code string) error {
	free := code == entity.PlanFree
	switch {
	case free && (in.PriceVND != 0 || in.IntroPriceVND != nil):
		return fmt.Errorf("%w: the free plan has no price", ErrValidation)
	case !free && in.PriceVND <= 0:
		return fmt.Errorf("%w: price_vnd must be > 0", ErrValidation)
	case in.IntroPriceVND != nil && (code != entity.PlanPlus || *in.IntroPriceVND <= 0 || *in.IntroPriceVND >= in.PriceVND):
		return fmt.Errorf("%w: intro_price_vnd only on plus, between 0 and the price", ErrValidation)
	case in.ProjectLimit != nil && *in.ProjectLimit <= 0:
		return fmt.Errorf("%w: project_limit must be > 0 or null", ErrValidation)
	case in.PeriodCredits < 0:
		return fmt.Errorf("%w: period_credits must be >= 0", ErrValidation)
	}
	return nil
}

func sameLimit(a, b *int) bool { return (a == nil) == (b == nil) && (a == nil || *a == *b) }

// UpdatePlan changes a plan's price, intro price, project limit and credits per period (§3.5).
// A new price applies to invoices opened from now on. A new project limit is sent again to every
// account on the plan; it returns how many accounts that was.
func (u *AdminUsecase) UpdatePlan(ctx context.Context, admin uuid.UUID, code string, in PlanInput, reason string) (entity.Plan, int, error) {
	reason, err := checkReason(reason)
	if err != nil {
		return entity.Plan{}, 0, fmt.Errorf("AdminUsecase.UpdatePlan: %w", err)
	}
	if err := in.validate(code); err != nil {
		return entity.Plan{}, 0, fmt.Errorf("AdminUsecase.UpdatePlan: %w", err)
	}
	var after entity.Plan
	republished := 0
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		before, err := tx.LockPlan(ctx, code)
		if err != nil {
			return err
		}
		after = before
		after.PriceVND, after.IntroPriceVND, after.ProjectLimit, after.PeriodCredits =
			in.PriceVND, in.IntroPriceVND, in.ProjectLimit, in.PeriodCredits
		if err := tx.UpdatePlan(ctx, after); err != nil {
			return err
		}
		if !sameLimit(before.ProjectLimit, after.ProjectLimit) {
			// ponytail: one transaction for every account on the plan; batch it once that gets long.
			ids, err := tx.PlanAccounts(ctx, code)
			if err != nil {
				return err
			}
			for _, id := range ids {
				if err := publishEntitlement(ctx, tx, id); err != nil {
					return err
				}
			}
			republished = len(ids)
		}
		return audit(ctx, tx, entity.AuditEntry{AdminID: admin, Action: "update_plan", Target: code, Reason: reason},
			before, after)
	})
	if err != nil {
		return entity.Plan{}, 0, fmt.Errorf("AdminUsecase.UpdatePlan: %w", err)
	}
	return after, republished, nil
}

// AIActionInput is what an admin may change on an AI action.
type AIActionInput struct {
	ShortCost          int  `json:"short_cost"`
	LongCost           int  `json:"long_cost"`
	LongThresholdChars int  `json:"long_threshold_chars"`
	MaxInputChars      int  `json:"max_input_chars"`
	Enabled            bool `json:"enabled"`
}

// UpdateAIAction changes an AI action's credit prices, length threshold, input cap and switch.
// Quotes read the table every time, so it applies at once; runs already held keep their price.
func (u *AdminUsecase) UpdateAIAction(ctx context.Context, admin uuid.UUID, code string, in AIActionInput, reason string) error {
	reason, err := checkReason(reason)
	if err != nil {
		return fmt.Errorf("AdminUsecase.UpdateAIAction: %w", err)
	}
	if in.ShortCost <= 0 || in.LongCost < in.ShortCost || in.LongThresholdChars <= 0 || in.MaxInputChars < in.LongThresholdChars {
		return fmt.Errorf("AdminUsecase.UpdateAIAction: 0 < short <= long, 0 < threshold <= max input: %w", ErrValidation)
	}
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		before, err := tx.LockAIAction(ctx, code)
		if err != nil {
			return err
		}
		after := entity.AIAction{Code: code, ShortCost: in.ShortCost, LongCost: in.LongCost,
			LongThresholdChars: in.LongThresholdChars, MaxInputChars: in.MaxInputChars, Enabled: in.Enabled}
		if err := tx.UpdateAIAction(ctx, after); err != nil {
			return err
		}
		return audit(ctx, tx, entity.AuditEntry{AdminID: admin, Action: "update_ai_action", Target: code, Reason: reason},
			before, after)
	})
	if err != nil {
		return fmt.Errorf("AdminUsecase.UpdateAIAction: %w", err)
	}
	return nil
}
