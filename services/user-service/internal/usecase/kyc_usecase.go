package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"

	appcrypto "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/imaging"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/storage"
)

// profile-6 errors.
var (
	ErrKYCRateLimited = errors.New("kyc submission limit reached") // 429: 3 / 24h (§6.4)
	ErrKYCNotFound    = errors.New("no kyc submission")
	ErrKYCBadDocType  = errors.New("doc_type must be cccd, cmnd or passport")
)

// KYCDeps wires KYCUsecase.
type KYCDeps struct {
	KYC      repository.KYCRepository
	Profiles repository.ProfileRepository
	Tx       repository.Tx
	// Store is the PRIVATE bucket — never the public media store.
	Store storage.Private
	// Cipher encrypts every document at rest (AES-256-GCM).
	Cipher *appcrypto.AEAD
	// Audit records every admin read of a document image.
	Audit AuditSink
	// ConfThreshold splits ai_passed / ai_flagged (default 0.85).
	ConfThreshold float64
	// MaxPerDay caps submissions per account per 24h (default 3, §6.4).
	MaxPerDay int
}

// KYCUsecase implements profile-6 (§6.4) — the most sensitive PII flow in
// the system. Nothing here may ever log document contents or OCR fields.
type KYCUsecase struct {
	kyc           repository.KYCRepository
	profiles      repository.ProfileRepository
	tx            repository.Tx
	store         storage.Private
	cipher        *appcrypto.AEAD
	audit         AuditSink
	confThreshold float64
	maxPerDay     int
	now           func() time.Time
}

// NewKYCUsecase builds a KYCUsecase.
func NewKYCUsecase(d KYCDeps) *KYCUsecase {
	if d.ConfThreshold <= 0 {
		d.ConfThreshold = 0.85
	}
	if d.MaxPerDay <= 0 {
		d.MaxPerDay = 3
	}
	return &KYCUsecase{
		kyc: d.KYC, profiles: d.Profiles, tx: d.Tx, store: d.Store,
		cipher: d.Cipher, audit: d.Audit,
		confThreshold: d.ConfThreshold, maxPerDay: d.MaxPerDay,
		now: func() time.Time { return time.Now().UTC() },
	}
}

// SubmitInput carries the multipart parts of POST /profiles/me/kyc.
type SubmitInput struct {
	DocType string
	Front   []byte // required
	Back    []byte
	Selfie  []byte
}

// Submit validates the images (magic bytes; EXIF stripped by re-encode),
// encrypts them into the private bucket, records the submission with sha256
// digests, flips profiles.kyc_status to pending and publishes
// profile.kyc_submitted (keys only — never image bytes) for the async OCR.
func (u *KYCUsecase) Submit(ctx context.Context, accountID uuid.UUID, in SubmitInput) (*entity.KYCSubmission, error) {
	switch in.DocType {
	case "cccd", "cmnd", "passport":
	default:
		return nil, ErrKYCBadDocType
	}
	if len(in.Front) == 0 {
		return nil, fmt.Errorf("%w: front image required", ErrValidation)
	}

	// §6.4: 3 submissions / 24h / account — DB-counted, cache-proof.
	n, err := u.kyc.CountSince(ctx, accountID, u.now().Add(-24*time.Hour))
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.Submit: %w", err)
	}
	if n >= u.maxPerDay {
		return nil, ErrKYCRateLimited
	}

	id, err := uuid.NewV7()
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.Submit: id: %w", err)
	}
	sub := &entity.KYCSubmission{ID: id, ProfileID: accountID, DocType: in.DocType, SubmittedAt: u.now()}

	hashes := map[string]string{}
	base := fmt.Sprintf("kyc/%s/%s", accountID, id)
	type part struct {
		name string
		data []byte
		key  *string
	}
	parts := []part{
		{"front", in.Front, &sub.FrontKey},
		{"back", in.Back, &sub.BackKey},
		{"selfie", in.Selfie, &sub.SelfieKey},
	}
	for _, p := range parts {
		if len(p.data) == 0 {
			continue
		}
		normalized, err := imaging.ProcessDocument(p.data) // magic bytes + EXIF strip
		if err != nil {
			return nil, err
		}
		digest := sha256.Sum256(normalized)
		hashes[p.name] = hex.EncodeToString(digest[:])

		ciphertext, nonce, err := u.cipher.Encrypt(normalized)
		if err != nil {
			return nil, fmt.Errorf("KYCUsecase.Submit: encrypt: %w", err)
		}
		key := base + "/" + p.name + ".jpg.enc"
		// blob layout: nonce || ciphertext
		if err := u.store.Put(ctx, key, "application/octet-stream", append(nonce, ciphertext...)); err != nil {
			return nil, fmt.Errorf("KYCUsecase.Submit: store: %w", err)
		}
		*p.key = key
	}
	sub.DocHashes, _ = json.Marshal(hashes)

	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.KYC.Insert(ctx, sub); err != nil {
			return err
		}
		if err := r.Profiles.SetKYCStatus(ctx, accountID, entity.KYCPending); err != nil {
			return err
		}
		// §6.4: keys only in the payload — never image bytes.
		return r.Outbox.Insert(ctx, "profile.kyc_submitted", map[string]any{
			"account_id": accountID, "submission_id": sub.ID,
			"doc_type": sub.DocType,
			"keys":     map[string]string{"front": sub.FrontKey, "back": sub.BackKey, "selfie": sub.SelfieKey},
			"at":       u.now(),
		})
	})
	if err != nil {
		// best effort: don't strand encrypted blobs for a failed submission
		u.deleteImages(context.WithoutCancel(ctx), sub)
		return nil, err
	}
	return sub, nil
}

