package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"strings"
	"time"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/notification-service/internal/storage"
	"github.com/google/uuid"
)

var (
	// ErrAttachmentsOff: storage or the virus scanner is not configured or not reachable. A file is
	// never accepted unscanned, so the request is refused (503) and can be retried.
	ErrAttachmentsOff = errors.New("attachments unavailable")
	// ErrUploadMismatch: the uploaded object is missing or differs from what was declared (409).
	ErrUploadMismatch = errors.New("uploaded file does not match")
	// ErrAttachmentRejected: the content failed inspection or the virus scan (400).
	ErrAttachmentRejected = errors.New("attachment rejected")
)

// AttachmentBlob is the object store (storage.MinIO).
type AttachmentBlob interface {
	PresignPut(ctx context.Context, bucket, key string, ttl time.Duration) (string, error)
	Get(ctx context.Context, bucket, key string, max int64) ([]byte, error)
	Put(ctx context.Context, bucket, key string, data []byte) error
	Remove(ctx context.Context, bucket, key string) error
}

// AttachmentScanner is the virus scanner (filescan.Clamd).
type AttachmentScanner interface {
	Scan(ctx context.Context, r io.Reader) (filescan.Result, error)
}

// AttachmentConfig bounds chat uploads.
type AttachmentConfig struct {
	StagingBucket, Bucket string
	MaxBytes              int64
	UploadTTL             time.Duration
}

// AttachmentUpload is a pending attachment and where the browser PUTs its bytes.
type AttachmentUpload struct {
	Attachment *entity.ChatAttachment `json:"attachment"`
	UploadURL  string                 `json:"upload_url"`
	ExpiresAt  time.Time              `json:"expires_at"`
}

// WithAttachments enables files in chat. Without it every attachment call is ErrAttachmentsOff.
func (u *ChatUsecase) WithAttachments(b AttachmentBlob, s AttachmentScanner, cfg AttachmentConfig) *ChatUsecase {
	u.blob, u.scanner, u.files = b, s, cfg
	return u
}

// StartAttachment validates the declared file and returns a presigned PUT for it. Only the
// extensions go-filescan allows are accepted (images, PDF, DOCX, ZIP); the content is checked later.
func (u *ChatUsecase) StartAttachment(ctx context.Context, self, id uuid.UUID, name string, size int64, sum string) (*AttachmentUpload, error) {
	if u.blob == nil || u.scanner == nil {
		return nil, fmt.Errorf("usecase.StartAttachment: %w", ErrAttachmentsOff)
	}
	name = filescan.CleanFilename(name)
	digest, err := hex.DecodeString(strings.ToLower(strings.TrimSpace(sum)))
	switch {
	case name == "" || !filescan.AllowedExt(name):
		return nil, fmt.Errorf("usecase.StartAttachment: file type not allowed: %w", ErrValidation)
	case size < 1 || size > u.files.MaxBytes:
		return nil, fmt.Errorf("usecase.StartAttachment: size must be 1-%d bytes: %w", u.files.MaxBytes, ErrValidation)
	case err != nil || len(digest) != sha256.Size:
		return nil, fmt.Errorf("usecase.StartAttachment: sha256 must be 64 hex characters: %w", ErrValidation)
	}
	if err := u.ensurePeerReachable(ctx, self, id); err != nil {
		return nil, chatError("StartAttachment", err)
	}
	att := entity.ChatAttachment{ID: uuid.New(), ConversationID: id, UploaderID: self, FileName: name, SizeBytes: size, SHA256: digest}
	att.StorageKey = "conversations/" + id.String() + "/" + att.ID.String()
	saved, err := u.store.CreateChatAttachment(ctx, att)
	if err != nil {
		return nil, chatError("StartAttachment", err)
	}
	link, err := u.blob.PresignPut(ctx, u.files.StagingBucket, saved.StorageKey, u.files.UploadTTL)
	if err != nil {
		return nil, fmt.Errorf("usecase.StartAttachment: %w", err)
	}
	return &AttachmentUpload{Attachment: saved, UploadURL: link, ExpiresAt: time.Now().Add(u.files.UploadTTL).UTC()}, nil
}

