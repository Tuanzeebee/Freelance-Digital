package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// suspendRequested is dispute-service's account.suspend_requested (ADR-006
// Q9, Phase 6): a seller's active strikes reached the suspend threshold.
type suspendRequested struct {
	AccountID string `json:"account_id"`
	CaseNo    string `json:"case_no"`
}

// HandleSuspendRequested suspends the account and revokes every refresh
// token, so no new access token is minted (guardAccountLoginable). Access
// tokens already issued live out their 15 minutes. Idempotent: a redelivery
// finds the account suspended and only re-revokes (a no-op).
func (u *AuthUsecase) HandleSuspendRequested(ctx context.Context, body []byte) error {
	var e suspendRequested
	if err := json.Unmarshal(body, &e); err != nil {
		log.Printf("account.suspend_requested: bad payload dropped: %v", err)
		return nil
	}
	id, err := uuid.Parse(e.AccountID)
	if err != nil {
		log.Printf("account.suspend_requested: bad account id dropped")
		return nil
	}
	if _, err := u.accounts.GetByID(ctx, id); errors.Is(err, repository.ErrNotFound) {
		log.Printf("account.suspend_requested: unknown account %s dropped", id)
		return nil
	} else if err != nil {
		return fmt.Errorf("AuthUsecase.HandleSuspendRequested: %w", err)
	}
	suspended, err := u.accounts.Suspend(ctx, id)
	if err != nil {
		return fmt.Errorf("AuthUsecase.HandleSuspendRequested: %w", err)
	}
	if err := u.refresh.RevokeAllForAccount(ctx, id); err != nil {
		return fmt.Errorf("AuthUsecase.HandleSuspendRequested: %w", err)
	}
	if suspended {
		u.enqueueAudit(id, "account.suspended", SessionMeta{}, "violation case "+e.CaseNo)
	}
	return nil
}
