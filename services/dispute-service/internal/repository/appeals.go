package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
)

// Appeals (spec dispute-9, ADR-006 Phase 8): one per party per case.

// ErrDuplicateAppeal: the party already appealed this case (UNIQUE (case_id, party)).
var ErrDuplicateAppeal = errors.New("repository: party already appealed")

// HasAppeal reports whether party already appealed the case.
func (t *Tx) HasAppeal(ctx context.Context, caseID uuid.UUID, party string) (bool, error) {
	var ok bool
	if err := t.tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM dispute.appeals WHERE case_id = $1 AND party = $2)`,
		caseID, party).Scan(&ok); err != nil {
		return false, fmt.Errorf("Tx.HasAppeal: %w", err)
	}
	return ok, nil
}

// InsertAppeal records an appeal.
func (t *Tx) InsertAppeal(ctx context.Context, caseID, appellant uuid.UUID, party, reason string, evidence []uuid.UUID, at time.Time) error {
	_, err := t.tx.Exec(ctx, `INSERT INTO dispute.appeals (id, case_id, appellant_id, party, reason, new_evidence_ids, created_at)
		VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6)`, caseID, appellant, party, reason, evidence, at)
	if isUnique(err) {
		return fmt.Errorf("Tx.InsertAppeal: %w", ErrDuplicateAppeal)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertAppeal: %w", err)
	}
	return nil
}

// CountNewEvidence counts the ids that are this case's clean evidence,
// submitted by who after since (the ruling being appealed).
func (t *Tx) CountNewEvidence(ctx context.Context, caseID, who uuid.UUID, ids []uuid.UUID, since time.Time) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT count(*) FROM dispute.evidence WHERE id = ANY($1) AND case_id = $2
		AND submitted_by = $3 AND scan_status = 'clean' AND created_at > $4`, ids, caseID, who, since).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.CountNewEvidence: %w", err)
	}
	return n, nil
}

// Appeals lists a case's appeals, oldest first.
func (s *Store) Appeals(ctx context.Context, caseID uuid.UUID) ([]*entity.Appeal, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, case_id, appellant_id, party, reason, new_evidence_ids, reviewer_id, created_at
		FROM dispute.appeals WHERE case_id = $1 ORDER BY created_at, id`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Store.Appeals: %w", err)
	}
	as, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (*entity.Appeal, error) {
		a := &entity.Appeal{}
		err := r.Scan(&a.ID, &a.CaseID, &a.AppellantID, &a.Party, &a.Reason, &a.NewEvidenceIDs, &a.ReviewerID, &a.CreatedAt)
		return a, err
	})
	if err != nil {
		return nil, fmt.Errorf("Store.Appeals: %w", err)
	}
	return as, nil
}

// InitialDeciders are the staff behind a case's first-instance rulings
// (decided_by and second approvers): none of them may review its appeal.
func (t *Tx) InitialDeciders(ctx context.Context, caseID uuid.UUID) ([]uuid.UUID, error) {
	rows, err := t.tx.Query(ctx, `SELECT decided_by FROM dispute.decisions WHERE case_id = $1 AND stage = 'initial' AND decided_by IS NOT NULL
		UNION SELECT second_approver FROM dispute.decisions WHERE case_id = $1 AND stage = 'initial' AND second_approver IS NOT NULL`, caseID)
	if err != nil {
		return nil, fmt.Errorf("Tx.InitialDeciders: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.InitialDeciders: %w", err)
	}
	return ids, nil
}

// SetAppealReviewer records who decided the case's appeal.
func (t *Tx) SetAppealReviewer(ctx context.Context, caseID, reviewer uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `UPDATE dispute.appeals SET reviewer_id = $2 WHERE case_id = $1 AND reviewer_id IS NULL`,
		caseID, reviewer); err != nil {
		return fmt.Errorf("Tx.SetAppealReviewer: %w", err)
	}
	return nil
}

// RevokeStrikes revokes the case's active strikes against an account
// (appeal won, spec test 25).
func (t *Tx) RevokeStrikes(ctx context.Context, caseID, accountID uuid.UUID, at time.Time) (int, error) {
	tag, err := t.tx.Exec(ctx, `UPDATE dispute.strikes SET revoked_at = $3
		WHERE case_id = $1 AND account_id = $2 AND revoked_at IS NULL`, caseID, accountID, at)
	if err != nil {
		return 0, fmt.Errorf("Tx.RevokeStrikes: %w", err)
	}
	return int(tag.RowsAffected()), nil
}

// ChildCases lists the case numbers of a violation's system disputes in status.
func (t *Tx) ChildCases(ctx context.Context, parentID uuid.UUID, status string) ([]string, error) {
	rows, err := t.tx.Query(ctx, `SELECT case_no FROM dispute.cases WHERE parent_case_id = $1 AND status = $2 ORDER BY case_no`,
		parentID, status)
	if err != nil {
		return nil, fmt.Errorf("Tx.ChildCases: %w", err)
	}
	nos, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("Tx.ChildCases: %w", err)
	}
	return nos, nil
}

// CaseStatus reads a case's status (monotonic checks only: no lock).
func (t *Tx) CaseStatus(ctx context.Context, id uuid.UUID) (string, error) {
	var s string
	if err := t.tx.QueryRow(ctx, `SELECT status FROM dispute.cases WHERE id = $1`, id).Scan(&s); err != nil {
		return "", fmt.Errorf("Tx.CaseStatus: %w", err)
	}
	return s, nil
}
