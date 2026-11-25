package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Deliveries and their reviews (docs/planning/delivery-milestone 04 §2). Both tables are append-only.

// ErrReviewExists is returned by InsertDeliveryReview when the delivery already has a decision.
var ErrReviewExists = errors.New("delivery already reviewed")

// InsertDelivery appends one submission.
func (t *Tx) InsertDelivery(ctx context.Context, d *entity.Delivery) error {
	links := d.Links
	if links == nil {
		links = []string{}
	}
	if _, err := t.tx.Exec(ctx, `INSERT INTO job.deliveries (id, contract_id, milestone_seq, version, note, links,
		manifest_hash, account_id, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		d.ID, d.ContractID, d.MilestoneSeq, d.Version, d.Note, links, d.ManifestHash, d.AccountID, d.At); err != nil {
		return fmt.Errorf("Tx.InsertDelivery: %w", err)
	}
	return nil
}

const insertReviewSQL = `INSERT INTO job.delivery_reviews (id, delivery_id, contract_id, decision, reason, account_id, at, criteria_refs)
	VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`

// InsertDeliveryReview appends a client's decision; a second decision on the same delivery is ErrReviewExists.
func (t *Tx) InsertDeliveryReview(ctx context.Context, r *entity.DeliveryReview) error {
	_, err := t.tx.Exec(ctx, insertReviewSQL, r.ID, r.DeliveryID, r.ContractID, r.Decision, r.Reason, r.AccountID, r.At, orNull(r.CriteriaRefs))
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return fmt.Errorf("Tx.InsertDeliveryReview: %w", ErrReviewExists)
	}
	if err != nil {
		return fmt.Errorf("Tx.InsertDeliveryReview: %w", err)
	}
	return nil
}

// InsertAutoReview appends a system decision unless the delivery already has one; it reports whether
// the row was written, so only a new decision is announced.
func (t *Tx) InsertAutoReview(ctx context.Context, r *entity.DeliveryReview) (bool, error) {
	tag, err := t.tx.Exec(ctx, insertReviewSQL+` ON CONFLICT (delivery_id) DO NOTHING`,
		r.ID, r.DeliveryID, r.ContractID, r.Decision, r.Reason, r.AccountID, r.At, nil)
	if err != nil {
		return false, fmt.Errorf("Tx.InsertAutoReview: %w", err)
	}
	return tag.RowsAffected() == 1, nil
}

// AttachToDelivery links the given delivery files to their submission.
func (t *Tx) AttachToDelivery(ctx context.Context, deliveryID uuid.UUID, fileIDs []uuid.UUID) error {
	if len(fileIDs) == 0 {
		return nil
	}
	tag, err := t.tx.Exec(ctx, `UPDATE job.attachments SET delivery_id = $1
		WHERE id = ANY($2) AND purpose = 'delivery' AND delivery_id IS NULL AND deleted_at IS NULL`, deliveryID, fileIDs)
	if err != nil {
		return fmt.Errorf("Tx.AttachToDelivery: %w", err)
	}
	if int(tag.RowsAffected()) != len(fileIDs) {
		return fmt.Errorf("Tx.AttachToDelivery: %d of %d files attached", tag.RowsAffected(), len(fileIDs))
	}
	return nil
}

// LockDeliveryFile reads one live delivery file of a contract's milestone FOR UPDATE.
func (t *Tx) LockDeliveryFile(ctx context.Context, contractID uuid.UUID, seq int, id uuid.UUID) (*entity.Attachment, error) {
	a, err := oneAttachment(t.tx.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE id = $1 AND contract_id = $2 AND milestone_seq = $3 AND purpose = 'delivery' AND deleted_at IS NULL FOR UPDATE`,
		id, contractID, seq))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockDeliveryFile: %w", err)
	}
	return a, nil
}

// DeliveryFile reads one live delivery file of a contract's milestone.
func (s *Store) DeliveryFile(ctx context.Context, contractID uuid.UUID, seq int, id uuid.UUID) (*entity.Attachment, error) {
	a, err := oneAttachment(s.pool.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE id = $1 AND contract_id = $2 AND milestone_seq = $3 AND purpose = 'delivery' AND deleted_at IS NULL`,
		id, contractID, seq))
	if err != nil {
		return nil, fmt.Errorf("Store.DeliveryFile: %w", err)
	}
	return a, nil
}

// CountPendingDeliveryFiles counts a milestone's files not submitted yet that count toward its limit:
// removed and rejected files do not.
func (t *Tx) CountPendingDeliveryFiles(ctx context.Context, contractID uuid.UUID, seq int) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT count(*) FROM job.attachments
		WHERE contract_id = $1 AND milestone_seq = $2 AND purpose = 'delivery' AND delivery_id IS NULL
			AND deleted_at IS NULL AND scan_status <> 'rejected'`, contractID, seq).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.CountPendingDeliveryFiles: %w", err)
	}
	return n, nil
}

