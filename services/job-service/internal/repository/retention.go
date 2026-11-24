package repository

import (
	"context"
	"fmt"
	"slices"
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

// LockDeliveredDue locks up to limit delivered files whose retention ended, skipping rows another pod holds
// and files of contracts under a retention hold (ADR-062 G4). The hold is checked again once the rows are
// locked: the first statement's snapshot can miss a hold committed while it waited, and a hold placed
// after this check waits for these row locks (Tx.LockDeliveredFiles).
func (t *Tx) LockDeliveredDue(ctx context.Context, closedBefore time.Time, limit int) ([]entity.Attachment, error) {
	as, err := t.lockDue(ctx, "Tx.LockDeliveredDue", `SELECT `+attachmentColumns+` FROM job.attachments a WHERE `+deliveredDueSQL+`
		ORDER BY a.created_at LIMIT $2 FOR UPDATE OF a SKIP LOCKED`, closedBefore, limit)
	if err != nil || len(as) == 0 {
		return as, err
	}
	ids := make([]uuid.UUID, 0, len(as))
	for _, a := range as {
		if a.ContractID != nil {
			ids = append(ids, *a.ContractID)
		}
	}
	rows, err := t.tx.Query(ctx, `SELECT DISTINCT contract_id FROM job.retention_holds WHERE contract_id = ANY($1) AND released_at IS NULL`, ids)
	if err != nil {
		return nil, fmt.Errorf("Tx.LockDeliveredDue: %w", err)
	}
	held, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Tx.LockDeliveredDue: %w", err)
	}
	return slices.DeleteFunc(as, func(a entity.Attachment) bool { return a.ContractID != nil && slices.Contains(held, *a.ContractID) }), nil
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
