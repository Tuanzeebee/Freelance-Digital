package usecase

import (
	"bytes"
	"cmp"
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"net/netip"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Access log actions (CHECK constraint of job.access_log).
const (
	actionView        = "view_details"
	actionDownload    = "download"
	actionDownloadNDA = "download_nda" // ADR-014 C4

	purposeBrief = "brief"
	purposeNDA   = "nda"
)

const (
	viewLogDedupe     = time.Hour // one view_details entry per account and job per hour
	maxUserAgentRunes = 512       // CHECK of job.nda_acceptances.user_agent
	accessLogPageSize = 50
)

// NDATerms is one version of a job's NDA as a reader sees it: the text (or, for a PDF,
// the file's name and size), the hash of that exact content (hex, which AcceptNDA
// must send back), and the reader's own signatures. Articles are those of a
// template-mode NDA with the penalty written in, so a page can lay them out.
type NDATerms struct {
	Version        int                 `json:"version"` // 0 = the owner's unpublished draft
	Current        bool                `json:"current"`
	Mode           string              `json:"mode"` // template | file ("template" for P0 nda-v1 too)
	Template       string              `json:"template"`
	Text           string              `json:"text"`
	Articles       []entity.NDAArticle `json:"articles"`
	File           *NDAFileInfo        `json:"file"`
	PenaltyVND     int64               `json:"penalty_vnd"`
	Hash           string              `json:"nda_hash"`
	ConfirmedAt    *time.Time          `json:"confirmed_at"` // when the client confirmed this version
	Accepted       bool                `json:"accepted"`     // the reader signed this version
	SignedVersions []int               `json:"signed_versions"`
}

// NDAFileInfo describes a PDF NDA; the bytes come from NDAFile.
type NDAFileInfo struct {
	Filename   string `json:"filename"`
	SizeBytes  int64  `json:"size_bytes"`
	ScanStatus string `json:"scan_status"`
}

// NDAInput is the NDA part of a job, for a new version (CreateNDAVersion).
type NDAInput struct {
	Mode, Template string
	Articles       []entity.NDAArticle
	PenaltyVND     int64
	FileID         *uuid.UUID
}

// NDAPreview is the content a new version would publish, for the client to confirm.
type NDAPreview struct {
	BaseVersion int       `json:"base_version"`
	Terms       *NDATerms `json:"terms"`
}

// NDA returns one version of the NDA of an nda job (version 0 = the current one) to a
// caller who may read the job at all (readAccess; the route requires an identity, a nil
// viewer is for tests). Viewing it is not logged (ADR-014 D7). The owner of a draft gets
// a preview rendered from the current fields. A published version must render to the
// hash stored for it; when it does not (a template or the rendering code changed) the
// error is internal, because terms that cannot be verified must not be served. Who may
// read which version: versionFor.
func (u *JobUsecase) NDA(ctx context.Context, v *Viewer, jobID uuid.UUID, version int) (*NDATerms, error) {
	j, access, err := u.readable(ctx, v, jobID)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.NDA: %w", err)
	}
	if j.Visibility != visNDA {
		return nil, fmt.Errorf("JobUsecase.NDA: %w", errNoNDA())
	}
	var signed []int
	if v != nil {
		if signed, err = u.store.SignedVersions(ctx, j.ID, v.AccountID); err != nil {
			return nil, fmt.Errorf("JobUsecase.NDA: %w", err)
		}
	}
	if len(j.NDAHash) == 0 { // a draft: only its owner gets here (readAccess)
		if version != 0 {
			return nil, ErrNotFound
		}
		terms, err := draftTerms(ctx, u.store, j)
		if err != nil {
			return nil, fmt.Errorf("JobUsecase.NDA: %w", err)
		}
		return terms, nil
	}
	if j.NDAVersion == 0 {
		// a published hash without its version row: the job column was changed behind the
		// versions' back; serve nothing (500, logged) rather than pretend the NDA is missing
		return nil, fmt.Errorf("JobUsecase.NDA: job %s: NDA hash %x has no version row", j.ID, j.NDAHash)
	}
	ver, err := versionFor(ctx, u.store, j, v, access, signed, version)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.NDA: %w", err)
	}
	terms, err := versionTerms(ctx, u.store, j, ver)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.NDA: %w", err)
	}
	terms.Current = ver.Version == j.NDAVersion
	terms.SignedVersions = append([]int{}, signed...)
	terms.Accepted = slices.Contains(signed, ver.Version)
	return terms, nil
}

