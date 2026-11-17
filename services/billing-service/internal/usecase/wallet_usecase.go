package usecase

import (
	"context"
	"fmt"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/repository"
)

// WalletUsecase runs the monthly Free credit rollover (D5, D6: no carry-over).
type WalletUsecase struct {
	store *repository.Store
}

// NewWalletUsecase returns a WalletUsecase.
func NewWalletUsecase(store *repository.Store) *WalletUsecase {
	return &WalletUsecase{store: store}
}

const rolloverBatch = 100

// Rollover starts a new Free period for every wallet whose period ended and whose account has no
// live subscription: the unspent balance expires, the Free grant is credited, held credits stay.
// The new period stays anchored to the signup day; a wallet several periods late catches up to the
// period containing now with a single grant. Returns how many wallets rolled over.
func (u *WalletUsecase) Rollover(ctx context.Context, now time.Time) (int, error) {
	total := 0
	for {
		n := 0
		err := u.store.InTx(ctx, func(tx *repository.Tx) error {
			due, err := tx.DueFreeWallets(ctx, now, rolloverBatch)
			if err != nil {
				return err
			}
			if len(due) == 0 {
				return nil
			}
			free, err := tx.Plan(ctx, entity.PlanFree)
			if err != nil {
				return err
			}
			for _, w := range due {
				if err := rollOne(ctx, tx, w, free, now); err != nil {
					return err
				}
			}
			n = len(due)
			return nil
		})
		if err != nil {
			return total, fmt.Errorf("WalletUsecase.Rollover: %w", err)
		}
		total += n
		if n < rolloverBatch {
			return total, nil
		}
	}
}

func rollOne(ctx context.Context, tx *repository.Tx, w entity.Wallet, plan entity.Plan, now time.Time) error {
	if w.Balance > 0 {
		if err := tx.InsertCreditTx(ctx, w.AccountID, "expire", -w.Balance, nil, "period_end"); err != nil {
			return err
		}
	}
	start := w.PeriodEnd
	for !start.AddDate(0, 0, plan.PeriodDays).After(now) {
		start = start.AddDate(0, 0, plan.PeriodDays)
	}
	if err := tx.ResetWallet(ctx, w.AccountID, plan.PeriodCredits, start, start.AddDate(0, 0, plan.PeriodDays)); err != nil {
		return err
	}
	return tx.InsertCreditTx(ctx, w.AccountID, "grant", plan.PeriodCredits, nil, "free_monthly")
}
