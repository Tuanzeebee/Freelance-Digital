package usecase

import (
	"bytes"
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"path"
	"strings"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	imaging "github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/storage"
)

// Attachment scan statuses (CHECK constraint of job.attachments).
const (
	scanPending  = "pending"
	scanClean    = "clean"
	scanRejected = "rejected"
)

// Image moderation (ADR-035): moderation states of an image file and the logo limits.
const (
	moderationPending  = "pending"
	moderationApproved = "approved"
	moderationRejected = "rejected"

	purposeLogo  = "logo"
	maxLogoBytes = 2 << 20

	moderationTTL = time.Hour // the presigned GET ai-service fetches the moderation copy with
	sweepBatch    = 100
)

// Blob is object storage (storage.MinIO; a fake in tests).
type Blob interface {
	PresignPut(ctx context.Context, bucket, key string, ttl time.Duration) (string, error)
	PresignGet(ctx context.Context, bucket, key string, ttl time.Duration) (string, error) // internal endpoint
	Get(ctx context.Context, bucket, key string, max int64) ([]byte, error)
	Put(ctx context.Context, bucket, key string, data []byte) error
	Remove(ctx context.Context, bucket, key string) error
}

// Scanner is the malware scanner (filescan.Clamd; a fake in tests).
type Scanner interface {
	Scan(ctx context.Context, r io.Reader) (filescan.Result, error)
}

// AttachmentSettings are the attachment buckets and limits ([GIẢ ĐỊNH] values in ADR-008).
type AttachmentSettings struct {
	StagingBucket, AttachBucket string
	MaxBytes                    int64 // per file
	MaxFiles                    int   // live, non-rejected files per job
	UploadTTL                   time.Duration
	RescanAfter                 time.Duration // a download re-scans a file whose last scan is older
	StrikeWindow                time.Duration
	StrikeLimit                 int
	DataKey                     []byte // AES-256 key sealing files at rest
	// ModerationRetryAfter: an image still pending this long is sent to moderation again.
	ModerationRetryAfter time.Duration
	// Retention of delivery files (D13): unsubmitted ones go PendingFileRetention after their scan,
	// delivered ones DeliveryRetention after their contract closed. RetentionDryRun only counts.
	RetentionDryRun                         bool
	PendingFileRetention, DeliveryRetention time.Duration
}

// completeWindow is how long after Submit a file may still be completed
// (the staging bucket expires its objects after a day).
const completeWindow = 24 * time.Hour

// AttachmentRequest is what the client declares before uploading.
type AttachmentRequest struct {
	Filename string
	Size     int64  // bytes
	SHA256   string // hex digest, verified on Complete
	Purpose  string // "" or brief: part of the brief; nda: the job's PDF NDA (ADR-014); logo (ADR-035)
}

// AttachmentUpload is a pending file and the presigned URL its bytes are PUT to.
type AttachmentUpload struct {
	Attachment *entity.Attachment `json:"attachment"`
	UploadURL  string             `json:"upload_url"`
	ExpiresAt  time.Time          `json:"expires_at"`
}

// AttachmentUsecase runs job files: presigned upload, verification (size,
// hash, real type and structure, malware scan), sealed storage and download
// with a stale re-scan. No file ever passes unscanned.
type AttachmentUsecase struct {
	store   *repository.Store
	blob    Blob
	scanner Scanner
	cfg     AttachmentSettings
	now     func() time.Time
}

// NewAttachmentUsecase returns an AttachmentUsecase. Timestamps are UTC at
// Postgres precision. It panics on a non-positive strike setting or
// RescanAfter, like NewJobUsecase.
func NewAttachmentUsecase(store *repository.Store, blob Blob, sc Scanner, cfg AttachmentSettings) *AttachmentUsecase {
	mustStrikeSettings("NewAttachmentUsecase", cfg.StrikeLimit, cfg.StrikeWindow, cfg.RescanAfter)
	return &AttachmentUsecase{store: store, blob: blob, scanner: sc, cfg: cfg,
		now: func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }}
}