// versionFor loads version n of a published NDA (0 = current) if the reader may see it:
// the owner and moderators every version; anyone else the current one and the versions
// they signed themselves (to reread what they agreed to). Any other version is ErrNotFound.
func versionFor(ctx context.Context, s *repository.Store, j *entity.Job, v *Viewer, access Access, signed []int, n int) (*entity.NDAVersion, error) {
	if n == 0 {
		n = j.NDAVersion
	}
	privileged := access == AccessOwner || v != nil && v.isModerator()
	if n != j.NDAVersion && !privileged && !slices.Contains(signed, n) {
		return nil, ErrNotFound
	}
	ver, err := s.NDAVersion(ctx, j.ID, n)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	return ver, err
}

// jobAsOf is j with the NDA fields of version ver, which is what that version renders from.
func jobAsOf(j *entity.Job, ver *entity.NDAVersion) *entity.Job {
	c := *j
	c.NDAMode, c.NDATemplate, c.NDAPenaltyVND, c.NDAExtraTerms = ver.Mode, ver.Template, ver.PenaltyVND, ver.ExtraTerms
	c.NDAArticles, c.NDAFileID = ver.Articles, ver.FileID
	if ver.Template == ndaTemplateV1 {
		c.NDAMode = "" // P0 text
	}
	return &c
}

func versionTerms(ctx context.Context, s *repository.Store, j *entity.Job, ver *entity.NDAVersion) (*NDATerms, error) {
	c := jobAsOf(j, ver)
	terms := &NDATerms{Version: ver.Version, Mode: ver.Mode, Template: ver.Template, PenaltyVND: ver.PenaltyVND,
		Hash: hex.EncodeToString(ver.Hash), ConfirmedAt: ptr(ver.ConfirmedAt), Articles: []entity.NDAArticle{}}
	if c.NDAMode == ndaModeFile {
		a, err := s.AttachmentByID(ctx, j.ID, *c.NDAFileID)
		if err != nil {
			return nil, fmt.Errorf("version %d file: %w", ver.Version, err)
		}
		terms.File = &NDAFileInfo{Filename: a.Filename, SizeBytes: a.SizeBytes, ScanStatus: a.ScanStatus}
		return terms, nil
	}
	text, hash, err := RenderNDA(c)
	if err != nil {
		return nil, err
	}
	if !bytes.Equal(hash, ver.Hash) {
		return nil, fmt.Errorf("job %s: NDA version %d hash %x differs from rendered %x; the %s text was edited", j.ID, ver.Version, ver.Hash, hash, ver.Template)
	}
	terms.Text, terms.Articles = text, filledArticles(c)
	return terms, nil
}

// draftTerms is the owner's preview of an unpublished NDA. A PDF that is still being
// scanned or was rejected has no hash yet; the error says which (ndaFileHash).
func draftTerms(ctx context.Context, s *repository.Store, j *entity.Job) (*NDATerms, error) {
	c := *j
	if c.NDAMode == "" {
		c.NDATemplate = ndaTemplateV1
	}
	terms := &NDATerms{Mode: cmp.Or(c.NDAMode, ndaModeTemplate), Template: c.NDATemplate, PenaltyVND: c.NDAPenaltyVND,
		Current: true, Articles: []entity.NDAArticle{}, SignedVersions: []int{}}
	if c.NDAMode == ndaModeFile {
		if c.NDAFileID == nil {
			return nil, &ValidationError{Fields: map[string]string{"nda_file_id": "required"}}
		}
		a, err := s.AttachmentByID(ctx, j.ID, *c.NDAFileID)
		if errors.Is(err, repository.ErrNotFound) {
			return nil, &ValidationError{Fields: map[string]string{"nda_file_id": "no such NDA file"}}
		}
		if err != nil {
			return nil, err
		}
		terms.File = &NDAFileInfo{Filename: a.Filename, SizeBytes: a.SizeBytes, ScanStatus: a.ScanStatus}
		hash, err := ndaFileHash(a)
		if err != nil {
			return nil, err
		}
		terms.Hash = hex.EncodeToString(hash)
		return terms, nil
	}
	text, hash, err := RenderNDA(&c)
	if err != nil {
		return nil, err
	}
	terms.Text, terms.Hash, terms.Articles = text, hex.EncodeToString(hash), filledArticles(&c)
	return terms, nil
}