// KYCView is the client-facing state — the document number is masked and
// storage keys never leave the service.
type KYCView struct {
	SubmissionID  uuid.UUID       `json:"submission_id"`
	DocType       string          `json:"doc_type"`
	Status        string          `json:"status"`
	OCRResult     json.RawMessage `json:"ocr_result,omitempty"` // redacted
	OCRConfidence *float64        `json:"ocr_confidence,omitempty"`
	RejectReason  string          `json:"reject_reason,omitempty"`
	SubmittedAt   time.Time       `json:"submitted_at"`
	ReviewedAt    *time.Time      `json:"reviewed_at,omitempty"`
}

// GetOwn returns the caller's latest submission with the id number masked
// (§6.4: only the last 4 digits ever reach a client).
func (u *KYCUsecase) GetOwn(ctx context.Context, accountID uuid.UUID) (*KYCView, error) {
	s, err := u.kyc.LatestByProfile(ctx, accountID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrKYCNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.GetOwn: %w", err)
	}
	return &KYCView{
		SubmissionID: s.ID, DocType: s.DocType, Status: s.Status,
		OCRResult: redactOCR(s.OCRResult), OCRConfidence: s.OCRConfidence,
		RejectReason: s.RejectReason, SubmittedAt: s.SubmittedAt, ReviewedAt: s.ReviewedAt,
	}, nil
}

// redactOCR masks fields.id_number down to its last 4 digits. Unknown shapes
// pass through untouched except id_number-like keys.
func redactOCR(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return nil
	}
	var doc map[string]any
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil // never return something we couldn't inspect
	}
	if fields, ok := doc["fields"].(map[string]any); ok {
		if raw, exists := fields["id_number"]; exists {
			// Fail closed: only a string is masked in place. Any other shape
			// (number, null, nested object — an OCR client sending id_number
			// as a JSON number would otherwise skip the type assertion below
			// and leak the full digits) is redacted outright rather than
			// passed through unmasked.
			if num, ok := raw.(string); ok {
				fields["id_number"] = maskID(num)
			} else {
				fields["id_number"] = "****"
			}
		}
	}
	out, err := json.Marshal(doc)
	if err != nil {
		return nil
	}
	return out
}

func maskID(num string) string {
	if len(num) <= 4 {
		return strings.Repeat("*", len(num))
	}
	return strings.Repeat("*", len(num)-4) + num[len(num)-4:]
}

// ---- consumers ----

// OCRCompletedEvent is the M04 contract (02 spec §12).
type OCRCompletedEvent struct {
	SubmissionID uuid.UUID       `json:"submission_id"`
	Confidence   float64         `json:"confidence"`
	Fields       json.RawMessage `json:"fields"`
}

// HandleOCRCompleted stores the raw OCR outcome and moves pending →
// ai_passed/ai_flagged by confidence. Contents are never logged.
func (u *KYCUsecase) HandleOCRCompleted(ctx context.Context, body []byte) error {
	var evt OCRCompletedEvent
	if err := json.Unmarshal(body, &evt); err != nil {
		return errors.New("HandleOCRCompleted: undecodable payload") // no body in logs
	}
	if evt.SubmissionID == uuid.Nil {
		return errors.New("HandleOCRCompleted: missing submission_id")
	}
	status := entity.KYCSubAIFlagged
	if evt.Confidence >= u.confThreshold {
		status = entity.KYCSubAIPassed
	}
	result, _ := json.Marshal(map[string]any{"confidence": evt.Confidence, "fields": json.RawMessage(evt.Fields)})
	return u.kyc.SetOCRResult(ctx, evt.SubmissionID, result, evt.Confidence, status)
}

// AdminReviewedEvent is the M11 contract.
type AdminReviewedEvent struct {
	SubmissionID uuid.UUID `json:"submission_id"`
	Approved     bool      `json:"approved"`
	ReviewedBy   uuid.UUID `json:"reviewed_by"`
	Reason       string    `json:"reason,omitempty"`
}

// HandleAdminReviewed applies an M11 decision arriving as an event.
func (u *KYCUsecase) HandleAdminReviewed(ctx context.Context, body []byte) error {
	var evt AdminReviewedEvent
	if err := json.Unmarshal(body, &evt); err != nil {
		return errors.New("HandleAdminReviewed: undecodable payload")
	}
	_, err := u.Review(ctx, evt.SubmissionID, evt.Approved, evt.ReviewedBy, evt.Reason)
	if errors.Is(err, ErrKYCNotFound) {
		return nil // replay of an already-finalized decision
	}
	return err
}

