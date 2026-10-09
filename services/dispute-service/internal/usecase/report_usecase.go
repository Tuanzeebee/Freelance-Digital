package usecase

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"log"
	"net/mail"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/crypto"
	mailx "github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/email"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/repository"
)

// Mailer sends plain-text email (email.SMTPSender / email.NoopSender).
type Mailer interface {
	Send(ctx context.Context, to, subject, body string) error
}

// Limiter is a sliding-window counter (redisx.RateLimiter); nil disables it.
type Limiter interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, time.Duration, error)
}

// ReportSettings configure violation reporting (spec §7.2, [GIẢ ĐỊNH]).
type ReportSettings struct {
	DataKey      []byte        // seals guest emails; keys the email/IP hashes
	VerifyTTL    time.Duration // a guest's confirmation link lives this long (24h)
	PerDay       int           // reports per reporter and per client IP per 24h (3)
	PublicWebURL string        // the web app page that posts the token back
}

// ReportUsecase takes violation reports (dispute-4). Registered users are
// triaged at once; guests first confirm their email through a one-time link.
type ReportUsecase struct {
	cases    *CaseUsecase
	mailer   Mailer
	limiter  Limiter
	cfg      ReportSettings
	emailKey []byte
	ipKey    []byte
	now      func() time.Time
}

// NewReportUsecase returns a ReportUsecase.
func NewReportUsecase(cases *CaseUsecase, mailer Mailer, limiter Limiter, cfg ReportSettings) *ReportUsecase {
	derive := func(label string) []byte {
		m := hmac.New(sha256.New, cfg.DataKey)
		m.Write([]byte(label))
		return m.Sum(nil)
	}
	return &ReportUsecase{cases: cases, mailer: mailer, limiter: limiter, cfg: cfg,
		emailKey: derive("dispute-reporter-email-v1"), ipKey: derive("dispute-reporter-ip-v1"), now: time.Now}
}

// ReportInput is POST /assets/:asset_id/reports.
type ReportInput struct {
	Reporter       *uuid.UUID // nil: guest
	Email          string     // guests only
	ClientIP       string     // from the gateway-stamped X-Forwarded-For
	AssetID        uuid.UUID
	ClaimType      string
	IsRightsHolder bool
	OriginalURL    string
	Statement      string
	GoodFaith      bool
}

// ReportReceipt tells the reporter what happened to the report.
type ReportReceipt struct {
	ReportID uuid.UUID `json:"report_id"`
	Status   string    `json:"status"`            // received | awaiting_email_confirmation
	CaseNo   string    `json:"case_no,omitempty"` // registered reporters: the case it joined
}

func (u *ReportUsecase) keyed(key []byte, s string) []byte {
	m := hmac.New(sha256.New, key)
	m.Write([]byte(s))
	return m.Sum(nil)
}

func cleanOriginalURL(s string) (string, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return "", nil
	}
	p, err := url.Parse(s)
	if err != nil || (p.Scheme != "https" && p.Scheme != "http") || p.Host == "" || len(s) > 2000 {
		return "", fmt.Errorf("%w: original_url must be an http(s) URL", ErrValidation)
	}
	return p.String(), nil
}

// allow spends one of the day's reports for key; limiter trouble fails open
// (like every other limiter here) — the email link still gates guests.
func (u *ReportUsecase) allow(ctx context.Context, key string) bool {
	if u.limiter == nil {
		return true
	}
	ok, _, err := u.limiter.Allow(ctx, "report:"+key, u.cfg.PerDay, 24*time.Hour)
	if err != nil {
		log.Printf("report limiter failing open: %v", err)
		return true
	}
	return ok
}