// filledArticles are j's articles with the penalty written into the locked ones, as the text has them.
func filledArticles(j *entity.Job) []entity.NDAArticle {
	out := make([]entity.NDAArticle, len(j.NDAArticles))
	for i, a := range j.NDAArticles {
		if a.Locked {
			a.Body = strings.ReplaceAll(a.Body, penaltyToken, formatVND(j.NDAPenaltyVND))
		}
		out[i] = a
	}
	return out
}

// ndaFileHash is the hash of a PDF NDA, which must be an NDA file that passed its scan
// (owner checklist 5): still scanning is ErrNDAFileScanning, refused is *NDAFileRejectedError.
func ndaFileHash(a *entity.Attachment) ([]byte, error) {
	switch {
	case a.Purpose != purposeNDA:
		return nil, &ValidationError{Fields: map[string]string{"nda_file_id": "not an NDA file"}}
	case a.ScanStatus == scanPending:
		return nil, ErrNDAFileScanning
	case a.ScanStatus == scanRejected:
		return nil, &NDAFileRejectedError{Reason: a.RejectReason}
	}
	return a.ContentHash, nil
}

// ndaHashOf is the hash a freelancer would sign for j's current NDA fields, with the
// job (and so its NDA file) locked in tx: the rendered text, or the PDF's hash.
func ndaHashOf(ctx context.Context, tx *repository.Tx, j *entity.Job) ([]byte, error) {
	if j.NDAMode != ndaModeFile {
		_, hash, err := RenderNDA(j)
		return hash, err
	}
	if j.NDAFileID == nil {
		return nil, &ValidationError{Fields: map[string]string{"nda_file_id": "required"}}
	}
	a, err := lockAttachment(ctx, tx, j.ID, *j.NDAFileID)
	if errors.Is(err, ErrNotFound) {
		return nil, &ValidationError{Fields: map[string]string{"nda_file_id": "no such NDA file"}}
	}
	if err != nil {
		return nil, err
	}
	return ndaFileHash(a)
}

// confirmNDA checks that the client confirmed exactly this content: the hash they
// previewed must be sent, and must still be the hash (ADR-014 C2). A preview of
// something else, or of content that changed since, is ErrNDAChanged.
func confirmNDA(hash []byte, confirmedHex string) error {
	if strings.TrimSpace(confirmedHex) == "" {
		return &ValidationError{Fields: map[string]string{"nda_confirmed_hash": "required: preview the NDA and confirm this exact text"}}
	}
	if !strings.EqualFold(hex.EncodeToString(hash), strings.TrimSpace(confirmedHex)) {
		return ErrNDAChanged
	}
	return nil
}

// versionOf is the version row for j's current NDA, confirmed now by v.
func versionOf(j *entity.Job, n int, v Viewer, now time.Time, userAgent string) *entity.NDAVersion {
	return &entity.NDAVersion{JobID: j.ID, Version: n, Mode: cmp.Or(j.NDAMode, ndaModeTemplate), Template: j.NDATemplate,
		PenaltyVND: j.NDAPenaltyVND, ExtraTerms: j.NDAExtraTerms, Articles: j.NDAArticles, FileID: j.NDAFileID,
		Hash: j.NDAHash, CreatedBy: v.AccountID, ConfirmedAt: now, ConfirmedIP: cleanIP(v.IP),
		ConfirmedUA: cleanUserAgent(userAgent), Confirmation: "explicit"}
}

// withNDA is j with the new NDA fields of in applied as an edit would apply them
// (tidy, the NDA validation, flags), or the validation error.
func withNDA(j *entity.Job, in NDAInput, now time.Time) (*entity.Job, error) {
	if in.Mode != ndaModeTemplate && in.Mode != ndaModeFile {
		return nil, &ValidationError{Fields: map[string]string{"nda_mode": "must be one of: template, file"}}
	}
	job := inputOf(j)
	job.NDAMode, job.NDATemplate, job.NDAArticles, job.NDAPenaltyVND, job.NDAFileID = in.Mode, in.Template, in.Articles, in.PenaltyVND, in.FileID
	job = tidy(job)
	if err := validateNDA(job); err != nil {
		return nil, err
	}
	c := *j
	if err := applyInput(&c, job); err != nil {
		return nil, err
	}
	markFlagged(&c, now)
	return &c, nil
}

