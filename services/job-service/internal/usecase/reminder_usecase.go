package usecase

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// ReminderUsecase is the reminder round (plan 2026-10-22-dot3-phan-c, Q5, Q6, Q10): main.go runs it
// every REMINDER_INTERVAL, like the anchor round. Any number of pods may run it at once.
type ReminderUsecase struct {
	store *repository.Store
	tm    ReminderTimings
	now   func() time.Time
}

// NewReminderUsecase returns the round with the given delays.
func NewReminderUsecase(store *repository.Store, tm ReminderTimings) *ReminderUsecase {
	return &ReminderUsecase{store: store, tm: tm, now: func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }}
}

// Run reads every signed contract without locks, and for each that is due a reminder writes it under
// the job and contract locks after reading the contract again. It returns how many reminders it sent; a
// failing contract does not stop the others, its error comes back joined with the rest.
// ponytail: every round re-reads every signed contract, and re-opens a transaction for an overdue
// milestone that is done on the board (dueReminders cannot know without the board); fine for
// thousands of contracts, keep a "skipped" mark if that ever shows up in the database load.
func (u *ReminderUsecase) Run(ctx context.Context) (int, error) {
	facts, err := u.store.SignedReminderFacts(ctx, timelineActions, nil, paymentTemplates())
	if err != nil {
		return 0, fmt.Errorf("ReminderUsecase.Run: %w", err)
	}
	now := u.now()
	sent := 0
	var errs []error
	for i := range facts {
		if ctx.Err() != nil {
			break
		}
		if len(dueReminders(&facts[i], nil, now, u.tm)) == 0 {
			continue
		}
		n, err := u.remind(ctx, facts[i].Contract)
		if err != nil {
			errs = append(errs, fmt.Errorf("contract %s: %w", facts[i].Contract.ID, err))
		}
		sent += n
	}
	if err := errors.Join(errs...); err != nil {
		return sent, fmt.Errorf("ReminderUsecase.Run: %w", err)
	}
	return sent, nil
}

// remind sends what c is due, deciding again under the job and contract locks (the order of every
// contract write), so a response or another pod's round committed meanwhile is seen.
func (u *ReminderUsecase) remind(ctx context.Context, c0 *entity.Contract) (int, error) {
	sent := 0
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		sent = 0
		j, err := lockJob(ctx, tx, c0.JobID)
		if err != nil {
			return err
		}
		c, err := tx.LockContract(ctx, c0.ID)
		if err != nil {
			return err
		}
		// an ended contract is only reminded of payments, and only on a template with a payment deadline
		if c.Status != contractSigned && ((c.Status != contractCompleted && c.Status != contractTerminated) ||
			templateCaps[c.Template].PaymentDueDays == 0) {
			return nil
		}
		f, err := tx.ReminderFactsFor(ctx, c, j.Title, timelineActions)
		if err != nil {
			return err
		}
		now := u.now()
		due := dueReminders(f, nil, now, u.tm)
		if hasMilestoneReminder(due) {
			done, err := u.doneOnBoard(ctx, tx, c.ID, f.Milestones, now)
			if err != nil {
				return err
			}
			due = dueReminders(f, done, now, u.tm)
		}
		for _, d := range due {
			ok, err := tx.InsertReminder(ctx, &entity.ContractReminder{ID: uuid.New(), ContractID: c.ID, Kind: d.Kind,
				Level: d.Level, MilestoneSeq: d.MilestoneSeq, Anchor: d.Anchor, At: now})
			if err != nil {
				return err
			}
			if !ok {
				continue
			}
			key, ev := TopicContractReminder, contractEvent(c, j.Title, c.FreelancerID)
			switch {
			case d.Level > 1:
				key, ev = TopicContractOverdue, contractEvent(c, j.Title, c.ClientID, c.FreelancerID)
			case d.Kind == reminderReviewDueSoon || d.Kind == reminderPaymentDueSoon: // the client decides (D3) or pays (G13)
				ev = contractEvent(c, j.Title, c.ClientID)
			}
			ev.Reminder, ev.Level, ev.MilestoneSeq = d.Kind, d.Level, d.MilestoneSeq
			if err := enqueueJobEvent(ctx, tx, key, ev); err != nil {
				return err
			}
			sent++
		}
		return nil
	})
	if err != nil {
		return 0, fmt.Errorf("ReminderUsecase.remind: %w", err)
	}
	return sent, nil
}

// doneOnBoard reads the contract's board in tx and returns its milestones done there.
func (u *ReminderUsecase) doneOnBoard(ctx context.Context, tx *repository.Tx, contractID uuid.UUID, ms []entity.Milestone, now time.Time) (map[int]bool, error) {
	if _, err := tx.Board(ctx, contractID); errors.Is(err, repository.ErrNotFound) {
		return map[int]bool{}, nil
	} else if err != nil {
		return nil, err
	}
	cols, err := tx.BoardColumns(ctx, contractID)
	if err != nil {
		return nil, err
	}
	cards, err := tx.BoardCards(ctx, contractID)
	if err != nil {
		return nil, err
	}
	items, err := tx.ChecklistItems(ctx, contractID)
	if err != nil {
		return nil, err
	}
	return doneMilestoneSeqs(MilestoneSummaries(cols, cards, items, ms, now)), nil
}