// Submit validates a report. The seller cannot report their own asset, and
// a buyer with an open dispute on it must use that dispute (spec §7.2).
func (u *ReportUsecase) Submit(ctx context.Context, in ReportInput) (*ReportReceipt, error) {
	const op = "ReportUsecase.Submit"
	statement, err := cleanStatement(in.Statement)
	if err != nil {
		return nil, err
	}
	originalURL, err := cleanOriginalURL(in.OriginalURL)
	switch {
	case err != nil:
		return nil, err
	case !claimTypes[in.ClaimType]:
		return nil, fmt.Errorf("%w: unknown claim_type", ErrValidation)
	case !in.GoodFaith:
		return nil, fmt.Errorf("%w: confirm the report is made in good faith", ErrValidation)
	}
	var email string
	if in.Reporter == nil {
		a, err := mail.ParseAddress(strings.TrimSpace(in.Email))
		if err != nil || a.Address != strings.TrimSpace(in.Email) || len(a.Address) > 254 {
			return nil, fmt.Errorf("%w: a valid email is required to report without an account", ErrValidation)
		}
		email = strings.ToLower(a.Address)
	}
	seller, err := u.cases.store.AssetSeller(ctx, in.AssetID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if in.Reporter != nil {
		if *in.Reporter == seller {
			return nil, ErrForbidden
		}
		open, err := u.cases.store.HasOpenDisputeAsBuyer(ctx, in.AssetID, *in.Reporter)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", op, err)
		}
		if open {
			return nil, ErrUseDispute
		}
	}
	ipHash := u.keyed(u.ipKey, in.ClientIP)
	who := "email:" + hex.EncodeToString(u.keyed(u.emailKey, email))
	if in.Reporter != nil {
		who = "acct:" + in.Reporter.String()
	}
	if !u.allow(ctx, "ip:"+hex.EncodeToString(ipHash)) || !u.allow(ctx, who) {
		return nil, ErrRateLimited
	}

	now := u.now().UTC().Truncate(time.Microsecond)
	r := &entity.Report{ID: uuid.New(), AssetID: in.AssetID, ReporterID: in.Reporter, IPHash: ipHash,
		ClaimType: in.ClaimType, IsRightsHolder: in.IsRightsHolder, OriginalURL: originalURL, Statement: statement, CreatedAt: now}
	if in.Reporter != nil {
		var c *entity.Case
		err := u.cases.store.InTx(ctx, func(tx *repository.Tx) error {
			if err := tx.InsertReport(ctx, r); err != nil {
				return err
			}
			c, err = u.cases.triage(ctx, tx, r, seller, nil, now)
			return err
		})
		if err != nil {
			return nil, fmt.Errorf("%s: %w", op, err)
		}
		return &ReportReceipt{ReportID: r.ID, Status: "received", CaseNo: c.CaseNo}, nil
	}

	token := make([]byte, 32)
	if _, err := rand.Read(token); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	sum := sha256.Sum256(token)
	exp := now.Add(u.cfg.VerifyTTL)
	r.VerifyTokenHash, r.VerifyExpiresAt = sum[:], &exp
	r.EmailHash = u.keyed(u.emailKey, email)
	if r.EmailSealed, err = crypto.Seal(u.cfg.DataKey, []byte(email)); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	if err := u.cases.store.InTx(ctx, func(tx *repository.Tx) error { return tx.InsertReport(ctx, r) }); err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	link := strings.TrimRight(u.cfg.PublicWebURL, "/") + "/reports/verify?token=" + base64.RawURLEncoding.EncodeToString(token)
	ttl := u.cfg.VerifyTTL.String()
	subject := mailx.T(ctx, "Xác nhận báo cáo vi phạm trên Prova", "Confirm your Prova report")
	body := mailx.T(ctx,
		"Ai đó (hy vọng là bạn) vừa báo cáo một tài sản trên Prova.\n\nHãy xác nhận báo cáo trong vòng "+ttl+
			" bằng cách mở liên kết:\n\n"+link+"\n\nNếu không phải bạn, hãy bỏ qua email này: sẽ không có gì xảy ra.",
		"Someone (hopefully you) reported an asset on Prova.\n\nConfirm the report within "+ttl+
			" by opening:\n\n"+link+"\n\nIf this was not you, ignore this email: nothing happens.")
	if err := u.mailer.Send(ctx, email, subject, body); err != nil {
		log.Printf("%s: report %s: confirmation email: %v", op, r.ID, err) // never the address or the link
		return nil, ErrMailUnavailable
	}
	return &ReportReceipt{ReportID: r.ID, Status: "awaiting_email_confirmation"}, nil
}

// VerifyEmail redeems a guest's one-time link: the report joins (or opens)
// the asset's case. A used, unknown or expired link is ErrNotFound.
func (u *ReportUsecase) VerifyEmail(ctx context.Context, token string) (*ReportReceipt, error) {
	const op = "ReportUsecase.VerifyEmail"
	raw, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil || len(raw) != 32 {
		return nil, ErrNotFound
	}
	sum := sha256.Sum256(raw)
	now := u.now().UTC().Truncate(time.Microsecond)
	var out *ReportReceipt
	err = u.cases.store.InTx(ctx, func(tx *repository.Tx) error {
		r, err := tx.LockReportByToken(ctx, sum[:])
		if errors.Is(err, repository.ErrNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if r.VerifyExpiresAt == nil || !r.VerifyExpiresAt.After(now) {
			return ErrNotFound
		}
		seller, err := u.cases.store.AssetSeller(ctx, r.AssetID)
		if err != nil {
			return err
		}
		c, err := u.cases.triage(ctx, tx, r, seller, &now, now)
		if err != nil {
			return err
		}
		out = &ReportReceipt{ReportID: r.ID, Status: "received", CaseNo: c.CaseNo}
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return out, nil
}