// Review finalizes a submission (shared by the admin event consumer and the
// M11 internal endpoint): status + profiles.kyc_status in one transaction,
// then the original images are DELETED (§6.4 retention 0 — hashes remain).
func (u *KYCUsecase) Review(ctx context.Context, submissionID uuid.UUID, approved bool, reviewedBy uuid.UUID, reason string) (*entity.KYCSubmission, error) {
	status := entity.KYCSubRejected
	profileStatus := entity.KYCRejected
	if approved {
		status = entity.KYCSubApproved
		profileStatus = entity.KYCApproved
	}

	var reviewed *entity.KYCSubmission
	err := u.tx.WithinTx(ctx, func(r repository.Repos) error {
		s, err := r.KYC.SetReviewed(ctx, submissionID, status, reviewedBy, reason, u.now())
		if errors.Is(err, repository.ErrNotFound) {
			return ErrKYCNotFound
		}
		if errors.Is(err, repository.ErrInvalidRef) {
			return fmt.Errorf("%w: reviewed_by must be an existing account", ErrValidation)
		}
		if err != nil {
			return err
		}
		reviewed = s
		if err := r.Profiles.SetKYCStatus(ctx, s.ProfileID, profileStatus); err != nil {
			return err
		}
		// Module 06 (ADR-006 Phase 5): dispute-service trusts rights-holder
		// reports from KYC-verified accounts. Profile id = account id.
		return r.Outbox.Insert(ctx, "profile.kyc_reviewed", map[string]any{
			"account_id": s.ProfileID, "kyc_status": profileStatus, "at": u.now(),
		})
	})
	if err != nil {
		return nil, err
	}

	// Retention 0 after a decision — for rejections too: rejected users
	// resubmit, and holding their documents is pure liability.
	u.deleteImages(context.WithoutCancel(ctx), reviewed)
	return reviewed, nil
}

// deleteImages best-effort removes the encrypted originals. Failures are
// logged by KEY only and retried never — the janitor concern belongs to
// Phase 7 hardening if it ever matters.
func (u *KYCUsecase) deleteImages(ctx context.Context, s *entity.KYCSubmission) {
	for _, key := range []string{s.FrontKey, s.BackKey, s.SelfieKey} {
		if key == "" {
			continue
		}
		if err := u.store.Delete(ctx, key); err != nil {
			log.Printf("kyc: delete %s failed: %v", key, err)
		}
	}
}

// ---- internal surface for M11 (admin queue) ----

// ListPending pages submissions awaiting an admin decision.
func (u *KYCUsecase) ListPending(ctx context.Context, limit, offset int) ([]KYCView, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	rows, err := u.kyc.ListPending(ctx, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.ListPending: %w", err)
	}
	out := make([]KYCView, len(rows))
	for i, s := range rows {
		out[i] = KYCView{
			SubmissionID: s.ID, DocType: s.DocType, Status: s.Status,
			OCRResult: redactOCR(s.OCRResult), OCRConfidence: s.OCRConfidence,
			SubmittedAt: s.SubmittedAt,
		}
	}
	return out, nil
}

// AdminImage decrypts one document image for an admin reviewer. EVERY read
// is audited (§6.4: reads leave a trace; the disk store replaces S3 signed
// URLs until Phase 7 swaps the backend).
func (u *KYCUsecase) AdminImage(ctx context.Context, submissionID uuid.UUID, side, adminID string) ([]byte, error) {
	s, err := u.kyc.GetByID(ctx, submissionID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrKYCNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.AdminImage: %w", err)
	}
	var key string
	switch side {
	case "front":
		key = s.FrontKey
	case "back":
		key = s.BackKey
	case "selfie":
		key = s.SelfieKey
	}
	if key == "" {
		return nil, ErrKYCNotFound // side absent or already deleted after review
	}
	blob, err := u.store.Get(ctx, key)
	if err != nil {
		return nil, ErrKYCNotFound // deleted post-review
	}
	nonceSize := 12 // AES-GCM standard nonce
	if len(blob) <= nonceSize {
		return nil, fmt.Errorf("KYCUsecase.AdminImage: blob too short")
	}
	plain, err := u.cipher.Decrypt(blob[nonceSize:], blob[:nonceSize])
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.AdminImage: decrypt: %w", err)
	}
	if u.audit != nil {
		meta, _ := json.Marshal(map[string]any{"submission_id": submissionID, "side": side, "admin": adminID})
		u.audit.Enqueue(entity.AuditLog{
			AccountID:    &s.ProfileID,
			Action:       "kyc.image_read",
			ResourceType: "kyc_submission",
			ResourceID:   submissionID.String(),
			Metadata:     meta,
		})
	}
	return plain, nil
}