// PreviewNDAVersion renders what CreateNDAVersion would publish, writing nothing, so
// the client can read it and confirm its hash. Only the owner of an open nda job.
func (u *JobUsecase) PreviewNDAVersion(ctx context.Context, v Viewer, jobID uuid.UUID, in NDAInput) (*NDAPreview, error) {
	var out *NDAPreview
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, c, hash, err := u.nextNDA(ctx, tx, v, jobID, in)
		if err != nil {
			return err
		}
		terms := &NDATerms{Version: j.NDAVersion + 1, Mode: c.NDAMode, Template: c.NDATemplate, PenaltyVND: c.NDAPenaltyVND,
			Hash: hex.EncodeToString(hash), Articles: []entity.NDAArticle{}, SignedVersions: []int{}}
		if c.NDAMode == ndaModeFile {
			a, err := lockAttachment(ctx, tx, j.ID, *c.NDAFileID)
			if err != nil {
				return err
			}
			terms.File = &NDAFileInfo{Filename: a.Filename, SizeBytes: a.SizeBytes, ScanStatus: a.ScanStatus}
		} else {
			if terms.Text, _, err = RenderNDA(c); err != nil {
				return err
			}
			terms.Articles = filledArticles(c)
		}
		out = &NDAPreview{BaseVersion: j.NDAVersion, Terms: terms}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.PreviewNDAVersion: %w", err)
	}
	return out, nil
}

// CreateNDAVersion publishes a new version of the NDA of the owner's open nda job
// (ADR-014 §4). The client must have confirmed it: confirm set, the hash they previewed
// (confirmedHash) equal to the new content's, and baseVersion still the current
// version, so a second tab that changed the NDA meanwhile is ErrNDAChanged rather
// than overwritten. All of it runs under the job's row lock (C5), the same lock a
// proposal submission takes, so an old signer can never submit against the new
// version. Freelancers who signed an earlier version lose the details until they sign
// again (readAccess); their proposals and signatures stay.
func (u *JobUsecase) CreateNDAVersion(ctx context.Context, v Viewer, jobID uuid.UUID, in NDAInput, baseVersion int, confirmedHash string, confirm bool, userAgent string) (*entity.NDAVersion, error) {
	if !confirm {
		return nil, fmt.Errorf("JobUsecase.CreateNDAVersion: %w", &ValidationError{Fields: map[string]string{
			"confirm": "must be true: the client confirms the new NDA text"}})
	}
	var out *entity.NDAVersion
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, c, hash, err := u.nextNDA(ctx, tx, v, jobID, in)
		if err != nil {
			return err
		}
		if baseVersion != j.NDAVersion {
			return ErrNDAChanged
		}
		if err := confirmNDA(hash, confirmedHash); err != nil {
			return err
		}
		now := u.now()
		c.NDAHash, c.NDAVersion, c.UpdatedAt = hash, j.NDAVersion+1, now
		ver := versionOf(c, c.NDAVersion, v, now, userAgent)
		if err := tx.InsertNDAVersion(ctx, ver); err != nil {
			if errors.Is(err, repository.ErrNDAVersionTaken) {
				return ErrNDAChanged // unreachable under the row lock; the UNIQUE constraints are the backstop
			}
			return err
		}
		out = ver
		if err := tx.SaveJob(ctx, c); err != nil {
			return err
		}
		return announceNDAVersion(ctx, tx, c)
	})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.CreateNDAVersion: %w", err)
	}
	return out, nil
}

// announceNDAVersion tells everyone who signed any version of the job's NDA or has a live proposal on it that
// version j.NDAVersion exists (D16), never what it says. The event is written even with nobody to tell.
func announceNDAVersion(ctx context.Context, tx *repository.Tx, j *entity.Job) error {
	signers, err := tx.NDASignerIDs(ctx, j.ID)
	if err != nil {
		return err
	}
	applicants, err := tx.SubmittedFreelancerIDs(ctx, j.ID)
	if err != nil {
		return err
	}
	ids := slices.DeleteFunc(append(signers, applicants...), func(id uuid.UUID) bool { return id == j.ClientID })
	slices.SortFunc(ids, func(a, b uuid.UUID) int { return bytes.Compare(a[:], b[:]) })
	if ids = slices.Compact(ids); ids == nil {
		ids = []uuid.UUID{}
	}
	return enqueueJobEvent(ctx, tx, TopicNDAVersionCreated, jobEvent{JobID: j.ID, JobTitle: j.Title, ClientID: j.ClientID,
		Version: j.NDAVersion, RecipientIDs: ids})
}