// Submit records a pending file on the owner's draft or open job and returns
// a presigned PUT into the staging bucket.
func (u *AttachmentUsecase) Submit(ctx context.Context, v Viewer, jobID uuid.UUID, in AttachmentRequest) (*AttachmentUpload, error) {
	if !v.isClient() {
		return nil, ErrForbidden
	}
	name := filescan.CleanFilename(in.Filename)
	digest, err := hex.DecodeString(in.SHA256)
	fields := map[string]string{}
	purpose := cmp.Or(in.Purpose, purposeBrief)
	switch {
	case purpose != purposeBrief && purpose != purposeNDA && purpose != purposeLogo:
		fields["purpose"] = "must be one of: brief, nda, logo"
	case purpose == purposeNDA && !strings.HasSuffix(strings.ToLower(name), ".pdf"):
		fields["filename"] = "an NDA file must be a .pdf"
	case purpose == purposeLogo && !isImageName(name):
		fields["filename"] = "a logo must end in .png, .jpg, .jpeg or .webp"
	case name == "" || !filescan.AllowedExt(name):
		fields["filename"] = "must end in .pdf, .png, .jpg, .jpeg, .webp, .docx or .zip"
	}
	limit := u.cfg.MaxBytes
	if purpose == purposeLogo {
		limit = min(limit, maxLogoBytes)
	}
	if in.Size < 1 || in.Size > limit {
		fields["size"] = fmt.Sprintf("must be 1 to %d bytes", limit)
	}
	if err != nil || len(digest) != sha256.Size {
		fields["sha256"] = "must be 64 hex characters"
	}
	if len(fields) > 0 {
		return nil, fmt.Errorf("AttachmentUsecase.Submit: %w", &ValidationError{Fields: fields})
	}
	now := u.now()
	a := &entity.Attachment{ID: uuid.New(), JobID: jobID, UploadedBy: v.AccountID, Filename: name,
		SizeBytes: in.Size, ContentHash: digest, ScanStatus: scanPending, CreatedAt: now, Purpose: purpose}
	a.StorageKey = "jobs/" + jobID.String() + "/" + a.ID.String()
	out := &AttachmentUpload{Attachment: a, ExpiresAt: now.Add(u.cfg.UploadTTL)}
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, jobID) // serialises the file count of one job
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		if j.Status != statusDraft && j.Status != statusOpen {
			return ErrInvalidState
		}
		if err = checkNotBlocked(ctx, tx, v.AccountID, now, u.cfg.StrikeLimit, u.cfg.StrikeWindow, u.cfg.RescanAfter); err != nil {
			return err
		}
		if purpose != purposeLogo { // a logo is not a brief file
			n, err := tx.CountAttachments(ctx, jobID)
			if err != nil {
				return err
			}
			if n >= u.cfg.MaxFiles {
				return ErrAttachmentLimit
			}
		}
		if err = tx.InsertAttachment(ctx, a); err != nil {
			return err
		}
		// Presigning is local (fixed region); inside the tx a failure leaves no stuck pending row.
		out.UploadURL, err = u.blob.PresignPut(ctx, u.cfg.StagingBucket, a.StorageKey, u.cfg.UploadTTL)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("AttachmentUsecase.Submit: %w", err)
	}
	return out, nil
}

// Complete verifies the owner's upload against its declaration, inspects its
// real type and structure, scans it and stores it sealed. A size/hash
// mismatch leaves it pending (the client may PUT again while the link is
// valid); scanner trouble leaves it pending too (ErrScanUnavailable, retry).
// A rejected file is a normal outcome: its bytes are dropped, its row stays
// as the strike record. Repeating a finished Complete returns its result.
func (u *AttachmentUsecase) Complete(ctx context.Context, v Viewer, jobID, id uuid.UUID) (*entity.Attachment, error) {
	const op = "AttachmentUsecase.Complete"
	if !v.isClient() {
		return nil, ErrForbidden
	}
	j, a, err := u.find(ctx, jobID, id)
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	// a contract's file is completed through its contract route only (CompleteDeliveryFile, …)
	if j.ClientID != v.AccountID || contractFile(a.Purpose) {
		return nil, ErrNotFound
	}
	return u.finish(ctx, a, op)
}

