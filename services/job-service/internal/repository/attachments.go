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

// oneAttachment scans a single-row query; no row is ErrNotFound.
func oneAttachment(row pgx.Row) (*entity.Attachment, error) {
	a, err := scanAttachment(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return &a, nil
}

// InsertAttachment stores a new attachment row.
func (t *Tx) InsertAttachment(ctx context.Context, a *entity.Attachment) error {
	if _, err := t.tx.Exec(ctx, `
		INSERT INTO job.attachments (id, job_id, uploaded_by, filename, size_bytes, content_hash, mime_type,
			scan_status, reject_reason, storage_key, scanned_at, created_at, deleted_at, purpose, contract_id, milestone_seq)
		VALUES ($1,$2,$3,$4,$5,$6,nullif($7,''),$8,nullif($9,''),$10,$11,$12,$13,coalesce(nullif($14,''),'brief'),$15,nullif($16,0))`,
		a.ID, a.JobID, a.UploadedBy, a.Filename, a.SizeBytes, a.ContentHash, a.MimeType,
		a.ScanStatus, a.RejectReason, a.StorageKey, a.ScannedAt, a.CreatedAt, a.DeletedAt, a.Purpose, a.ContractID, a.MilestoneSeq); err != nil {
		return fmt.Errorf("Tx.InsertAttachment: %w", err)
	}
	return nil
}

// CountAttachments counts the job's brief files toward the per-job limit: removed
// and rejected files, and the NDA file, do not count.
func (t *Tx) CountAttachments(ctx context.Context, jobID uuid.UUID) (int, error) {
	var n int
	if err := t.tx.QueryRow(ctx, `SELECT count(*) FROM job.attachments
		WHERE job_id = $1 AND deleted_at IS NULL AND scan_status <> 'rejected' AND purpose = 'brief'`, jobID).Scan(&n); err != nil {
		return 0, fmt.Errorf("Tx.CountAttachments: %w", err)
	}
	return n, nil
}

// LockAttachment reads one live (not removed) attachment of a job FOR UPDATE.
func (t *Tx) LockAttachment(ctx context.Context, jobID, id uuid.UUID) (*entity.Attachment, error) {
	a, err := oneAttachment(t.tx.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE id = $1 AND job_id = $2 AND deleted_at IS NULL FOR UPDATE`, id, jobID))
	if err != nil {
		return nil, fmt.Errorf("Tx.LockAttachment: %w", err)
	}
	return a, nil
}

// SaveAttachment writes the scan verdict, moderation state and removal mark of an attachment.
func (t *Tx) SaveAttachment(ctx context.Context, a *entity.Attachment) error {
	tag, err := t.tx.Exec(ctx, `UPDATE job.attachments SET mime_type = nullif($2,''), scan_status = $3,
		reject_reason = nullif($4,''), scanned_at = $5, deleted_at = $6, moderation = nullif($7,''),
		moderation_requested_at = $8 WHERE id = $1`,
		a.ID, a.MimeType, a.ScanStatus, a.RejectReason, a.ScannedAt, a.DeletedAt, a.Moderation, a.ModerationRequestedAt)
	if err != nil {
		return fmt.Errorf("Tx.SaveAttachment: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("Tx.SaveAttachment: %w", ErrNotFound)
	}
	return nil
}

// AttachmentByID reads one live attachment of a job.
func (s *Store) AttachmentByID(ctx context.Context, jobID, id uuid.UUID) (*entity.Attachment, error) {
	a, err := oneAttachment(s.pool.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE id = $1 AND job_id = $2 AND deleted_at IS NULL`, id, jobID))
	if err != nil {
		return nil, fmt.Errorf("Store.AttachmentByID: %w", err)
	}
	return a, nil
}

// LockStaleModeration locks up to limit live images still waiting for a moderation verdict that was
// last requested before the cutoff (SKIP LOCKED, so several pods can sweep). Images of a deleted job
// are left alone.
func (t *Tx) LockStaleModeration(ctx context.Context, before time.Time, limit int) ([]entity.Attachment, error) {
	rows, err := t.tx.Query(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE moderation = 'pending' AND deleted_at IS NULL AND moderation_requested_at < $1
			AND EXISTS (SELECT 1 FROM job.jobs j WHERE j.id = job_id AND j.deleted_at IS NULL)
		ORDER BY moderation_requested_at LIMIT $2 FOR UPDATE SKIP LOCKED`, before, limit)
	if err != nil {
		return nil, fmt.Errorf("Tx.LockStaleModeration: %w", err)
	}
	as, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (entity.Attachment, error) { return scanAttachment(r) })
	if err != nil {
		return nil, fmt.Errorf("Tx.LockStaleModeration: %w", err)
	}
	return as, nil
}

// SetJobLogo makes logoID the job's logo and soft-deletes the logo it replaces, returning that
// one's storage key ("" if there was none). The job row is locked first, like every job write.
func (t *Tx) SetJobLogo(ctx context.Context, jobID, logoID uuid.UUID, now time.Time) (string, error) {
	var old *uuid.UUID
	if err := t.tx.QueryRow(ctx, `SELECT logo_id FROM job.jobs WHERE id = $1 FOR UPDATE`, jobID).Scan(&old); err != nil {
		return "", fmt.Errorf("Tx.SetJobLogo: %w", err)
	}
	key := ""
	if old != nil && *old != logoID {
		err := t.tx.QueryRow(ctx, `UPDATE job.attachments SET deleted_at = $2 WHERE id = $1 AND deleted_at IS NULL
			RETURNING storage_key`, *old, now).Scan(&key)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return "", fmt.Errorf("Tx.SetJobLogo: %w", err)
		}
	}
	if _, err := t.tx.Exec(ctx, `UPDATE job.jobs SET logo_id = $2 WHERE id = $1`, jobID, logoID); err != nil {
		return "", fmt.Errorf("Tx.SetJobLogo: %w", err)
	}
	return key, nil
}

// ClearJobLogo unsets the job's logo if it is id.
func (t *Tx) ClearJobLogo(ctx context.Context, jobID, id uuid.UUID) error {
	if _, err := t.tx.Exec(ctx, `UPDATE job.jobs SET logo_id = NULL WHERE id = $1 AND logo_id = $2`, jobID, id); err != nil {
		return fmt.Errorf("Tx.ClearJobLogo: %w", err)
	}
	return nil
}

// LatestLogo reads the job's newest live logo file in any state (the owner's wizard shows it).
func (s *Store) LatestLogo(ctx context.Context, jobID uuid.UUID) (*entity.Attachment, error) {
	a, err := oneAttachment(s.pool.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM job.attachments
		WHERE job_id = $1 AND purpose = 'logo' AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 1`, jobID))
	if err != nil {
		return nil, fmt.Errorf("Store.LatestLogo: %w", err)
	}
	return a, nil
}
