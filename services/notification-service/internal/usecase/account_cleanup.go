package usecase

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/google/uuid"
)

// Account deletion events from user-service (ADR-055).
const (
	TopicAccountDeletionRequested = "auth.account.deletion_requested"
	TopicAccountDeleted           = "auth.account.deleted"
)

// AccountCleanupStore is what these events change.
type AccountCleanupStore interface {
	DeleteAccountDevices(ctx context.Context, account uuid.UUID) error
	AccountAttachmentKeys(ctx context.Context, account uuid.UUID) ([]string, error)
	EraseAccountChat(ctx context.Context, account uuid.UUID) error
}

// WithAccountCleanup enables the account deletion events. blob is nil when attachments are off.
func (u *NotificationUsecase) WithAccountCleanup(store AccountCleanupStore, blob AttachmentBlob, buckets ...string) *NotificationUsecase {
	u.cleanup, u.cleanupBlob, u.cleanupBuckets = store, blob, buckets
	return u
}

func isAccountEvent(routingKey string) bool {
	return routingKey == TopicAccountDeletionRequested || routingKey == TopicAccountDeleted
}

// applyAccountEvent is safe to repeat: files are removed before the rows that name them, so a
// failure is retried with the keys still known.
func (u *NotificationUsecase) applyAccountEvent(ctx context.Context, routingKey string, payload []byte) error {
	var e struct {
		AccountID uuid.UUID `json:"account_id"`
	}
	if err := json.Unmarshal(payload, &e); err != nil || e.AccountID == uuid.Nil || u.cleanup == nil {
		return fmt.Errorf("usecase.applyAccountEvent %s: %w", routingKey, ErrPermanent)
	}
	if routingKey == TopicAccountDeletionRequested {
		if err := u.cleanup.DeleteAccountDevices(ctx, e.AccountID); err != nil {
			return fmt.Errorf("usecase.applyAccountEvent: %w", err)
		}
		return nil
	}
	keys, err := u.cleanup.AccountAttachmentKeys(ctx, e.AccountID)
	if err != nil {
		return fmt.Errorf("usecase.applyAccountEvent: %w", err)
	}
	if u.cleanupBlob != nil {
		for _, key := range keys {
			for _, bucket := range u.cleanupBuckets {
				if err := u.cleanupBlob.Remove(ctx, bucket, key); err != nil {
					return fmt.Errorf("usecase.applyAccountEvent: remove file: %w", err)
				}
			}
		}
	}
	if err := u.cleanup.EraseAccountChat(ctx, e.AccountID); err != nil {
		return fmt.Errorf("usecase.applyAccountEvent: %w", err)
	}
	return nil
}