// finish verifies a declared upload against its declaration, inspects and scans it and stores it sealed
// (the body of Complete, shared with CompleteDeliveryFile once the caller checked who may complete it).
// op names the caller in errors.
func (u *AttachmentUsecase) finish(ctx context.Context, a *entity.Attachment, op string) (*entity.Attachment, error) {
	jobID, id := a.JobID, a.ID
	if a.ScanStatus != scanPending {
		return a, nil
	}
	// Staging objects expire after a day; an older declaration is a stale tab.
	if u.now().Sub(a.CreatedAt) > completeWindow {
		return nil, fmt.Errorf(op+": %w: upload window expired", ErrUploadMismatch)
	}
	// ponytail: whole file in memory (≤ 50MB), stream when limits grow
	data, err := u.blob.Get(ctx, u.cfg.StagingBucket, a.StorageKey, u.cfg.MaxBytes)
	if errors.Is(err, storage.ErrNotFound) {
		// Nothing uploaded yet, or a concurrent Complete/Remove got there first.
		done, err := u.store.AttachmentByID(ctx, jobID, id)
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrNotFound // removed meanwhile
		}
		if err != nil {
			return nil, fmt.Errorf(op+": %w", err)
		}
		if done.ScanStatus != scanPending {
			return done, nil // finished meanwhile, staging already cleaned
		}
		return nil, fmt.Errorf(op+": %w: nothing was uploaded yet", ErrUploadMismatch)
	}
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	sum := sha256.Sum256(data)
	if int64(len(data)) != a.SizeBytes || !bytes.Equal(sum[:], a.ContentHash) {
		return nil, fmt.Errorf(op+": %w: got %d bytes, sha256 %x", ErrUploadMismatch, len(data), sum)
	}
	next, err := u.verdict(ctx, a, data)
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		locked, err := lockAttachment(ctx, tx, jobID, id)
		if err != nil {
			return err
		}
		if locked.ScanStatus != scanPending {
			a = locked // a concurrent Complete won
			return nil
		}
		a = next
		if err := tx.SaveAttachment(ctx, a); err != nil {
			return err
		}
		if a.Moderation == moderationPending {
			return u.requestModeration(ctx, tx, a)
		}
		return nil
	})
	if next.ScanStatus == scanClean && (err != nil || a.ScanStatus != scanClean) {
		u.drop(ctx, u.cfg.AttachBucket, a) // our sealed copy has no clean row behind it (removed, or lost the race)
	}
	if next.Moderation == moderationPending && (err != nil || a.Moderation == "") {
		u.dropKey(ctx, u.cfg.StagingBucket, moderationKey(id))
	}
	if err != nil {
		return nil, fmt.Errorf(op+": %w", err)
	}
	u.drop(ctx, u.cfg.StagingBucket, a)
	return a, nil
}

// verdict decides a verified upload and returns the row to write. Inspection
// runs first, so a rejected file never reaches clamd; a clean file is sealed
// into the attachments bucket before its row says clean.
func (u *AttachmentUsecase) verdict(ctx context.Context, a *entity.Attachment, data []byte) (*entity.Attachment, error) {
	next := *a
	next.ScannedAt = ptr(u.now())
	insp := filescan.Inspect(a.Filename, data, filescan.DefaultZipLimits)
	next.MimeType = insp.MIME
	if insp.Reject != filescan.RejectNone {
		log.Printf("attachment %s of job %s rejected by inspection: %s (%q)", a.ID, a.JobID, insp.Reject, insp.Detail)
		next.ScanStatus, next.RejectReason = scanRejected, string(insp.Reject)
		return &next, nil
	}
	res, err := u.scanner.Scan(ctx, bytes.NewReader(data))
	switch {
	case errors.Is(err, filescan.ErrSizeLimit):
		next.ScanStatus, next.RejectReason = scanRejected, "size"
	case err != nil:
		log.Printf("attachment %s: scan: %v", a.ID, err)
		return nil, ErrScanUnavailable
	case res.Infected:
		next.ScanStatus, next.RejectReason = scanRejected, malware(a, res, "upload")
	default:
		stored := data
		if a.Purpose == purposeLogo || isImageMIME(insp.MIME) {
			// An image waits for moderation (ADR-035): a logo is stored as the PNG made from it, a brief
			// image as uploaded; either way ai-service judges a small JPEG copy in staging.
			thumb, logo, reason := u.imageCopies(a, data)
			if reason != "" {
				next.ScanStatus, next.RejectReason = scanRejected, reason
				return &next, nil
			}
			if a.Purpose == purposeLogo {
				stored, next.MimeType = logo, "image/png"
			}
			if err := u.blob.Put(ctx, u.cfg.StagingBucket, moderationKey(a.ID), thumb); err != nil {
				return nil, err
			}
			next.Moderation, next.ModerationRequestedAt = moderationPending, next.ScannedAt
		}
		sealed, err := crypto.Seal(u.cfg.DataKey, stored)
		if err != nil {
			return nil, err
		}
		if err = u.blob.Put(ctx, u.cfg.AttachBucket, a.StorageKey, sealed); err != nil {
			return nil, err
		}
		next.ScanStatus = scanClean
	}
	return &next, nil
}

