package usecase

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/scan"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/storage"
)

// Blob is object storage (storage.MinIO; a fake in tests).
type Blob interface {
	PresignPut(ctx context.Context, bucket, key string, ttl time.Duration) (string, error)
	Get(ctx context.Context, bucket, key string, max int64) ([]byte, error)
	Put(ctx context.Context, bucket, key string, data []byte) error
	Remove(ctx context.Context, bucket, key string) error
}

// Scanner is the malware scanner (scan.Clamd; a fake in tests).
type Scanner interface {
	Scan(ctx context.Context, r io.Reader) (scan.Result, error)
}

// EvidenceSettings are the evidence limits and buckets ([GIẢ ĐỊNH] values in ADR-006).
type EvidenceSettings struct {
	StagingBucket  string
	EvidenceBucket string
	MaxBytes       int64 // per file
	MaxFiles       int   // files per party per case
	UploadTTL      time.Duration
	DataKey        []byte // AES-256 key sealing files at rest
}

// EvidenceUsecase handles evidence: presigned upload, verification (hash,
// real MIME, malware scan), sealed storage and audited viewing.
type EvidenceUsecase struct {
	store   *repository.Store
	blob    Blob
	scanner Scanner
	cfg     EvidenceSettings
	linkKey []byte // signs 60s staff links; derived from DataKey
	now     func() time.Time
}

// NewEvidenceUsecase returns an EvidenceUsecase.
func NewEvidenceUsecase(store *repository.Store, blob Blob, scanner Scanner, cfg EvidenceSettings) *EvidenceUsecase {
	m := hmac.New(sha256.New, cfg.DataKey)
	m.Write([]byte("dispute-evidence-link-v1"))
	return &EvidenceUsecase{store: store, blob: blob, scanner: scanner, cfg: cfg, linkKey: m.Sum(nil), now: time.Now}
}

// EvidenceRequest is what a party submits.
type EvidenceRequest struct {
	Kind             string // file | screenshot | text | link
	Filename         string // file, screenshot
	Size             int64  // file, screenshot: declared bytes
	SHA256           string // file, screenshot: declared hex digest, verified on complete
	Text             string // text
	URL              string // link (not fetched)
	Visibility       string // parties_and_staff (default) | staff_only
	VisibilityReason string // staff_only: why (D5)
}

// EvidenceUpload is a created evidence item; UploadURL is set for files.
type EvidenceUpload struct {
	Evidence  *entity.Evidence
	UploadURL string
	ExpiresAt *time.Time
}

// imageMIME are the sniffed types a screenshot may have.
var imageMIME = map[string]bool{"image/png": true, "image/jpeg": true, "image/gif": true, "image/webp": true}

func evidenceParty(role string) string {
	if role == roleAdmin {
		return roleModerator // evidence.party has no 'admin'
	}
	return role
}

