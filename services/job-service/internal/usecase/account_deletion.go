package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// TopicAccountDeletionRequested is published by user-service when a user asks to delete their
// account (ADR-055).
const TopicAccountDeletionRequested = "auth.account.deletion_requested"

const closeReasonAccountDeletion = "account_deletion"

// OnAccountDeletion closes the client's open jobs and tells their applicants. A job with a live
// contract stays as it is: that work is settled through the contract. Repeating it changes nothing.
func (u *JobUsecase) OnAccountDeletion(ctx context.Context, body []byte) error {
	var e struct {
		AccountID uuid.UUID `json:"account_id"`
	}
	if err := json.Unmarshal(body, &e); err != nil || e.AccountID == uuid.Nil {
		return nil // unusable: acknowledged and dropped
	}
	ids, err := u.store.OpenJobIDsOfClient(ctx, e.AccountID)
	if err != nil {
		return fmt.Errorf("JobUsecase.OnAccountDeletion: %w", err)
	}
	for _, id := range ids {
		if err := u.closeForDeletion(ctx, id, e.AccountID); err != nil {
			return fmt.Errorf("JobUsecase.OnAccountDeletion: %w", err)
		}
	}
	return nil
}

func (u *JobUsecase) closeForDeletion(ctx context.Context, id, client uuid.UUID) error {
	return u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, id)
		if errors.Is(err, ErrNotFound) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("lock job: %w", err)
		}
		if j.ClientID != client || j.Status != statusOpen {
			return nil
		}
		_, err = tx.LiveContractForJob(ctx, id)
		if err == nil {
			return nil // a live contract, so the job stays open
		}
		if !errors.Is(err, repository.ErrNotFound) {
			return fmt.Errorf("live contract: %w", err)
		}
		now := u.now()
		j.Status, j.CloseReason, j.ClosedAt, j.UpdatedAt = statusClosed, closeReasonAccountDeletion, ptr(now), now
		if err := tx.SaveJob(ctx, j); err != nil {
			return fmt.Errorf("save job: %w", err)
		}
		applicants, err := tx.SubmittedFreelancerIDs(ctx, id)
		if err != nil {
			return fmt.Errorf("applicants: %w", err)
		}
		return enqueueJobEvent(ctx, tx, TopicJobClosed, closedEvent(j, closedByOwner, "", applicants))
	})
}