// imageCopies decodes a clean image into its moderation copy and, for a logo, the stored PNG. An image
// that does not decode is type_mismatch, one over the pixel or byte caps of go-imaging is size; neither
// is a strike.
func (u *AttachmentUsecase) imageCopies(a *entity.Attachment, data []byte) (thumb, logo []byte, reason string) {
	t, _, err := imaging.Gallery(data)
	if err == nil && a.Purpose == purposeLogo {
		var l imaging.Variant
		l, err = imaging.Logo(data)
		logo = l.Data
	}
	switch {
	case errors.Is(err, imaging.ErrTooLarge):
		reason = "size"
	case err != nil:
		reason = "type_mismatch"
	}
	if reason != "" {
		log.Printf("attachment %s of job %s rejected: image: %v", a.ID, a.JobID, err)
	}
	return t.Data, logo, reason
}

// requestModeration enqueues image.moderate for a pending image: ai-service fetches the moderation copy
// with a presigned GET and answers on image.moderated.job.
func (u *AttachmentUsecase) requestModeration(ctx context.Context, tx *repository.Tx, a *entity.Attachment) error {
	url, err := u.blob.PresignGet(ctx, u.cfg.StagingBucket, moderationKey(a.ID), moderationTTL)
	if err != nil {
		return err
	}
	payload, err := json.Marshal(map[string]any{"event_id": uuid.New(), "kind": "job", "ref_id": a.ID,
		"parent_id": a.JobID, "image_url": url, "occurred_at": u.now()})
	if err != nil {
		return err
	}
	return tx.Enqueue(ctx, queue.ExchangePlatformEvents, queue.TopicImageModerate, payload)
}

// HandleModerated is the consumer handler of image.moderated.job; a payload without ids is dropped.
func (u *AttachmentUsecase) HandleModerated(ctx context.Context, body []byte) error {
	var m struct {
		RefID    uuid.UUID `json:"ref_id"`
		ParentID uuid.UUID `json:"parent_id"`
		Verdict  string    `json:"verdict"`
	}
	if err := json.Unmarshal(body, &m); err != nil || m.RefID == uuid.Nil || m.ParentID == uuid.Nil {
		return fmt.Errorf("AttachmentUsecase.HandleModerated: %w: bad payload", queue.ErrPermanent)
	}
	if err := u.ApplyModeration(ctx, m.ParentID, m.RefID, m.Verdict); err != nil {
		return fmt.Errorf("AttachmentUsecase.HandleModerated: %w", err)
	}
	return nil
}

