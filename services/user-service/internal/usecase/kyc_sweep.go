package usecase

import (
	"context"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

const (
	// kycReviewWindow is how long documents may wait for a reviewer (ADR-033).
	kycReviewWindow = 30 * 24 * time.Hour
	kycSweepBatch   = 100
	kycSweepEvery   = time.Hour
)

// RunSweep keeps documents from outliving their purpose until ctx ends.
func (u *KYCUsecase) RunSweep(ctx context.Context) {
	ticker := time.NewTicker(kycSweepEvery)
	defer ticker.Stop()
	for {
		if err := u.Sweep(ctx); err != nil {
			log.Printf("kyc: sweep: %v", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

// Sweep rejects submissions nobody reviewed in time, retries image deletions
// that failed, and clears selfies of abandoned challenges. Every step is safe
// to repeat and to run from several replicas.
func (u *KYCUsecase) Sweep(ctx context.Context) error {
	overdue, err := u.kyc.ListOverdue(ctx, u.now().Add(-kycReviewWindow), kycSweepBatch)
	if err != nil {
		return fmt.Errorf("KYCUsecase.Sweep: %w", err)
	}
	for _, s := range overdue {
		if err := u.expire(ctx, s.ID); err != nil {
			return fmt.Errorf("KYCUsecase.Sweep: %w", err)
		}
	}

	undeleted, err := u.kyc.ListUndeleted(ctx, kycSweepBatch)
	if err != nil {
		return fmt.Errorf("KYCUsecase.Sweep: %w", err)
	}
	for i := range undeleted {
		if u.deleteImages(ctx, &undeleted[i]) {
			if err := u.kyc.MarkImagesDeleted(ctx, undeleted[i].ID, u.now()); err != nil {
				return fmt.Errorf("KYCUsecase.Sweep: %w", err)
			}
		}
	}

	stale, err := u.kyc.ListStaleChallenges(ctx, u.now(), kycSweepBatch)
	if err != nil {
		return fmt.Errorf("KYCUsecase.Sweep: %w", err)
	}
	for _, ch := range stale {
		// A used challenge's selfie now belongs to its submission.
		if ch.UsedAt == nil && ch.SelfieKey != "" {
			if err := u.store.Delete(ctx, ch.SelfieKey); err != nil {
				log.Printf("kyc: delete %s failed: %v", ch.SelfieKey, err)
				continue
			}
		}
		if err := u.kyc.DeleteChallenge(ctx, ch.ID); err != nil {
			return fmt.Errorf("KYCUsecase.Sweep: %w", err)
		}
	}
	return nil
}

func (u *KYCUsecase) expire(ctx context.Context, id uuid.UUID) error {
	decision := entity.KYCDecision{Status: entity.KYCSubRejected, RejectCode: entity.KYCRejectExpired, At: u.now()}
	return u.tx.WithinTx(ctx, func(r repository.Repos) error {
		s, err := r.KYC.SetReviewed(ctx, id, decision)
		if errors.Is(err, repository.ErrNotFound) {
			return nil // a reviewer decided in the meantime
		}
		if err != nil {
			return err
		}
		if err := r.Profiles.SetKYCStatus(ctx, s.ProfileID, entity.KYCRejected); err != nil {
			return err
		}
		return r.Outbox.Insert(ctx, "profile.kyc_reviewed", map[string]any{
			"account_id": s.ProfileID, "kyc_status": entity.KYCRejected, "at": u.now(),
		})
	})
}
