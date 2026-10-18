package usecase

import (
	"bytes"
	"cmp"
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"net/netip"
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
	actionView     = "view_details"
	actionDownload = "download"
)

const (
	viewLogDedupe     = time.Hour // one view_details entry per account and job per hour
	maxUserAgentRunes = 512       // CHECK of job.nda_acceptances.user_agent
	accessLogPageSize = 50
)

// NDATerms is the NDA a freelancer is asked to accept: the text, the hash of that
// exact text (hex, which AcceptNDA must send back) and whether the caller already did.
type NDATerms struct {
	Text     string `json:"text"`
	Hash     string `json:"nda_hash"`
	Template string `json:"template"`
	Accepted bool   `json:"accepted"`
}

// NDA returns the NDA text of an nda job to a signed-in caller who may read the job
// at all (readAccess; the route requires an identity, a nil viewer is for tests).
// The owner of a draft gets a preview rendered from the current fields. A published
// job's text must render to the hash stored at publish; when it does not (the
// template or the rendering code changed) the error is internal, because terms that
// cannot be signed must not be served and earlier signatures could no longer be verified.
func (u *JobUsecase) NDA(ctx context.Context, v *Viewer, jobID uuid.UUID) (*NDATerms, error) {
	j, _, err := u.readable(ctx, v, jobID)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.NDA: %w", err)
	}
	if j.Visibility != visNDA {
		return nil, fmt.Errorf("JobUsecase.NDA: %w", errNoNDA())
	}
	text, hash, err := RenderNDA(j)
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.NDA: %w", err)
	}
	if len(j.NDAHash) > 0 && !bytes.Equal(hash, j.NDAHash) {
		return nil, fmt.Errorf("JobUsecase.NDA: job %s: stored NDA hash %x differs from rendered %x; the %s text was edited", j.ID, j.NDAHash, hash, j.NDATemplate)
	}
	out := &NDATerms{Text: text, Hash: hex.EncodeToString(hash), Template: cmp.Or(j.NDATemplate, ndaTemplateV1)}
	if v != nil && len(j.NDAHash) > 0 {
		if out.Accepted, err = u.store.HasNDAAcceptance(ctx, j.ID, v.AccountID, j.NDAHash); err != nil {
			return nil, fmt.Errorf("JobUsecase.NDA: %w", err)
		}
	}
	return out, nil
}

// AcceptNDA records that a freelancer accepted the NDA whose hash they read
// (hashHex, from NDA). The checks run in this order: hash format (400 on the
// field), role (ErrForbidden), whether the job exists for the caller (ErrNotFound;
// a draft or closed job does not), own job (ErrOwnJob), job without NDA
// (validation on visibility), and a hash that is no longer the job's (ErrNDAChanged).
// Accepting twice returns the first row, so the stored time, IP and user agent are
// those of the first call.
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
	a, err := u.store.InsertNDAAcceptance(ctx, &entity.NDAAcceptance{JobID: j.ID, AccountID: v.AccountID, NDAHash: hash,
		AcceptedAt: u.now(), IP: cleanIP(v.IP), UserAgent: cleanUserAgent(userAgent)})
	if err != nil {
		return nil, fmt.Errorf("JobUsecase.AcceptNDA: %w", err)
	}
	return a, nil
}

// AccessLog pages the access log of a job, newest first, for the job's owner or a
// moderator; for anyone else the job does not exist. Entries carry no IP and no
// hash (decision Q8).
func (u *JobUsecase) AccessLog(ctx context.Context, v Viewer, jobID uuid.UUID, cursor string) (*Page[entity.AccessEntry], error) {
	return u.accessLog(ctx, v, jobID, cursor, accessLogPageSize)
}

func (u *JobUsecase) accessLog(ctx context.Context, v Viewer, jobID uuid.UUID, cursor string, limit int) (*Page[entity.AccessEntry], error) {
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
	rows, err := u.store.AccessLog(ctx, jobID, after, limit+1)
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