// ApplyModeration records ai-service's verdict on a pending image. safe approves it, and an approved
// logo becomes the job's logo (the one it replaces is removed); nsfw rejects it as inappropriate, no
// strike, and drops its bytes. error changes nothing: the sweep asks again. A verdict for a file that
// is removed, unknown or no longer pending is acknowledged and ignored (a redelivery or a late answer).
func (u *AttachmentUsecase) ApplyModeration(ctx context.Context, jobID, id uuid.UUID, verdict string) error {
	switch verdict {
	case "safe", "nsfw":
	case "error":
		return nil
	default:
		return fmt.Errorf("AttachmentUsecase.ApplyModeration: %w: verdict %q", queue.ErrPermanent, verdict)
	}
	var a *entity.Attachment
	replaced := ""
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		if _, err := lockJob(ctx, tx, jobID); err != nil { // job first, the lock order of Remove
			return err
		}
		locked, err := lockAttachment(ctx, tx, jobID, id)
		if err != nil || locked.Moderation != moderationPending {
			return err
		}
		a = locked
		if verdict == "nsfw" {
			a.Moderation, a.ScanStatus, a.RejectReason = moderationRejected, scanRejected, "inappropriate"
		} else if a.Moderation = moderationApproved; a.Purpose == purposeLogo {
			if replaced, err = tx.SetJobLogo(ctx, jobID, a.ID, u.now()); err != nil {
				return err
			}
		}
		return tx.SaveAttachment(ctx, a)
	})
	if errors.Is(err, ErrNotFound) || (err == nil && a == nil) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("AttachmentUsecase.ApplyModeration: %w", err)
	}
	u.dropKey(ctx, u.cfg.StagingBucket, moderationKey(id))
	if a.Moderation == moderationRejected {
		log.Printf("attachment %s of job %s rejected by image moderation", a.ID, a.JobID)
		u.drop(ctx, u.cfg.AttachBucket, a)
	}
	if replaced != "" {
		u.dropKey(ctx, u.cfg.AttachBucket, replaced)
	}
	return nil
}

// SweepPending asks again about images whose moderation request is older than ModerationRetryAfter
// (ai-service was down, or its answer was lost). The moderation copy is made again from the sealed
// file if staging expired it. It returns how many requests it sent.
func (u *AttachmentUsecase) SweepPending(ctx context.Context, now time.Time) (int, error) {
	n := 0
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		stale, err := tx.LockStaleModeration(ctx, now.Add(-u.cfg.ModerationRetryAfter), sweepBatch)
		if err != nil {
			return err
		}
		for i := range stale {
			a := &stale[i]
			if err := u.restoreModerationCopy(ctx, a); err != nil {
				log.Printf("attachment %s: moderation copy: %v", a.ID, err)
				continue
			}
			a.ModerationRequestedAt = ptr(now)
			if err := tx.SaveAttachment(ctx, a); err != nil {
				return err
			}
			if err := u.requestModeration(ctx, tx, a); err != nil {
				return err
			}
			n++
		}
		return nil
	})
	if err != nil {
		return 0, fmt.Errorf("AttachmentUsecase.SweepPending: %w", err)
	}
	return n, nil
}

// restoreModerationCopy puts the moderation copy back into staging if it is gone.
func (u *AttachmentUsecase) restoreModerationCopy(ctx context.Context, a *entity.Attachment) error {
	_, err := u.blob.Get(ctx, u.cfg.StagingBucket, moderationKey(a.ID), imaging.MaxBytes)
	if !errors.Is(err, storage.ErrNotFound) {
		return err
	}
	sealed, err := u.blob.Get(ctx, u.cfg.AttachBucket, a.StorageKey, u.cfg.MaxBytes+64)
	if err != nil {
		return err
	}
	data, err := crypto.Open(u.cfg.DataKey, sealed)
	if err != nil {
		return err
	}
	thumb, _, err := imaging.Gallery(data)
	if err != nil {
		return err
	}
	return u.blob.Put(ctx, u.cfg.StagingBucket, moderationKey(a.ID), thumb.Data)
}

// Logo returns the approved logo of a public job to anyone (D8): no readAccess, no download slot and
// no re-scan, the bytes are a PNG the server made. Anything else is ErrNotFound.
func (u *AttachmentUsecase) Logo(ctx context.Context, jobID uuid.UUID) (*entity.Attachment, []byte, error) {
	j, err := u.store.JobByID(ctx, jobID)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && j.LogoID == nil) { // nil unless the job is public
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Logo: %w", err)
	}
	a, err := u.store.AttachmentByID(ctx, jobID, *j.LogoID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Logo: %w", err)
	}
	if a.Purpose != purposeLogo || a.ScanStatus != scanClean || a.Moderation != moderationApproved {
		return nil, nil, ErrNotFound
	}
	sealed, err := u.blob.Get(ctx, u.cfg.AttachBucket, a.StorageKey, maxLogoBytes+64)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Logo: %w", err)
	}
	data, err := crypto.Open(u.cfg.DataKey, sealed)
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Logo: %w", err)
	}
	return a, data, nil
}