// Submit validates and records an evidence item. Text and links are final at
// once; files get a presigned PUT and stay pending until Complete verifies them.
func (u *EvidenceUsecase) Submit(ctx context.Context, v Viewer, caseNo string, in EvidenceRequest) (*EvidenceUpload, error) {
	e := &entity.Evidence{ID: uuid.New(), Kind: in.Kind, Visibility: in.Visibility, VisibilityReason: strings.TrimSpace(in.VisibilityReason)}
	if e.Visibility == "" {
		e.Visibility = "parties_and_staff"
	}
	switch {
	case e.Visibility != "parties_and_staff" && e.Visibility != "staff_only":
		return nil, fmt.Errorf("%w: unknown visibility", ErrValidation)
	case e.Visibility == "staff_only" && (len([]rune(e.VisibilityReason)) < 10 || len([]rune(e.VisibilityReason)) > 500):
		return nil, fmt.Errorf("%w: staff_only needs a 10–500 character reason", ErrValidation)
	case e.Visibility == "parties_and_staff":
		e.VisibilityReason = ""
	}
	isFile := false
	switch in.Kind {
	case "text":
		t := strings.TrimSpace(in.Text)
		if n := len([]rune(t)); n < 1 || n > 10000 {
			return nil, fmt.Errorf("%w: text must be 1–10000 characters", ErrValidation)
		}
		e.Text, e.ScanStatus = t, "clean"
		sum := sha256.Sum256([]byte(t))
		e.ContentHash = sum[:]
	case "link":
		p, err := url.Parse(strings.TrimSpace(in.URL))
		if err != nil || (p.Scheme != "https" && p.Scheme != "http") || p.Host == "" || len(in.URL) > 2000 {
			return nil, fmt.Errorf("%w: url must be an http(s) link of at most 2000 characters", ErrValidation)
		}
		e.URL, e.ScanStatus = p.String(), "clean"
		sum := sha256.Sum256([]byte(e.URL))
		e.ContentHash = sum[:]
	case "file", "screenshot":
		isFile = true
		name := cleanFilename(in.Filename)
		digest, err := hex.DecodeString(strings.ToLower(in.SHA256))
		switch {
		case name == "":
			return nil, fmt.Errorf("%w: filename is required", ErrValidation)
		case in.Size < 1 || in.Size > u.cfg.MaxBytes:
			return nil, fmt.Errorf("%w: size must be 1–%d bytes", ErrValidation, u.cfg.MaxBytes)
		case err != nil || len(digest) != sha256.Size:
			return nil, fmt.Errorf("%w: sha256 must be 64 hex characters", ErrValidation)
		}
		e.Filename, e.SizeBytes, e.ContentHash, e.ScanStatus = name, in.Size, digest, "pending"
	default:
		return nil, fmt.Errorf("%w: kind must be file, screenshot, text or link", ErrValidation)
	}

	now := u.now().UTC().Truncate(time.Microsecond)
	e.CreatedAt = now
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		c, role, err := lockForViewer(ctx, tx, v, caseNo)
		if err != nil {
			return err
		}
		if closedStatuses[c.Status] {
			return ErrInvalidState
		}
		id := v.AccountID
		e.CaseID, e.SubmittedBy, e.Party = c.ID, &id, evidenceParty(role)
		if isFile {
			n, err := tx.CountFiles(ctx, c.ID, e.Party)
			if err != nil {
				return err
			}
			if n >= u.cfg.MaxFiles {
				return ErrEvidenceLimit
			}
			e.StorageKey = "cases/" + c.ID.String() + "/" + e.ID.String()
		}
		if err := tx.InsertEvidence(ctx, e); err != nil {
			return err
		}
		if isFile {
			return nil // chained once verified (Complete)
		}
		return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: "evidence_added", Actor: actorOf(role),
			ActorID: &id, Payload: e.ContentHash, Summary: "Evidence added (" + e.Kind + ")"}, now)
	})
	if err != nil {
		return nil, fmt.Errorf("EvidenceUsecase.Submit: %w", err)
	}
	out := &EvidenceUpload{Evidence: e}
	if isFile {
		link, err := u.blob.PresignPut(ctx, u.cfg.StagingBucket, e.StorageKey, u.cfg.UploadTTL)
		if err != nil {
			return nil, fmt.Errorf("EvidenceUsecase.Submit: %w", err)
		}
		exp := now.Add(u.cfg.UploadTTL)
		out.UploadURL, out.ExpiresAt = link, &exp
	}
	return out, nil
}

// cleanFilename keeps a safe display name: base name, no control characters.
func cleanFilename(s string) string {
	s = path.Base(strings.ReplaceAll(strings.TrimSpace(s), "\\", "/"))
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == '"' {
			return -1
		}
		return r
	}, s)
	if s == "." || s == "/" {
		return ""
	}
	if r := []rune(s); len(r) > 200 {
		s = string(r[:200])
	}
	return s
}

func lockForViewer(ctx context.Context, tx *repository.Tx, v Viewer, caseNo string) (*entity.Case, string, error) {
	c, err := tx.LockCase(ctx, caseNo)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, "", ErrNotFound
	}
	if err != nil {
		return nil, "", err
	}
	role, err := roleFor(ctx, tx, c, v)
	if err != nil {
		return nil, "", err
	}
	if role == "" {
		return nil, "", ErrNotFound
	}
	return c, role, nil
}

