package repository

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Retention of delivery files (D13, migration 0021). Two kinds of file are due:
//   - unsubmitted: a delivery file never put into a submission, clean since before cleanBefore, or still
//     pending (never completed) since before pendingBefore. Rejected files stay: they are strike evidence.
//   - delivered: a submitted file whose contract closed before closedBefore and whose object is still there.
const (
	unsubmittedDueSQL = `a.purpose = 'delivery' AND a.delivery_id IS NULL AND a.deleted_at IS NULL
	AND ((a.scan_status = 'clean' AND a.scanned_at < $1) OR (a.scan_status = 'pending' AND a.created_at < $2))`
	deliveredDueSQL = `a.purpose = 'delivery' AND a.delivery_id IS NOT NULL AND a.object_purged_at IS NULL
	AND EXISTS (SELECT 1 FROM job.contracts c WHERE c.id = a.contract_id AND c.closed_at < $1)
	AND NOT EXISTS (SELECT 1 FROM job.retention_holds h WHERE h.contract_id = a.contract_id AND h.released_at IS NULL)`
)

// RetentionDue is what a retention round would act on now, for a dry run.
type RetentionDue struct {
	Unsubmitted, UnsubmittedBytes int64
	Delivered, DeliveredBytes     int64
}

// RetentionDue counts the due files and their bytes, without locking or changing anything.
func (s *Store) RetentionDue(ctx context.Context, cleanBefore, pendingBefore, closedBefore time.Time) (RetentionDue, error) {
	var d RetentionDue
	if err := s.pool.QueryRow(ctx, `SELECT count(*), coalesce(sum(a.size_bytes),0) FROM job.attachments a WHERE `+unsubmittedDueSQL,
		cleanBefore, pendingBefore).Scan(&d.Unsubmitted, &d.UnsubmittedBytes); err != nil {
		return d, fmt.Errorf("Store.RetentionDue: %w", err)
	}
	if err := s.pool.QueryRow(ctx, `SELECT count(*), coalesce(sum(a.size_bytes),0) FROM job.attachments a WHERE `+deliveredDueSQL,
		closedBefore).Scan(&d.Delivered, &d.DeliveredBytes); err != nil {
		return d, fmt.Errorf("Store.RetentionDue: %w", err)
	}
	return d, nil
}

// LockUnsubmittedDue locks up to limit due unsubmitted delivery files, skipping rows another pod holds.
func (t *Tx) LockUnsubmittedDue(ctx context.Context, cleanBefore, pendingBefore time.Time, limit int) ([]entity.Attachment, error) {
	return t.lockDue(ctx, "Tx.LockUnsubmittedDue", `SELECT `+attachmentColumns+` FROM job.attachments a WHERE `+unsubmittedDueSQL+`
		ORDER BY a.created_at LIMIT $3 FOR UPDATE SKIP LOCKED`, cleanBefore, pendingBefore, limit)
}

// LockDeliveredDue locks ONE delivered file whose retention ended, for a transaction that removes it and
// commits (ADR-062 G4). It returns nil when none is due or when the first due file's contract is busy.
//
// A retention hold takes effect the moment PlaceHold holds the contract row FOR UPDATE. This takes the
// file FOR UPDATE SKIP LOCKED, then the contract FOR SHARE SKIP LOCKED, then checks for a hold again in a
// new statement: a hold being placed makes the contract lock fail (skip), a hold committed before it is
// seen by the check, and a hold placed after it waits for this one transaction. So a hold placed while a
// round runs loses at most the single file this transaction is already removing.
func (t *Tx) LockDeliveredDue(ctx context.Context, closedBefore time.Time) (*entity.Attachment, error) {
	const op = "Tx.LockDeliveredDue"
	as, err := t.lockDue(ctx, op, `SELECT `+attachmentColumns+` FROM job.attachments a WHERE `+deliveredDueSQL+`
		ORDER BY a.created_at LIMIT 1 FOR UPDATE OF a SKIP LOCKED`, closedBefore)
	if err != nil || len(as) == 0 || as[0].ContractID == nil {
		return nil, err
	}
	a := &as[0]
	var ok bool
	err = t.tx.QueryRow(ctx, `SELECT NOT EXISTS (SELECT 1 FROM job.retention_holds h WHERE h.contract_id = c.id AND h.released_at IS NULL)
		FROM job.contracts c WHERE c.id = $1 FOR SHARE OF c SKIP LOCKED`, *a.ContractID).Scan(&ok)
	if errors.Is(err, pgx.ErrNoRows) { // the contract is locked: a hold (or another write) is in progress
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	if !ok {
		return nil, nil
	}
	return a, nil
}

func (t *Tx) lockDue(ctx context.Context, op, sql string, args ...any) ([]entity.Attachment, error) {
	rows, err := t.tx.Query(ctx, sql, args...)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	as, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Attachment, error) { return scanAttachment(r) })
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return as, nil
}

// MarkObjectPurged records that a delivered file's object is gone; the row, hash and metadata stay.
func (t *Tx) MarkObjectPurged(ctx context.Context, id uuid.UUID, at time.Time) error {
	if _, err := t.tx.Exec(ctx, `UPDATE job.attachments SET object_purged_at = $2 WHERE id = $1 AND object_purged_at IS NULL`, id, at); err != nil {
		return fmt.Errorf("Tx.MarkObjectPurged: %w", err)
	}
	return nil
}