// moderationKey is the staging key of an image's moderation copy.
func moderationKey(id uuid.UUID) string { return "moderation/" + id.String() + ".jpg" }

// isImageName reports whether a file name has an image extension go-imaging decodes.
func isImageName(name string) bool {
	switch strings.ToLower(path.Ext(name)) {
	case ".png", ".jpg", ".jpeg", ".webp":
		return true
	}
	return false
}

// isImageMIME reports whether a sniffed type is an image go-imaging decodes.
func isImageMIME(mime string) bool {
	return mime == "image/png" || mime == "image/jpeg" || mime == "image/webp"
}

// Remove soft-deletes one of the owner's files in any scan state and drops
// its staging and sealed objects. A removed malicious file still counts as a strike.
func (u *AttachmentUsecase) Remove(ctx context.Context, v Viewer, jobID, id uuid.UUID) error {
	if !v.isClient() {
		return ErrForbidden
	}
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, jobID)
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		a, err := lockAttachment(ctx, tx, jobID, id)
		if err != nil {
			return err
		}
		if contractFile(a.Purpose) { // the freelancer's, removed through its contract route only
			return ErrNotFound
		}
		if a.Purpose == purposeNDA {
			// a published version's PDF is what freelancers signed; the draft's choice is cleared first
			inUse, err := tx.NDAFileInUse(ctx, a.ID)
			if err != nil {
				return err
			}
			if inUse || sameID(j.NDAFileID, &a.ID) {
				return ErrInvalidState
			}
		}
		if a.Purpose == purposeLogo {
			if err = tx.ClearJobLogo(ctx, jobID, a.ID); err != nil {
				return err
			}
		}
		// Objects go first, inside the tx: a storage error rolls back, so a retry still finds the row.
		objects := [][2]string{{u.cfg.StagingBucket, a.StorageKey}, {u.cfg.AttachBucket, a.StorageKey}}
		if a.Moderation != "" {
			objects = append(objects, [2]string{u.cfg.StagingBucket, moderationKey(a.ID)})
		}
		for _, o := range objects {
			if err = u.blob.Remove(ctx, o[0], o[1]); err != nil {
				return err
			}
		}
		a.DeletedAt = ptr(u.now())
		return tx.SaveAttachment(ctx, a)
	})
	if err != nil {
		return fmt.Errorf("AttachmentUsecase.Remove: %w", err)
	}
	return nil
}

// Content returns the plaintext of a clean file to whoever may read the details
// of its job (readAccess, the rule of JobUsecase.Get); any other file is
// ErrNotFound. The job gate runs before the file lookup, so a reader who has not
// signed the NDA of a confidential job gets ErrNDARequired whether or not the
// file id exists. A file last scanned more than RescanAfter ago is scanned again
// first. Each download of an nda job's file by anyone but its owner is logged just
// before the bytes are returned (logRead); no log, no bytes. Response headers are
// the handler's job.
func (u *AttachmentUsecase) Content(ctx context.Context, v *Viewer, jobID, id uuid.UUID) (*entity.Attachment, []byte, error) {
	j, err := u.store.JobByID(ctx, jobID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Content: %w", err)
	}
	access, err := readAccess(ctx, u.store, j, v)
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Content: %w", err)
	}
	switch access {
	case AccessNone:
		return nil, nil, ErrNotFound
	case AccessSummary:
		return nil, nil, ErrNDARequired
	}
	a, err := u.store.AttachmentByID(ctx, jobID, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Content: %w", err)
	}
	// the NDA file is served by NDAFile only, a contract's file by its contract route only
	if a.ScanStatus != scanClean || a.Purpose == purposeNDA || contractFile(a.Purpose) {
		return nil, nil, ErrNotFound
	}
	if access != AccessOwner && a.Moderation != "" && a.Moderation != moderationApproved {
		return nil, nil, ErrNotFound // an image not yet approved is the owner's alone (ADR-035)
	}
	a, data, err := u.openClean(ctx, a)
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Content: %w", err)
	}
	if err := logRead(ctx, u.store, j, access, v, a, u.now()); err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Content: %w", err)
	}
	return a, data, nil
}