// nextNDA locks the owner's open nda job and returns it, the job with the new NDA
// applied, and the new content's hash. Content equal to the current version is
// ErrNDAUnchanged; equal to an earlier one, *NDAVersionExistsError.
func (u *JobUsecase) nextNDA(ctx context.Context, tx *repository.Tx, v Viewer, jobID uuid.UUID, in NDAInput) (*entity.Job, *entity.Job, []byte, error) {
	if !v.isClient() {
		return nil, nil, nil, ErrForbidden
	}
	j, err := lockJob(ctx, tx, jobID)
	if err != nil {
		return nil, nil, nil, err
	}
	if j.ClientID != v.AccountID {
		return nil, nil, nil, ErrNotFound
	}
	if j.Status != statusOpen {
		return nil, nil, nil, ErrInvalidState
	}
	if j.Visibility != visNDA {
		return nil, nil, nil, errNoNDA()
	}
	// a sent contract names this NDA's hash: the client takes it back to draft first (D10)
	if locked, err := tx.HasSentContract(ctx, jobID); err != nil || locked {
		if err == nil {
			err = ErrNDALockedByContract
		}
		return nil, nil, nil, err
	}
	c, err := withNDA(j, in, u.now())
	if err != nil {
		return nil, nil, nil, err
	}
	hash, err := ndaHashOf(ctx, tx, c)
	if err != nil {
		return nil, nil, nil, err
	}
	if bytes.Equal(hash, j.NDAHash) {
		return nil, nil, nil, ErrNDAUnchanged
	}
	old, err := tx.NDAVersionByHash(ctx, j.ID, hash)
	switch {
	case err == nil:
		return nil, nil, nil, &NDAVersionExistsError{Version: old.Version}
	case !errors.Is(err, repository.ErrNotFound):
		return nil, nil, nil, err
	}
	return j, c, hash, nil
}

// AcceptNDA records that a freelancer accepted the NDA whose hash they read
// (hashHex, from NDA). The checks run in this order: hash format (400 on the
// field), role (ErrForbidden), whether the job exists for the caller (ErrNotFound;
// a draft or closed job does not), own job (ErrOwnJob), job without NDA
// (validation on visibility), and a hash that is no longer the job's (ErrNDAChanged).
// Accepting twice returns the first row, so the stored time, IP and user agent are
// those of the first call. The row is bound to that version through its hash
// (ADR-014 C1); Version in the result says which one.
func (u *JobUsecase) AcceptNDA(ctx context.Context, v Viewer, jobID uuid.UUID, hashHex, userAgent string) (*entity.NDAAcceptance, error) {
	hash, err := hex.DecodeString(hashHex)
	if err != nil || len(hash) != 32 {
		return nil, fmt.Errorf("JobUsecase.AcceptNDA: %w", &ValidationError{Fields: map[string]string{
			"nda_hash": "must be 64 hex characters"}})
	}
	if !v.isFreelancer() {
		return nil, ErrForbidden
	}
	j, access, err := u.readable(ctx, &v, jobID)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.AcceptNDA: %w", err)
	}
	switch {
	case access == AccessOwner:
		return nil, ErrOwnJob
	case j.Visibility != visNDA:
		return nil, fmt.Errorf("JobUsecase.AcceptNDA: %w", errNoNDA())
	case !bytes.Equal(hash, j.NDAHash):
		return nil, ErrNDAChanged
	}
	// the former contractor reads the job as a summary whatever they sign (Đợt 3 G2): say why instead
	if gone, err := u.store.TerminatedOn(ctx, j.ID, v.AccountID); err != nil {
		return nil, fmt.Errorf("JobUsecase.AcceptNDA: %w", err)
	} else if gone {
		return nil, ErrTerminatedOnJob
	}
	a, err := u.store.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: v.AccountID, NDAHash: hash,
		AcceptedAt: u.now(), IP: cleanIP(v.IP), UserAgent: cleanUserAgent(userAgent)})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.AcceptNDA: %w", err)
	}
	// A version committed between the read and the insert leaves this row on the older
	// version: still a valid signature of that text, and readAccess will not count it.
	a.Version = j.NDAVersion
	return a, nil
}