// Complete verifies an uploaded file against what was declared, sniffs its
// real MIME type (never the client's Content-Type), scans it and stores it
// sealed. Scanner trouble leaves it pending (503, retry): a file is never
// passed unscanned. A size/hash mismatch also leaves it pending so the party
// can PUT the right file again while the URL is valid.
func (u *EvidenceUsecase) Complete(ctx context.Context, v Viewer, caseNo string, id uuid.UUID) (*entity.Evidence, error) {
	c, e, err := u.readOwn(ctx, v, caseNo, id)
	if err != nil {
		return nil, err
	}
	if e.ScanStatus != "pending" {
		return e, nil // already done (retry of a finished request)
	}
	// ponytail: whole file in memory (≤ MaxBytes, 50MB); stream when uploads grow.
	data, err := u.blob.Get(ctx, u.cfg.StagingBucket, e.StorageKey, u.cfg.MaxBytes)
	if errors.Is(err, storage.ErrNotFound) {
		return nil, fmt.Errorf("%w: nothing was uploaded yet", ErrUploadMismatch)
	}
	if err != nil {
		return nil, fmt.Errorf("EvidenceUsecase.Complete: %w", err)
	}
	sum := sha256.Sum256(data)
	if int64(len(data)) != e.SizeBytes || !bytes.Equal(sum[:], e.ContentHash) {
		return nil, fmt.Errorf("%w: got %d bytes, sha256 %x", ErrUploadMismatch, len(data), sum)
	}
	mime := http.DetectContentType(data)
	if e.Kind == "screenshot" && !imageMIME[mime] {
		return nil, fmt.Errorf("%w: a screenshot must be a PNG, JPEG, GIF or WebP image (got %s)", ErrValidation, mime)
	}
	res, err := u.scanner.Scan(ctx, bytes.NewReader(data))
	if errors.Is(err, scan.ErrSizeLimit) {
		return nil, fmt.Errorf("%w: file too large for the scanner", ErrValidation)
	}
	if err != nil {
		log.Printf("evidence %s: scan: %v", e.ID, err)
		return nil, ErrScanUnavailable
	}
	verdict := "clean"
	if res.Infected {
		verdict = "infected"
		log.Printf("evidence %s infected: %s", e.ID, res.Signature)
	} else {
		sealed, err := crypto.Seal(u.cfg.DataKey, data)
		if err != nil {
			return nil, fmt.Errorf("EvidenceUsecase.Complete: %w", err)
		}
		if err := u.blob.Put(ctx, u.cfg.EvidenceBucket, e.StorageKey, sealed); err != nil {
			return nil, fmt.Errorf("EvidenceUsecase.Complete: %w", err)
		}
	}
	now := u.now().UTC().Truncate(time.Microsecond)
	err = u.store.InTx(ctx, func(tx *repository.Tx) error {
		_, role, err := lockForViewer(ctx, tx, v, caseNo)
		if err != nil {
			return err
		}
		locked, err := tx.LockEvidence(ctx, c.ID, id)
		if err != nil {
			return err
		}
		if locked.ScanStatus != "pending" {
			e = locked // a concurrent Complete won
			return nil
		}
		e.MimeType, e.ScanStatus = mime, verdict
		if err := tx.SaveScan(ctx, e); err != nil {
			return err
		}
		action, summary := "evidence_added", "Evidence added ("+e.Kind+")"
		if res.Infected {
			action, summary = "evidence_infected", "Uploaded evidence was rejected by the malware scan"
		}
		who := v.AccountID
		return appendEvent(ctx, tx, c.ID, c.Status, c.Status, Change{Action: action, Actor: actorOf(role),
			ActorID: &who, Payload: e.ContentHash, Summary: summary}, now)
	})
	if err != nil {
		return nil, fmt.Errorf("EvidenceUsecase.Complete: %w", err)
	}
	if err := u.blob.Remove(ctx, u.cfg.StagingBucket, e.StorageKey); err != nil {
		log.Printf("evidence %s: staging cleanup: %v", e.ID, err) // staging expires anyway
	}
	return e, nil
}

// readOwn loads a pending-able evidence item its submitter is completing.
func (u *EvidenceUsecase) readOwn(ctx context.Context, v Viewer, caseNo string, id uuid.UUID) (*entity.Case, *entity.Evidence, error) {
	c, e, _, err := u.read(ctx, v, caseNo, id)
	if err != nil {
		return nil, nil, err
	}
	if e.SubmittedBy == nil || *e.SubmittedBy != v.AccountID || (e.Kind != "file" && e.Kind != "screenshot") {
		return nil, nil, ErrNotFound
	}
	return c, e, nil
}

func (u *EvidenceUsecase) read(ctx context.Context, v Viewer, caseNo string, id uuid.UUID) (*entity.Case, *entity.Evidence, string, error) {
	c, err := u.store.CaseByNo(ctx, caseNo)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil, "", ErrNotFound
	}
	if err != nil {
		return nil, nil, "", fmt.Errorf("EvidenceUsecase: %w", err)
	}
	role, err := roleFor(ctx, u.store, c, v)
	if err != nil {
		return nil, nil, "", fmt.Errorf("EvidenceUsecase: %w", err)
	}
	if role == "" {
		return nil, nil, "", ErrNotFound
	}
	e, err := u.store.EvidenceByID(ctx, c.ID, id)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && !canSee(e, v, role)) {
		return nil, nil, "", ErrNotFound
	}
	if err != nil {
		return nil, nil, "", fmt.Errorf("EvidenceUsecase: %w", err)
	}
	return c, e, role, nil
}

