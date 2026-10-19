package usecase

import (
	"bytes"
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/storage"
)

// Attachment scan statuses (CHECK constraint of job.attachments).
const (
	scanPending  = "pending"
	scanClean    = "clean"
	scanRejected = "rejected"
)

// Blob is object storage (storage.MinIO; a fake in tests).
type Blob interface {
	PresignPut(ctx context.Context, bucket, key string, ttl time.Duration) (string, error)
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
}

// completeWindow is how long after Submit a file may still be completed
// (the staging bucket expires its objects after a day).
const completeWindow = 24 * time.Hour

// AttachmentRequest is what the client declares before uploading.
type AttachmentRequest struct {
	Filename string
	Size     int64  // bytes
	SHA256   string // hex digest, verified on Complete
	Purpose  string // "" or brief: part of the brief; nda: the job's PDF NDA (ADR-014)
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
	case purpose != purposeBrief && purpose != purposeNDA:
		fields["purpose"] = "must be one of: brief, nda"
	case purpose == purposeNDA && !strings.HasSuffix(strings.ToLower(name), ".pdf"):
		fields["filename"] = "an NDA file must be a .pdf"
	case name == "" || !filescan.AllowedExt(name):
		fields["filename"] = "must end in .pdf, .png, .jpg, .jpeg, .webp, .docx or .zip"
	}
	if in.Size < 1 || in.Size > u.cfg.MaxBytes {
		fields["size"] = fmt.Sprintf("must be 1 to %d bytes", u.cfg.MaxBytes)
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
		n, err := tx.CountAttachments(ctx, jobID)
		if err != nil {
			return err
		}
		if n >= u.cfg.MaxFiles {
			return ErrAttachmentLimit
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
	if !v.isClient() {
		return nil, ErrForbidden
	}
	j, a, err := u.find(ctx, jobID, id)
	if err != nil {
		return nil, fmt.Errorf("AttachmentUsecase.Complete: %w", err)
	}
	if j.ClientID != v.AccountID {
		return nil, ErrNotFound
	}
	if a.ScanStatus != scanPending {
		return a, nil
	}
	// Staging objects expire after a day; an older declaration is a stale tab.
	if u.now().Sub(a.CreatedAt) > completeWindow {
		return nil, fmt.Errorf("AttachmentUsecase.Complete: %w: upload window expired", ErrUploadMismatch)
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
			return nil, fmt.Errorf("AttachmentUsecase.Complete: %w", err)
		}
		if done.ScanStatus != scanPending {
			return done, nil // finished meanwhile, staging already cleaned
		}
		return nil, fmt.Errorf("AttachmentUsecase.Complete: %w: nothing was uploaded yet", ErrUploadMismatch)
	}
	if err != nil {
		return nil, fmt.Errorf("AttachmentUsecase.Complete: %w", err)
	}
	sum := sha256.Sum256(data)
	if int64(len(data)) != a.SizeBytes || !bytes.Equal(sum[:], a.ContentHash) {
		return nil, fmt.Errorf("AttachmentUsecase.Complete: %w: got %d bytes, sha256 %x", ErrUploadMismatch, len(data), sum)
	}
	next, err := u.verdict(ctx, a, data)
	if err != nil {
		return nil, fmt.Errorf("AttachmentUsecase.Complete: %w", err)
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
		return tx.SaveAttachment(ctx, a)
	})
	if next.ScanStatus == scanClean && (err != nil || a.ScanStatus != scanClean) {
		u.drop(ctx, u.cfg.AttachBucket, a) // our sealed copy has no clean row behind it (removed, or lost the race)
	}
	if err != nil {
		return nil, fmt.Errorf("AttachmentUsecase.Complete: %w", err)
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
		sealed, err := crypto.Seal(u.cfg.DataKey, data)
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
		// Objects go first, inside the tx: a storage error rolls back, so a retry still finds the row.
		for _, bucket := range []string{u.cfg.StagingBucket, u.cfg.AttachBucket} {
			if err = u.blob.Remove(ctx, bucket, a.StorageKey); err != nil {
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
	if a.ScanStatus != scanClean || a.Purpose == purposeNDA { // the NDA file is served by NDAFile only
		return nil, nil, ErrNotFound
	}
	// ponytail: whole file in memory (≤ 50MB), stream when limits grow
	sealed, err := u.blob.Get(ctx, u.cfg.AttachBucket, a.StorageKey, u.cfg.MaxBytes+64)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, nil, ErrNotFound // removed after we read the row
	}
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Content: %w", err)
	}
	data, err := crypto.Open(u.cfg.DataKey, sealed)
	if err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Content: %w", err)
	}
	if now := u.now(); a.ScannedAt == nil || now.Sub(*a.ScannedAt) > u.cfg.RescanAfter {
		if a, err = u.rescan(ctx, a, data, now); err != nil {
			return nil, nil, fmt.Errorf("AttachmentUsecase.Content: %w", err)
		}
	}
	if err := logRead(ctx, u.store, j, access, v, a, u.now()); err != nil {
		return nil, nil, fmt.Errorf("AttachmentUsecase.Content: %w", err)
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
	if err := u.blob.Remove(context.WithoutCancel(ctx), bucket, a.StorageKey); err != nil {
		log.Printf("attachment %s: remove from %s: %v", a.ID, bucket, err)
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
