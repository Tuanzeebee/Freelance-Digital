package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// HasStrike reports whether the case ever gave the account a strike of this
// subject, revoked or not (UNIQUE (account_id, case_id, subject)).
func (t *Tx) HasStrike(ctx context.Context, caseID, accountID uuid.UUID, subject string) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM dispute.strikes
		WHERE case_id = $1 AND account_id = $2 AND subject = $3)`, caseID, accountID, subject).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.HasStrike: %w", err)
	}
	return ok, nil
}

// RevokeStrike revokes the case's active strike of one subject against an account.
func (t *Tx) RevokeStrike(ctx context.Context, caseID, accountID uuid.UUID, subject string, at time.Time) (int, error) {
	tag, err := t.tx.Exec(ctx, `UPDATE dispute.strikes SET revoked_at = $4
		WHERE case_id = $1 AND account_id = $2 AND subject = $3 AND revoked_at IS NULL`, caseID, accountID, subject, at)
	if err != nil {
		return 0, fmt.Errorf("Tx.RevokeStrike: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

// LastEventActor is who took the case's latest event with this action, or nil
// when there is none (or the system took it).
func (t *Tx) LastEventActor(ctx context.Context, caseID uuid.UUID, action string) (*uuid.UUID, error) {
	var id *uuid.UUID
	err := t.tx.QueryRow(ctx, `SELECT actor_id FROM dispute.case_events
		WHERE case_id = $1 AND action = $2 ORDER BY seq DESC LIMIT 1`, caseID, action).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("Tx.LastEventActor: %w", err)
	}
	return id, nil
}
