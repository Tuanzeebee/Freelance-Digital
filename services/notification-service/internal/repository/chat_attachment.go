package repository

import (
	"context"
	"errors"
	"fmt"

	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func isUniqueViolation(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "23505"
}

const attachmentColumns = `id,conversation_id,uploader_id,file_name,size_bytes,mime,status,reject_reason,created_at,sha256,storage_key`

func scanAttachment(r pgx.Row) (*entity.ChatAttachment, error) {
	var a entity.ChatAttachment
	if err := r.Scan(&a.ID, &a.ConversationID, &a.UploaderID, &a.FileName, &a.SizeBytes, &a.MIME, &a.Status, &a.RejectReason, &a.CreatedAt, &a.SHA256, &a.StorageKey); err != nil {
		return nil, err
	}
	return &a, nil
}

// CreateChatAttachment stores a pending upload; the uploader must be a participant.
func (s *Store) CreateChatAttachment(ctx context.Context, a entity.ChatAttachment) (*entity.ChatAttachment, error) {
	out, err := scanAttachment(s.pool.QueryRow(ctx, `INSERT INTO chat.attachments(id,conversation_id,uploader_id,file_name,size_bytes,sha256,storage_key)
 SELECT $1,$2,$3,$4,$5,$6,$7 WHERE EXISTS(SELECT 1 FROM chat.conversations WHERE id=$2 AND (first_user=$3 OR second_user=$3))
 RETURNING `+attachmentColumns, a.ID, a.ConversationID, a.UploaderID, a.FileName, a.SizeBytes, a.SHA256, a.StorageKey))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("repository.CreateChatAttachment: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("repository.CreateChatAttachment: %w", err)
	}
	return out, nil
}

// ChatAttachment returns one attachment of conversation id to a participant of it.
func (s *Store) ChatAttachment(ctx context.Context, viewer, id, attachment uuid.UUID) (*entity.ChatAttachment, error) {
	out, err := scanAttachment(s.pool.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM chat.attachments f
 WHERE f.id=$3 AND f.conversation_id=$2 AND EXISTS(SELECT 1 FROM chat.conversations c WHERE c.id=$2 AND (c.first_user=$1 OR c.second_user=$1))`, viewer, id, attachment))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("repository.ChatAttachment: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("repository.ChatAttachment: %w", err)
	}
	return out, nil
}

// FinishChatAttachment moves a pending attachment to ready (with its sniffed MIME) or rejected.
// A row that already left pending is returned unchanged, so a retried complete is harmless.
func (s *Store) FinishChatAttachment(ctx context.Context, id uuid.UUID, status, mime, reason string) (*entity.ChatAttachment, error) {
	out, err := scanAttachment(s.pool.QueryRow(ctx, `UPDATE chat.attachments SET status=$2,mime=$3,reject_reason=$4,ready_at=CASE WHEN $2='ready' THEN now() END
 WHERE id=$1 AND status='pending' RETURNING `+attachmentColumns, id, status, mime, reason))
	if errors.Is(err, pgx.ErrNoRows) {
		out, err = scanAttachment(s.pool.QueryRow(ctx, `SELECT `+attachmentColumns+` FROM chat.attachments WHERE id=$1`, id))
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("repository.FinishChatAttachment: %w", ErrNotFound)
	}
	if err != nil {
		return nil, fmt.Errorf("repository.FinishChatAttachment: %w", err)
	}
	return out, nil
}