// Content returns a clean evidence file's plaintext to a party or staff.
func (u *EvidenceUsecase) Content(ctx context.Context, v Viewer, caseNo string, id uuid.UUID) (*entity.Evidence, []byte, error) {
	c, e, role, err := u.read(ctx, v, caseNo, id)
	if err != nil {
		return nil, nil, err
	}
	return u.serve(ctx, c.ID, e, v.AccountID, role)
}

// serve decrypts a clean file. Every read is audited first: no audit row,
// no content (DoD §15).
func (u *EvidenceUsecase) serve(ctx context.Context, caseID uuid.UUID, e *entity.Evidence, account uuid.UUID, role string) (*entity.Evidence, []byte, error) {
	if (e.Kind != "file" && e.Kind != "screenshot") || e.ScanStatus != "clean" {
		return nil, nil, ErrNotFound
	}
	sealed, err := u.blob.Get(ctx, u.cfg.EvidenceBucket, e.StorageKey, u.cfg.MaxBytes+64)
	if err != nil {
		return nil, nil, fmt.Errorf("EvidenceUsecase.serve: %w", err)
	}
	data, err := crypto.Open(u.cfg.DataKey, sealed)
	if err != nil {
		return nil, nil, fmt.Errorf("EvidenceUsecase.serve: %w", err)
	}
	if err := u.store.LogEvidenceAccess(ctx, e.ID, caseID, account, role); err != nil {
		return nil, nil, fmt.Errorf("EvidenceUsecase.serve: %w", err)
	}
	return e, data, nil
}

// LinkTTL is how long a staff evidence link works (spec §9.1).
const LinkTTL = 60 * time.Second

// StaffLink issues a 60-second signed link to a clean evidence file, so staff
// can open it in a browser tab (no Authorization header there). The link is
// bound to the staff member: the audit row on opening names them.
func (u *EvidenceUsecase) StaffLink(ctx context.Context, v Viewer, caseNo string, id uuid.UUID) (string, time.Time, error) {
	c, e, role, err := u.read(ctx, v, caseNo, id)
	if err != nil {
		return "", time.Time{}, err
	}
	if !isStaff(role) {
		return "", time.Time{}, ErrForbidden
	}
	if (e.Kind != "file" && e.Kind != "screenshot") || e.ScanStatus != "clean" {
		return "", time.Time{}, ErrNotFound
	}
	exp := u.now().Add(LinkTTL).Truncate(time.Second)
	body := make([]byte, 0, 57)
	body = append(body, c.ID[:]...)
	body = append(body, e.ID[:]...)
	body = append(body, v.AccountID[:]...)
	body = append(body, map[string]byte{roleModerator: 'm', roleAdmin: 'a'}[role])
	body = binary.BigEndian.AppendUint64(body, uint64(exp.Unix())) // #nosec G115 -- a future unix time is positive
	return base64.RawURLEncoding.EncodeToString(body) + "." + base64.RawURLEncoding.EncodeToString(u.linkMAC(body)), exp, nil
}

func (u *EvidenceUsecase) linkMAC(body []byte) []byte {
	m := hmac.New(sha256.New, u.linkKey)
	m.Write(body)
	return m.Sum(nil)
}

// Redeem serves the file behind a staff link. A forged, edited or expired
// token is ErrNotFound; the audit row names the staff member it was issued to.
func (u *EvidenceUsecase) Redeem(ctx context.Context, token string) (*entity.Evidence, []byte, error) {
	b64, sig, ok := strings.Cut(token, ".")
	body, err1 := base64.RawURLEncoding.DecodeString(b64)
	mac, err2 := base64.RawURLEncoding.DecodeString(sig)
	if !ok || err1 != nil || err2 != nil || len(body) != 57 || !hmac.Equal(mac, u.linkMAC(body)) {
		return nil, nil, ErrNotFound
	}
	exp := time.Unix(int64(binary.BigEndian.Uint64(body[49:])), 0) // #nosec G115 -- written by StaffLink
	if !u.now().Before(exp) {
		return nil, nil, ErrNotFound
	}
	caseID, _ := uuid.FromBytes(body[:16])
	evID, _ := uuid.FromBytes(body[16:32])
	account, _ := uuid.FromBytes(body[32:48])
	role := map[byte]string{'m': roleModerator, 'a': roleAdmin}[body[48]]
	e, err := u.store.EvidenceByID(ctx, caseID, evID)
	if errors.Is(err, repository.ErrNotFound) || role == "" {
		return nil, nil, ErrNotFound
	}
	if err != nil {
		return nil, nil, fmt.Errorf("EvidenceUsecase.Redeem: %w", err)
	}
	return u.serve(ctx, caseID, e, account, role)
}
