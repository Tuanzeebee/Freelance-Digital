package usecase

import (
	"context"
	"fmt"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// retentionBatch bounds the files one round handles per kind; the next round takes the rest.
const retentionBatch = 100

// RetentionResult is one retention round: what it removed and purged, or (dry run) what it would.
type RetentionResult struct {
	DryRun          bool
	Due             repository.RetentionDue
	Removed, Purged int
}

// Retention runs one round of delivery file retention (D13, docs/planning/delivery-milestone 06 §6).
// An unsubmitted delivery file goes PendingFileRetention after its scan (a never-completed one after
// completeWindow): objects removed, row soft-deleted. A delivered file's object goes DeliveryRetention
// after its contract closed: object_purged_at set, the row, hash, deliveries, reviews and chain stay, and a
// download answers 410 FILE_EXPIRED. Rows are locked with SKIP LOCKED and the objects are removed inside
// the transaction, so many pods share the work and a storage error rolls the batch back for the next round.
// A dry run (the default) only counts. A contract under a retention hold keeps its delivered files
// (ADR-062 G1, Tx.LockDeliveredDue).
func (u *AttachmentUsecase) Retention(ctx context.Context, now time.Time) (RetentionResult, error) {
	const op = "AttachmentUsecase.Retention"
	cleanBefore, pendingBefore := now.Add(-u.cfg.PendingFileRetention), now.Add(-completeWindow)
	closedBefore := now.Add(-u.cfg.DeliveryRetention)
	if u.cfg.RetentionDryRun {
		due, err := u.store.RetentionDue(ctx, cleanBefore, pendingBefore, closedBefore)
		if err != nil {
			return RetentionResult{}, fmt.Errorf(op+": %w", err)
		}
		return RetentionResult{DryRun: true, Due: due}, nil
	}
	var r RetentionResult
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		r = RetentionResult{}
		unsubmitted, err := tx.LockUnsubmittedDue(ctx, cleanBefore, pendingBefore, retentionBatch)
		if err != nil {
			return err
		}
		for i := range unsubmitted {
			a := &unsubmitted[i]
			if err := u.removeObjects(ctx, a); err != nil {
				return err
			}
			a.DeletedAt = ptr(now)
			if err := tx.SaveAttachment(ctx, a); err != nil {
				return err
			}
			r.Removed++
		}
		return nil
	})
	if err != nil {
		return RetentionResult{}, fmt.Errorf(op+": %w", err)
	}
	// Delivered files go one per transaction, so a retention hold placed meanwhile waits for at most one
	// file (ADR-062 G4, Tx.LockDeliveredDue).
	// ponytail: a busy contract ends the round early; the next round (RETENTION_INTERVAL) carries on.
	for range retentionBatch {
		var done bool
		err := u.store.InTx(ctx, func(tx *repository.Tx) error {
			a, err := tx.LockDeliveredDue(ctx, closedBefore)
			if err != nil || a == nil {
				done = a == nil
				return err
			}
			if err := u.removeObjects(ctx, a); err != nil {
				return err
			}
			return tx.MarkObjectPurged(ctx, a.ID, now)
		})
		if err != nil {
			return RetentionResult{}, fmt.Errorf(op+": %w", err)
		}
		if done {
			break
		}
		r.Purged++
	}
	return r, nil
}

// removeObjects removes every object a delivery file may have: the staging upload, the sealed copy and
// the moderation copy of an image. Removing a missing object is no error.
func (u *AttachmentUsecase) removeObjects(ctx context.Context, a *entity.Attachment) error {
	objects := [][2]string{{u.cfg.StagingBucket, a.StorageKey}, {u.cfg.AttachBucket, a.StorageKey}}
	if a.Moderation != "" {
		objects = append(objects, [2]string{u.cfg.StagingBucket, moderationKey(a.ID)})
	}
	for _, o := range objects {
		if err := u.blob.Remove(ctx, o[0], o[1]); err != nil {
			return err
		}
	}
	return nil
}
