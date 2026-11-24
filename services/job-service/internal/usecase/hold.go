package usecase

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Retention holds (ADR-062 G1-G5). Moderators only: parties are never told a hold exists (G3).

const maxHoldText = 500

var holdReasons = []string{"dispute", "legal_request", "abuse_report", "other"}

// HoldInput is a moderator's reason for keeping a contract's delivered files.
type HoldInput struct {
	ReasonCode string `json:"reason_code"`
	ReasonText string `json:"reason_text"`
}

// PlaceHold keeps contractID's delivered files out of retention until the hold is released. It locks the
// contract (job, then contract, like every delivery write) and then its delivered files, so it waits for
// a retention round that already took one of them and every later round skips them (G4).
func (u *AttachmentUsecase) PlaceHold(ctx context.Context, v Viewer, contractID uuid.UUID, in HoldInput) (*entity.RetentionHold, error) {
	const op = "AttachmentUsecase.PlaceHold"
	if !v.isModerator() {
		return nil, ErrForbidden
	}
	in.ReasonText = strings.TrimSpace(in.ReasonText)
	ch := &checker{f: map[string]string{}, publish: true}
	ch.enum("reason_code", in.ReasonCode, holdReasons)
	ch.signed("reason_text", in.ReasonText, 1, maxHoldText)
	if len(ch.f) > 0 {
		return nil, fmt.Errorf(op+": %w", &ValidationError{Fields: ch.f})
	}
	by := v.AccountID
	h := &entity.RetentionHold{ID: uuid.New(), ContractID: contractID, Source: "moderator", ReasonCode: in.ReasonCode,
		ReasonText: in.ReasonText, PlacedBy: &by, PlacedAt: u.now()}
	err := lockedContract(ctx, u.store, contractID, func(tx *repository.Tx, _ *entity.Job, _ *entity.Contract) error {
		if err := tx.LockDeliveredFiles(ctx, contractID); err != nil {
			return err
		}
		return tx.InsertHold(ctx, h)
	})
	if errors.Is(err, ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	return h, nil
}

// ReleaseHold ends a moderator's hold, once, by a moderator other than the one who placed it (G2). A
// dispute case's hold ends only with its case (ErrInvalidState here).
func (u *AttachmentUsecase) ReleaseHold(ctx context.Context, v Viewer, holdID uuid.UUID, reason string) (*entity.RetentionHold, error) {
	const op = "AttachmentUsecase.ReleaseHold"
	if !v.isModerator() {
		return nil, ErrForbidden
	}
	reason = strings.TrimSpace(reason)
	ch := &checker{f: map[string]string{}, publish: true}
	if ch.signed("reason", reason, 1, maxHoldText); len(ch.f) > 0 {
		return nil, fmt.Errorf(op+": %w", &ValidationError{Fields: ch.f})
	}
	var h *entity.RetentionHold
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		var err error
		if h, err = tx.HoldByID(ctx, holdID); err != nil {
			return err
		}
		switch {
		case h.Source != "moderator" || h.ReleasedAt != nil:
			return ErrInvalidState
		case h.PlacedBy != nil && *h.PlacedBy == v.AccountID:
			return ErrSameModerator
		}
		at, by := u.now(), v.AccountID
		if err := tx.ReleaseHold(ctx, h.ID, by, reason, at); err != nil {
			return err
		}
		h.ReleasedAt, h.ReleasedBy, h.ReleaseReason = &at, &by, reason
		return nil
	})
	switch {
	case errors.Is(err, repository.ErrNotFound):
		return nil, ErrNotFound
	case errors.Is(err, ErrInvalidState), errors.Is(err, ErrSameModerator):
		return nil, err
	case err != nil:
		return nil, fmt.Errorf(op+": %w", err)
	}
	return h, nil
}

// Holds lists a contract's holds, newest first, for moderators.
func (u *AttachmentUsecase) Holds(ctx context.Context, v Viewer, contractID uuid.UUID) ([]entity.RetentionHold, error) {
	const op = "AttachmentUsecase.Holds"
	if !v.isModerator() {
		return nil, ErrForbidden
	}
	if _, err := u.store.ContractByID(ctx, contractID); errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	} else if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	hs, err := u.store.HoldsForContract(ctx, contractID)
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	return hs, nil
}