// DeliveryRecord is everything delivered on a contract, oldest first: submissions, decisions and the
// live delivery files (submitted or still pending).
type DeliveryRecord struct {
	Deliveries []entity.Delivery
	Reviews    []entity.DeliveryReview
	Files      []entity.Attachment
}

// scanDeliveries reads the submissions matching where (one argument), by contract, milestone, version.
func scanDeliveries(ctx context.Context, q querier, where string, arg any) ([]entity.Delivery, error) {
	rows, err := q.Query(ctx, `SELECT id, contract_id, milestone_seq, version, note, links, manifest_hash, account_id, at
		FROM job.deliveries `+where+` ORDER BY contract_id, milestone_seq, version`, arg)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (d entity.Delivery, err error) {
		err = r.Scan(&d.ID, &d.ContractID, &d.MilestoneSeq, &d.Version, &d.Note, &d.Links, &d.ManifestHash, &d.AccountID, &d.At)
		return d, err
	})
}

// scanReviews reads the decisions matching where (one argument), oldest first.
func scanReviews(ctx context.Context, q querier, where string, arg any) ([]entity.DeliveryReview, error) {
	rows, err := q.Query(ctx, `SELECT id, delivery_id, contract_id, decision, reason, account_id, at, criteria_refs
		FROM job.delivery_reviews `+where+` ORDER BY at, id`, arg)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (v entity.DeliveryReview, err error) {
		err = r.Scan(&v.ID, &v.DeliveryID, &v.ContractID, &v.Decision, &v.Reason, &v.AccountID, &v.At, &v.CriteriaRefs)
		return v, err
	})
}

// deliveryRecord reads a contract's record through q (the pool or a transaction).
func deliveryRecord(ctx context.Context, q querier, contractID uuid.UUID) (*DeliveryRecord, error) {
	out := &DeliveryRecord{}
	var err error
	if out.Deliveries, err = scanDeliveries(ctx, q, `WHERE contract_id = $1`, contractID); err != nil {
		return nil, err
	}
	if out.Reviews, err = scanReviews(ctx, q, `WHERE contract_id = $1`, contractID); err != nil {
		return nil, err
	}
	rows, err := q.Query(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE contract_id = $1 AND purpose = 'delivery' AND deleted_at IS NULL ORDER BY created_at, id`, contractID)
	if err != nil {
		return nil, err
	}
	if out.Files, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Attachment, error) { return scanAttachment(r) }); err != nil {
		return nil, err
	}
	return out, nil
}

// DeliveryRecord reads a contract's deliveries, decisions and files.
func (s *Store) DeliveryRecord(ctx context.Context, contractID uuid.UUID) (*DeliveryRecord, error) {
	out, err := deliveryRecord(ctx, s.pool, contractID)
	if err != nil {
		return nil, fmt.Errorf("Store.DeliveryRecord: %w", err)
	}
	return out, nil
}

// DeliveryRecord is Store.DeliveryRecord inside the transaction (under the contract lock).
func (t *Tx) DeliveryRecord(ctx context.Context, contractID uuid.UUID) (*DeliveryRecord, error) {
	out, err := deliveryRecord(ctx, t.tx, contractID)
	if err != nil {
		return nil, fmt.Errorf("Tx.DeliveryRecord: %w", err)
	}
	return out, nil
}

// LogDeliveryDownload appends the access entry of a delivery file download, with the moderator's
// reason when there is one (D6b). It never dedupes: every download is evidence.
func (s *Store) LogDeliveryDownload(ctx context.Context, e *entity.AccessEntry) error {
	if _, err := s.pool.Exec(ctx, `INSERT INTO job.access_log (id, job_id, account_id, attachment_id, action, content_hash,
		at, ip, reason_code, reason_text) VALUES ($1,$2,$3,$4,'download_delivery',$5,$6,nullif($7,'')::inet,nullif($8,''),$9)`,
		e.ID, e.JobID, e.AccountID, e.AttachmentID, e.ContentHash, e.At, e.IP, e.ReasonCode, e.ReasonText); err != nil {
		return fmt.Errorf("Store.LogDeliveryDownload: %w", err)
	}
	return nil
}

// DueReviews lists the signed contracts under one of templates that have a submission without a
// decision, oldest signature first. The caller decides under the locks which are past their deadline.
func (s *Store) DueReviews(ctx context.Context, templates []string) ([]uuid.UUID, error) {
	rows, err := s.pool.Query(ctx, `SELECT c.id FROM job.contracts c
		WHERE c.status = 'signed' AND c.template = ANY($1) AND EXISTS (SELECT 1 FROM job.deliveries d
			WHERE d.contract_id = c.id AND NOT EXISTS (SELECT 1 FROM job.delivery_reviews r WHERE r.delivery_id = d.id))
		ORDER BY c.signed_at, c.id`, templates)
	if err != nil {
		return nil, fmt.Errorf("Store.DueReviews: %w", err)
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[uuid.UUID])
	if err != nil {
		return nil, fmt.Errorf("Store.DueReviews: %w", err)
	}
	return ids, nil
}