// CompleteAttachment checks the uploaded bytes against the declaration, sniffs the real type from
// the content (never the client's Content-Type), inspects archives/PDFs and virus-scans it. Only a
// clean file reaches the attachment bucket. A mismatch stays pending so the sender can PUT again.
func (u *ChatUsecase) CompleteAttachment(ctx context.Context, self, id, attachment uuid.UUID) (*entity.ChatAttachment, error) {
	if u.blob == nil || u.scanner == nil {
		return nil, fmt.Errorf("usecase.CompleteAttachment: %w", ErrAttachmentsOff)
	}
	a, err := u.store.ChatAttachment(ctx, self, id, attachment)
	if err != nil {
		return nil, chatError("CompleteAttachment", err)
	}
	if a.UploaderID != self {
		return nil, fmt.Errorf("usecase.CompleteAttachment: %w", ErrNotFound)
	}
	if a.Status != "pending" {
		return a, nil // a retry of a finished request
	}
	data, err := u.blob.Get(ctx, u.files.StagingBucket, a.StorageKey, u.files.MaxBytes)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, fmt.Errorf("usecase.CompleteAttachment: nothing uploaded yet: %w", ErrUploadMismatch)
	}
	if err != nil {
		return nil, fmt.Errorf("usecase.CompleteAttachment: %w", err)
	}
	if sum := sha256.Sum256(data); int64(len(data)) != a.SizeBytes || !bytes.Equal(sum[:], a.SHA256) {
		return nil, fmt.Errorf("usecase.CompleteAttachment: got %d bytes: %w", len(data), ErrUploadMismatch)
	}
	reject := func(reason, detail string) (*entity.ChatAttachment, error) {
		log.Printf("chat attachment %s rejected: %s", a.ID, detail) // detail may echo entry names; logs only
		if _, err := u.store.FinishChatAttachment(ctx, a.ID, "rejected", "", reason); err != nil {
			return nil, chatError("CompleteAttachment", err)
		}
		_ = u.blob.Remove(ctx, u.files.StagingBucket, a.StorageKey)
		return nil, fmt.Errorf("usecase.CompleteAttachment: %s: %w", reason, ErrAttachmentRejected)
	}
	v := filescan.Inspect(a.FileName, data, filescan.DefaultZipLimits)
	if v.Reject != filescan.RejectNone {
		return reject(string(v.Reject), v.Detail)
	}
	res, err := u.scanner.Scan(ctx, bytes.NewReader(data))
	if errors.Is(err, filescan.ErrSizeLimit) {
		return reject("too_large", "scanner size limit")
	}
	if err != nil {
		log.Printf("chat attachment %s: scan: %v", a.ID, err)
		return nil, fmt.Errorf("usecase.CompleteAttachment: scanner: %w", ErrAttachmentsOff)
	}
	if res.Infected {
		return reject("infected", res.Signature)
	}
	if err := u.blob.Put(ctx, u.files.Bucket, a.StorageKey, data); err != nil {
		return nil, fmt.Errorf("usecase.CompleteAttachment: %w", err)
	}
	out, err := u.store.FinishChatAttachment(ctx, a.ID, "ready", strings.TrimSpace(strings.SplitN(v.MIME, ";", 2)[0]), "")
	if err != nil {
		return nil, chatError("CompleteAttachment", err)
	}
	_ = u.blob.Remove(ctx, u.files.StagingBucket, a.StorageKey)
	return out, nil
}

// AttachmentContent returns a ready attachment's bytes to either participant.
func (u *ChatUsecase) AttachmentContent(ctx context.Context, self, id, attachment uuid.UUID) (*entity.ChatAttachment, []byte, error) {
	if u.blob == nil {
		return nil, nil, fmt.Errorf("usecase.AttachmentContent: %w", ErrAttachmentsOff)
	}
	a, err := u.store.ChatAttachment(ctx, self, id, attachment)
	if err != nil {
		return nil, nil, chatError("AttachmentContent", err)
	}
	if a.Status != "ready" {
		return nil, nil, fmt.Errorf("usecase.AttachmentContent: %w", ErrNotFound)
	}
	data, err := u.blob.Get(ctx, u.files.Bucket, a.StorageKey, a.SizeBytes)
	if err != nil {
		return nil, nil, fmt.Errorf("usecase.AttachmentContent: %w", err)
	}
	return a, data, nil
}