// openClean reads and opens the sealed copy of a clean file, scanning it again first when its last
// scan is older than RescanAfter. A copy gone meanwhile, or rejected by the rescan, is ErrNotFound.
func (u *AttachmentUsecase) openClean(ctx context.Context, a *entity.Attachment) (*entity.Attachment, []byte, error) {
	// ponytail: whole file in memory (≤ 50MB), stream when limits grow
	sealed, err := u.blob.Get(ctx, u.cfg.AttachBucket, a.StorageKey, u.cfg.MaxBytes+64)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, nil, ErrNotFound // removed after we read the row
	}
	if err != nil {
		return nil, nil, err
	}
	data, err := crypto.Open(u.cfg.DataKey, sealed)
	if err != nil {
		return nil, nil, err
	}
	if now := u.now(); a.ScannedAt == nil || now.Sub(*a.ScannedAt) > u.cfg.RescanAfter {
		if a, err = u.rescan(ctx, a, data, now); err != nil {
			return nil, nil, err
		}
	}
	return a, data, nil
}

// rescan scans a stale clean file again. Infected or over clamd's size limit
// ⇒ rejected (scanned_at = now, so it is no strike), sealed copy dropped,
// ErrNotFound; a clamd limit (Heuristics.Limits.*: the scan could not finish)
// and other scanner errors ⇒ ErrScanUnavailable, the file is kept but not
// served (ruling 41); clean ⇒ scanned_at moves on.
func (u *AttachmentUsecase) rescan(ctx context.Context, a *entity.Attachment, data []byte, now time.Time) (*entity.Attachment, error) {
	res, err := u.scanner.Scan(ctx, bytes.NewReader(data))
	reason := ""
	switch {
	case errors.Is(err, filescan.ErrSizeLimit):
		reason = "size"
	case err != nil:
		log.Printf("attachment %s: rescan: %v", a.ID, err)
		return nil, ErrScanUnavailable
	case res.Infected && strings.HasPrefix(res.Signature, "Heuristics.Limits."):
		log.Printf("attachment %s: rescan hit a clamd limit (%s); kept, not served", a.ID, res.Signature)
		return nil, ErrScanUnavailable
	case res.Infected:
		reason = malware(a, res, "rescan")
	}
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		locked, err := lockAttachment(ctx, tx, a.JobID, a.ID)
		if err != nil {
			return err
		}
		if locked.ScanStatus != scanClean {
			return ErrNotFound // rejected meanwhile
		}
		locked.ScannedAt = ptr(now)
		if reason != "" {
			locked.ScanStatus, locked.RejectReason = scanRejected, reason
		}
		a = locked
		return tx.SaveAttachment(ctx, a)
	})
	if err != nil {
		return nil, err
	}
	if reason != "" {
		u.drop(ctx, u.cfg.AttachBucket, a)
		return nil, ErrNotFound
	}
	return a, nil
}

// malware logs a malware verdict for the security team and returns the
// reject reason. The signature stays in this log line, never in a response.
func malware(a *entity.Attachment, res filescan.Result, when string) string {
	log.Printf("SECURITY: job attachment rejected by malware scan (%s): signature=%q job=%s account=%s attachment=%s",
		when, res.Signature, a.JobID, a.UploadedBy, a.ID)
	if res.Heuristic() {
		return "heuristic"
	}
	return "infected"
}

// find reads a live job and one of its live files; either missing is ErrNotFound.
func (u *AttachmentUsecase) find(ctx context.Context, jobID, id uuid.UUID) (*entity.Job, *entity.Attachment, error) {
	j, err := u.store.JobByID(ctx, jobID)
	var a *entity.Attachment
	if err == nil {
		a, err = u.store.AttachmentByID(ctx, jobID, id)
	}
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	return j, a, err
}