// AccessLog pages the access log of a job, newest first, for the job's owner or a
// moderator; for anyone else the job does not exist. Entries carry no IP and no
// hash (decision Q8). action narrows the page to one access action; "" is all of them.
func (u *JobUsecase) AccessLog(ctx context.Context, v Viewer, jobID uuid.UUID, cursor, action string) (*Page[entity.AccessEntry], error) {
	return u.accessLog(ctx, v, jobID, cursor, action, accessLogPageSize)
}

func (u *JobUsecase) accessLog(ctx context.Context, v Viewer, jobID uuid.UUID, cursor, action string, limit int) (*Page[entity.AccessEntry], error) {
	switch action {
	case "", actionView, actionDownload, actionDownloadNDA:
	default:
		return nil, fmt.Errorf("JobUsecase.AccessLog: %w", &ValidationError{Fields: map[string]string{
			"action": "must be one of: view_details, download, download_nda"}})
	}
	j, err := u.store.JobByID(ctx, jobID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.AccessLog: %w", err)
	}
	if j.ClientID != v.AccountID && !v.isModerator() {
		return nil, ErrNotFound
	}
	after, err := decodeCursor(cursor)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.AccessLog: %w", err)
	}
	rows, err := u.store.AccessLog(ctx, jobID, action, after, limit+1)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.AccessLog: %w", err)
	}
	page := &Page[entity.AccessEntry]{Items: []entity.AccessEntry{}}
	if len(rows) > limit {
		rows = rows[:limit]
		page.NextCursor = encodeCursor(rows[limit-1].At, rows[limit-1].ID)
	}
	page.Items = append(page.Items, rows...)
	return page, nil
}

// readable loads a job together with the viewer's access to it; no access at all
// is ErrNotFound, like a job that does not exist.
func (u *JobUsecase) readable(ctx context.Context, v *Viewer, id uuid.UUID) (*entity.Job, Access, error) {
	j, err := u.store.JobByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, AccessNone, ErrNotFound
	}
	if err != nil {
		return nil, AccessNone, err
	}
	access, err := readAccess(ctx, u.store, j, v)
	if err != nil {
		return nil, AccessNone, err
	}
	if access == AccessNone {
		return nil, AccessNone, ErrNotFound
	}
	return j, access, nil
}

func errNoNDA() error {
	return &ValidationError{Fields: map[string]string{"visibility": "job has no NDA"}}
}

// accessLogger is what logRead writes through: the Store, or a Tx for a caller that
// holds a lock on the job row (Close).
type accessLogger interface {
	LogAccess(ctx context.Context, e *entity.AccessEntry, dedupe time.Duration) error
}

// logRead appends the access-log entry for a read of an nda job (decision Q5): only
// nda jobs, and only readers who are not the owner (AccessFull; the owner is
// AccessOwner), moderators included. att == nil logs view_details, once per hour per
// account; otherwise a download of att, every time. The caller must return the error
// instead of the data: a read that cannot be logged does not happen (fail closed).
func logRead(ctx context.Context, s accessLogger, j *entity.Job, access Access, v *Viewer, att *entity.Attachment, at time.Time) error {
	if access != AccessFull || j.Visibility != visNDA {
		return nil
	}
	e, dedupe := &entity.AccessEntry{ID: uuid.New(), JobID: j.ID, AccountID: v.AccountID, Action: actionView, At: at, IP: cleanIP(v.IP)}, viewLogDedupe
	if att != nil {
		e.Action, e.AttachmentID, e.ContentHash, dedupe = actionDownload, &att.ID, att.ContentHash, 0
	}
	if err := s.LogAccess(ctx, e, dedupe); err != nil {
		return fmt.Errorf("logRead: %w", err)
	}
	return nil
}

// cleanIP is s when it is an IP address and "" otherwise, so a header Postgres cannot
// read as inet never turns a read or a signature into a 500. A zone is dropped.
func cleanIP(s string) string {
	a, err := netip.ParseAddr(strings.TrimSpace(s))
	if err != nil {
		return ""
	}
	return a.WithZone("").String()
}

// cleanUserAgent makes s storable: valid UTF-8, no control characters (Postgres
// refuses NUL), at most 512 runes.
func cleanUserAgent(s string) string {
	s = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) {
			return -1
		}
		return r
	}, strings.ToValidUTF8(s, ""))
	if utf8.RuneCountInString(s) > maxUserAgentRunes {
		s = string([]rune(s)[:maxUserAgentRunes])
	}
	return s
}