// lockAttachment locks a live file, mapping "no such row" onto ErrNotFound.
func lockAttachment(ctx context.Context, tx *repository.Tx, jobID, id uuid.UUID) (*entity.Attachment, error) {
	a, err := tx.LockAttachment(ctx, jobID, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	return a, err
}

// drop removes an object best-effort: staging expires on its own and a
// sealed copy without a clean row is never served. It runs after a commit, so
// a client hanging up (cancelled ctx) must not skip it.
func (u *AttachmentUsecase) drop(ctx context.Context, bucket string, a *entity.Attachment) {
	u.dropKey(ctx, bucket, a.StorageKey)
}

func (u *AttachmentUsecase) dropKey(ctx context.Context, bucket, key string) {
	if err := u.blob.Remove(context.WithoutCancel(ctx), bucket, key); err != nil {
		log.Printf("attachment: remove %s from %s: %v", key, bucket, err)
	}
}

// NDAFile returns the PDF of a file-mode NDA (version 0 = the current one, or the
// owner's draft) to whoever may read the NDA at all, signed or not: the NDA has to be
// read before it is signed (ADR-014 checklist 6). It opens nothing else; brief files
// still need a signature (Content). Every download by anyone but the owner, moderators
// and unsigned readers included, is logged as download_nda just before the bytes are
// returned (C4); no log, no bytes. Version access is versionFor's. A download is
// always someone's: without a viewer the file does not exist.
func (u *AttachmentUsecase) NDAFile(ctx context.Context, v *Viewer, jobID uuid.UUID, version int) (*entity.Attachment, []byte, error) {
	if v == nil {
		return nil, nil, ErrNotFound
	}
	j, err := u.store.JobByID(ctx, jobID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.NDAFile: %w", err)
	}
	access, err := readAccess(ctx, u.store, j, v)
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.NDAFile: %w", err)
	}
	if access == AccessNone || j.Visibility != visNDA {
		return nil, nil, ErrNotFound
	}
	fileID := j.NDAFileID
	if len(j.NDAHash) > 0 {
		var signed []int
		if v != nil {
			if signed, err = u.store.SignedVersions(ctx, j.ID, v.AccountID); err != nil {
				return nil, nil, fmt.Errorf("AttachmentUsecase.NDAFile: %w", err)
			}
		}
		ver, err := versionFor(ctx, u.store, j, v, access, signed, version)
		if err != nil {
			return nil, nil, fmt.Errorf("AttachmentUsecase.NDAFile: %w", err)
		}
		fileID = ver.FileID
	} else if version != 0 {
		return nil, nil, ErrNotFound
	}
	if fileID == nil {
		return nil, nil, ErrNotFound
	}
	a, err := u.store.AttachmentByID(ctx, jobID, *fileID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.NDAFile: %w", err)
	}
	if a.Purpose != purposeNDA || a.ScanStatus != scanClean {
		return nil, nil, ErrNotFound
	}
	sealed, err := u.blob.Get(ctx, u.cfg.AttachBucket, a.StorageKey, u.cfg.MaxBytes+64)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.NDAFile: %w", err)
	}
	data, err := crypto.Open(u.cfg.DataKey, sealed)
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.NDAFile: %w", err)
	}
	if now := u.now(); a.ScannedAt == nil || now.Sub(*a.ScannedAt) > u.cfg.RescanAfter {
		if a, err = u.rescan(ctx, a, data, now); err != nil {
			return nil, nil, fmt.Errorf("AttachmentUsecase.NDAFile: %w", err)
		}
	}
	if access != AccessOwner {
		e := &entity.AccessEntry{ID: uuid.New(), JobID: j.ID, AccountID: v.AccountID, AttachmentID: &a.ID,
			Action: actionDownloadNDA, ContentHash: a.ContentHash, At: u.now(), IP: cleanIP(v.IP)}
		if err := u.store.LogAccess(ctx, e, 0); err != nil {
			return nil, nil, fmt.Errorf("AttachmentUsecase.NDAFile: %w", err)
		}
	}
	return a, data, nil
}

// contractFile reports whether a file belongs to a contract (a delivery, a payment proof, a payee
// QR) rather than to the job's brief. Those files have their own routes with uploader and sharing
// rules, so the brief routes must neither serve, complete nor remove them: the job's client could
// otherwise delete the freelancer's transfer proof or read their bank QR.
func contractFile(purpose string) bool {
	return purpose == purposeDelivery || purpose == purposePaymentProof || purpose == purposePayeeQR
}
