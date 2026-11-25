// Package handler is job-service's HTTP layer (request/response only).
package handler

import (
	"context"
	"errors"
	"log"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Limiter is the rate limiter (redisx.RateLimiter); nil disables it (tests).
type Limiter interface {
	Allow(ctx context.Context, key string, limit int, window time.Duration) (bool, time.Duration, error)
}

// maxDownloads caps attachment downloads in flight: each one holds a whole
// file (up to 50MB) in memory, decrypted, and may wait on a re-scan.
const maxDownloads = 4

// maxScans caps Complete calls in flight: each holds the staged file (up to
// 50MB), its inspection and its sealed copy in memory. With maxDownloads this
// is the memory budget behind the 1Gi limit in k8s (HANDOVER section 5b).
const maxScans = 2

// Handler serves the job endpoints (ADR-008).
type Handler struct {
	Jobs        *usecase.JobUsecase
	Files       *usecase.AttachmentUsecase
	Proposals   *usecase.ProposalUsecase
	Invitations *usecase.InvitationUsecase
	Limiter     Limiter
	// Contracts and Chain serve the wave 2 routes (contracts.go); main sets them after New.
	Contracts *usecase.ContractUsecase
	Chain     *usecase.ChainUsecase
	Boards    *usecase.BoardUsecase
	Limits    *usecase.LimitUsecase // ADR-048 plan limits

	downloads chan struct{} // semaphore of maxDownloads slots
	scans     chan struct{} // semaphore of maxScans slots
}

// New returns a Handler. limiter may be nil (no rate limiting).
func New(jobs *usecase.JobUsecase, files *usecase.AttachmentUsecase, proposals *usecase.ProposalUsecase,
	invitations *usecase.InvitationUsecase, limiter Limiter) *Handler {
	return &Handler{Jobs: jobs, Files: files, Proposals: proposals, Invitations: invitations, Limiter: limiter,
		downloads: make(chan struct{}, maxDownloads), scans: make(chan struct{}, maxScans)}
}

// Register attaches routes. requireIdentity is goauth.InternalAuth: identity
// comes only from gateway-signed X-User-* headers; optionalIdentity lets
// guests through (browsing open jobs and their clean files).
func (h *Handler) Register(app *fiber.App, requireIdentity, optionalIdentity fiber.Handler) {
	read := h.rateLimit("read", 120, time.Minute)
	write := h.rateLimit("write", 30, time.Minute)
	upload := h.rateLimit("upload", 20, time.Minute)
	nda := h.rateLimit("nda", 10, time.Minute)
	// one call per proposal the client opens or sorts, so it gets a read-sized budget of its own
	triage := h.rateLimit("triage", 120, time.Minute)

	api := app.Group("/api/v1")
	api.Get("/jobs", optionalIdentity, read, h.listOpen)
	// before /jobs/:id, which would otherwise take "nda-templates" as a job id
	api.Get("/jobs/nda-templates", requireIdentity, read, h.ndaTemplates)
	api.Get("/jobs/:id", optionalIdentity, read, h.getJob)
	api.Post("/jobs", requireIdentity, write, h.createJob)
	api.Post("/me/jobs/drafts/from-generation", requireIdentity, write, h.draftFromGeneration)
	api.Put("/jobs/:id", requireIdentity, write, h.updateJob)
	api.Post("/jobs/:id/publish", requireIdentity, write, h.publishJob)
	api.Post("/jobs/:id/close", requireIdentity, write, h.closeJob)
	api.Delete("/jobs/:id", requireIdentity, write, h.deleteJob)
	api.Get("/me/jobs", requireIdentity, read, h.myJobs)
	api.Get("/me/jobs/stats", requireIdentity, read, h.jobStats)
	api.Get("/me/jobs/limit", requireIdentity, read, h.jobLimit)

	api.Get("/jobs/:id/nda", requireIdentity, read, h.ndaTerms)
	api.Get("/jobs/:id/nda/file", requireIdentity, read, h.ndaFile)
	api.Post("/jobs/:id/nda/accept", requireIdentity, nda, h.acceptNDA)
	api.Post("/jobs/:id/nda/versions/preview", requireIdentity, nda, h.previewNDAVersion)
	api.Post("/jobs/:id/nda/versions", requireIdentity, nda, h.createNDAVersion)
	api.Get("/jobs/:id/access-log", requireIdentity, read, h.accessLog)
	api.Get("/jobs/:id/matches", requireIdentity, read, h.jobMatches) // ADR-058
	api.Post("/jobs/:id/matches/refresh", requireIdentity, h.rateLimit("match", 30, time.Minute), h.refreshMatches)

	api.Post("/jobs/:id/attachments", requireIdentity, upload, h.submitAttachment)
	api.Post("/jobs/:id/attachments/:aid/complete", requireIdentity, upload, h.completeAttachment)
	api.Delete("/jobs/:id/attachments/:aid", requireIdentity, write, h.removeAttachment)
	api.Get("/jobs/:id/attachments/:aid/content", optionalIdentity, read, h.attachmentContent)
	// one request per job card of a list page, cached by the browser: an image-sized budget (ADR-035)
	api.Get("/jobs/:id/logo", optionalIdentity, h.rateLimit("logo", 600, time.Minute), h.jobLogo)

	api.Post("/jobs/:id/proposals", requireIdentity, write, h.submitProposal)
	api.Get("/jobs/:id/proposals", requireIdentity, read, h.jobProposals)
	api.Put("/jobs/:id/proposals/:pid/client-status", requireIdentity, triage, h.setClientStatus)
	api.Get("/me/proposals", requireIdentity, read, h.myProposals)
	api.Post("/me/proposals/:pid/withdraw", requireIdentity, write, h.withdrawProposal)

	api.Post("/jobs/:id/invitations", requireIdentity, write, h.invite)
	api.Get("/jobs/:id/invitations", requireIdentity, read, h.jobInvitations)
	api.Get("/me/invitations", requireIdentity, read, h.myInvitations)
	api.Post("/me/invitations/:iid/decline", requireIdentity, write, h.declineInvitation)
	// wave 1 part B: a job's edits, and keeping a proposal after an important one
	api.Get("/jobs/:id/revisions", requireIdentity, read, h.jobRevisions)
	api.Post("/me/proposals/:pid/reconfirm", requireIdentity, write, h.reconfirmProposal)
	h.registerContracts(api, requireIdentity, optionalIdentity, read, write)
	h.registerDeliveries(api, requireIdentity, read, write, upload)
	h.registerPayments(api, requireIdentity, read, write, upload)
	// dragging a card is one write per drop, so board writes get a budget of their own
	h.registerBoards(api, requireIdentity, read, h.rateLimit("board", 120, time.Minute))

	// Roles are checked in the usecase: a moderator closes through the same call as the owner.
	api.Get("/moderation/jobs", requireIdentity, read, h.flaggedJobs)
	api.Post("/moderation/jobs/:id/close", requireIdentity, write, h.closeJob)
	// under /moderation/jobs/*, which the gateway already sends here (D16b)
	api.Post("/moderation/jobs/attachments/:aid/false-positive", requireIdentity, write, h.markFalsePositive)
	// retention holds (ADR-062 G1-G3), moderators only
	api.Post("/moderation/jobs/contracts/:id/holds", requireIdentity, write, h.placeHold)
	api.Get("/moderation/jobs/contracts/:id/holds", requireIdentity, read, h.holds)
	api.Post("/moderation/jobs/holds/:hid/release", requireIdentity, write, h.releaseHold)
}

func (h *Handler) rateLimit(scope string, limit int, window time.Duration) fiber.Handler {
	return func(c *fiber.Ctx) error {
		if h.Limiter == nil {
			return c.Next()
		}
		key := "ip:" + clientIP(c)
		if ident, ok := goauth.IdentityFromContext(c); ok {
			key = "acct:" + ident.AccountID.String()
		}
		ok, retry, err := h.Limiter.Allow(c.Context(), scope+":"+key, limit, window)
		if err != nil {
			log.Printf("ratelimit %s failing open: %v", scope, err)
			return c.Next()
		}
		if !ok {
			c.Set(fiber.HeaderRetryAfter, strconv.Itoa(int(retry/time.Second)+1))
			return Fail(c, fiber.StatusTooManyRequests, "RATE_LIMITED", "too many requests")
		}
		return c.Next()
	}
}

// clientIP is the client address the gateway stamped in X-Forwarded-For
// (it overwrites any client-sent value); c.IP() would be the gateway itself.
func clientIP(c *fiber.Ctx) string {
	if xff := c.Get(fiber.HeaderXForwardedFor); xff != "" {
		return strings.TrimSpace(strings.Split(xff, ",")[0])
	}
	return c.IP()
}

// viewerOf is the caller from the verified gateway identity; nil is a guest.
// IP is the forwarded client address, "" when it is not one (the usecase checks it again).
func viewerOf(c *fiber.Ctx) *usecase.Viewer {
	ident, ok := goauth.IdentityFromContext(c)
	if !ok {
		return nil
	}
	v := &usecase.Viewer{AccountID: ident.AccountID, Roles: ident.Roles}
	if a, err := netip.ParseAddr(clientIP(c)); err == nil {
		v.IP = a.String()
	}
	return v
}

// asViewer runs fn for a signed-in caller. The routes using it sit behind
// requireIdentity, so the 401 is a backstop.
func asViewer(c *fiber.Ctx, fn func(v usecase.Viewer) error) error {
	v := viewerOf(c)
	if v == nil {
		return Fail(c, fiber.StatusUnauthorized, "UNAUTHORIZED", "sign in first")
	}
	return fn(*v)
}

func paramID(c *fiber.Ctx, name string) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Params(name))
	return id, err == nil
}

// withJob resolves the caller and the :id job, then runs fn.
func withJob(c *fiber.Ctx, fn func(v usecase.Viewer, jobID uuid.UUID) error) error {
	return asViewer(c, func(v usecase.Viewer) error {
		id, ok := paramID(c, "id")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "job not found")
		}
		return fn(v, id)
	})
}

// withAttachment resolves the caller, the :id job and the :aid file, then runs fn.
func withAttachment(c *fiber.Ctx, fn func(v usecase.Viewer, jobID, id uuid.UUID) error) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		id, ok := paramID(c, "aid")
		if !ok {
			return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "attachment not found")
		}
		return fn(v, jobID, id)
	})
}

// fail maps usecase errors onto the envelope; unknown errors are logged and
// hidden behind 500.
func fail(c *fiber.Ctx, op string, err error) error {
	var ve *usecase.ValidationError
	var pe *usecase.PendingError
	var fre *usecase.NDAFileRejectedError
	var ve2 *usecase.NDAVersionExistsError
	var le *usecase.InvitationLimitError
	var ple *usecase.LimitError
	switch {
	case errors.As(err, &ple):
		return FailWithDetails(c, fiber.StatusForbidden, "PROJECT_LIMIT_REACHED",
			"your plan allows no more open jobs; close one or upgrade", fiber.Map{"limit": ple.Limit, "active": ple.Active})
	case errors.As(err, &le):
		return FailWithDetails(c, fiber.StatusTooManyRequests, "INVITATION_LIMIT", "this job cannot send that many invitations now",
			fiber.Map{"daily_left": le.DailyLeft, "total_left": le.TotalLeft})
	case errors.As(err, &ve):
		return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input", fiber.Map{"fields": ve.Fields})
	case errors.Is(err, usecase.ErrValidation):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input")
	case errors.Is(err, usecase.ErrUploadMismatch):
		return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", mismatchMessage(err))
	case errors.Is(err, usecase.ErrNotFound):
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "not found")
	case errors.Is(err, usecase.ErrPaymentClosed):
		return Fail(c, fiber.StatusConflict, "PAYMENT_CLOSED", "this milestone's payment is confirmed or the contract cannot record payments")
	case errors.Is(err, usecase.ErrDeclarationAnswered):
		return Fail(c, fiber.StatusConflict, "DECLARATION_ANSWERED", "this payment declaration already has an answer")
	case errors.Is(err, usecase.ErrDeclarationOpen):
		return Fail(c, fiber.StatusConflict, "DECLARATION_OPEN", "the previous payment declaration is still waiting for the freelancer")
	case errors.Is(err, usecase.ErrDeclarationsExhausted):
		return Fail(c, fiber.StatusConflict, "DECLARATIONS_EXHAUSTED", "this milestone already has 3 payment declarations")
	case errors.Is(err, usecase.ErrSameModerator):
		return Fail(c, fiber.StatusForbidden, "SAME_MODERATOR", "another moderator must release a hold you placed")
	case errors.Is(err, usecase.ErrForbidden):
		return Fail(c, fiber.StatusForbidden, "FORBIDDEN", "your role does not allow this")
	case errors.Is(err, usecase.ErrPostingBlocked):
		return Fail(c, fiber.StatusForbidden, "POSTING_BLOCKED", "posting is blocked: files you uploaded were detected as malware")
	case errors.Is(err, usecase.ErrOwnJob):
		return Fail(c, fiber.StatusForbidden, "OWN_JOB", "you cannot apply to your own job")
	case errors.Is(err, usecase.ErrNDARequired):
		return Fail(c, fiber.StatusForbidden, "NDA_REQUIRED", "accept the job's NDA first")
	case errors.Is(err, usecase.ErrNDAChanged):
		return Fail(c, fiber.StatusConflict, "NDA_CHANGED", "the NDA changed since you read it; read it again")
	case errors.Is(err, usecase.ErrNDAFileScanning):
		return Fail(c, fiber.StatusConflict, "NDA_FILE_SCANNING", "the NDA file is still being scanned; retry shortly")
	case errors.As(err, &fre):
		return FailWithDetails(c, fiber.StatusUnprocessableEntity, "NDA_FILE_REJECTED", "the NDA file was rejected by the safety scan",
			fiber.Map{"reject_reason": fre.Reason})
	case errors.Is(err, usecase.ErrNDAUnchanged):
		return Fail(c, fiber.StatusConflict, "NDA_UNCHANGED", "the new NDA is the same as the current version")
	case errors.As(err, &ve2):
		return FailWithDetails(c, fiber.StatusConflict, "NDA_VERSION_EXISTS", "the new NDA equals an earlier version",
			fiber.Map{"version": ve2.Version})
	case errors.Is(err, usecase.ErrInvalidState):
		return Fail(c, fiber.StatusConflict, "INVALID_STATE", "the job is not in a state that allows this")
	case errors.Is(err, usecase.ErrAttachmentsPending):
		var ids []uuid.UUID
		if errors.As(err, &pe) {
			ids = pe.IDs
		}
		if ids == nil {
			ids = []uuid.UUID{}
		}
		return FailWithDetails(c, fiber.StatusConflict, "ATTACHMENTS_PENDING", "some files are still being scanned or were not uploaded",
			fiber.Map{"pending_ids": ids})
	case errors.Is(err, usecase.ErrAttachmentLimit):
		return Fail(c, fiber.StatusConflict, "ATTACHMENT_LIMIT", "you reached the file limit for this job")
	case errors.Is(err, usecase.ErrAlreadyApplied):
		return Fail(c, fiber.StatusConflict, "ALREADY_APPLIED", "you already applied to this job")
	case errors.Is(err, usecase.ErrContractExists):
		return Fail(c, fiber.StatusConflict, "CONTRACT_EXISTS", "this job already has a contract in progress")
	case errors.Is(err, usecase.ErrContractChanged):
		return Fail(c, fiber.StatusConflict, "CONTRACT_CHANGED", "the contract changed since you read it; read it again")
	case errors.Is(err, usecase.ErrPartyInfoRequired):
		return Fail(c, fiber.StatusBadRequest, "PARTY_INFO_REQUIRED", "both parties must fill in their legal name and address first")
	case errors.Is(err, usecase.ErrNDALockedByContract):
		return Fail(c, fiber.StatusConflict, "NDA_LOCKED_BY_CONTRACT", "a contract was sent; take it back to draft before changing the NDA")
	case errors.Is(err, usecase.ErrBoardExists):
		return Fail(c, fiber.StatusConflict, "BOARD_EXISTS", "this contract already has a task board")
	case errors.Is(err, usecase.ErrBoardLocked):
		return Fail(c, fiber.StatusConflict, "BOARD_LOCKED", "the contract has ended; the board is read-only")
	case errors.Is(err, usecase.ErrRevisionsExhausted):
		return Fail(c, fiber.StatusConflict, "REVISIONS_EXHAUSTED", "no revision requests are left for this milestone")
	case errors.Is(err, usecase.ErrAlreadyReviewed):
		return Fail(c, fiber.StatusConflict, "ALREADY_REVIEWED", "this delivery already has a decision")
	case errors.Is(err, usecase.ErrReviewWindowClosed):
		return Fail(c, fiber.StatusConflict, "REVIEW_WINDOW_CLOSED", "the review period of this delivery has ended")
	case errors.Is(err, usecase.ErrContractCompleted):
		return Fail(c, fiber.StatusConflict, "CONTRACT_COMPLETED", "every milestone is accepted; the contract is completed")
	case errors.Is(err, usecase.ErrStrikeReviewed):
		return Fail(c, fiber.StatusConflict, "STRIKE_ALREADY_REVIEWED", "this file already has a false positive mark")
	case errors.Is(err, usecase.ErrFileExpired):
		return Fail(c, fiber.StatusGone, "FILE_EXPIRED", "the file's retention ended; its name, size and hash remain")
	case errors.Is(err, usecase.ErrAlreadyResponded):
		return Fail(c, fiber.StatusConflict, "ALREADY_RESPONDED", "the termination already has a response")
	case errors.Is(err, usecase.ErrTerminatedOnJob):
		return Fail(c, fiber.StatusConflict, "TERMINATED_ON_JOB", "your contract on this job was terminated; you cannot apply to it again")
	case errors.Is(err, usecase.ErrColumnNotEmpty):
		return Fail(c, fiber.StatusConflict, "COLUMN_NOT_EMPTY", "move the cards to another column first")
	case errors.Is(err, usecase.ErrJobChanged):
		return Fail(c, fiber.StatusConflict, "JOB_CHANGED", "the job changed again since that revision; read the changes first")
	case errors.Is(err, usecase.ErrRateLimited):
		return Fail(c, fiber.StatusTooManyRequests, "RATE_LIMITED", "too many jobs today, try again tomorrow")
	case errors.Is(err, usecase.ErrScanUnavailable):
		return Fail(c, fiber.StatusServiceUnavailable, "SCAN_UNAVAILABLE", "the malware scanner is unavailable; retry shortly")
	}
	log.Printf("%s: %v", op, err)
	return Fail(c, fiber.StatusInternalServerError, "INTERNAL", "internal error")
}

// mismatchMessage keeps the reason after the sentinel ("nothing was uploaded
// yet", "upload window expired") and drops the usecase's call path.
func mismatchMessage(err error) string {
	const base = "the uploaded file does not match what you declared"
	if _, reason, ok := strings.Cut(err.Error(), usecase.ErrUploadMismatch.Error()+": "); ok {
		return base + ": " + reason
	}
	return base
}

// jobRequest is the JSON body of POST /jobs and PUT /jobs/:id. Its fields
// mirror usecase.JobInput one to one (the conversion fails to compile if they drift).
type jobRequest struct {
	Title          string   `json:"title"`
	Category       string   `json:"category"`
	ProjectType    string   `json:"project_type"`
	Level          string   `json:"level"`
	Description    string   `json:"description"`
	TargetAudience string   `json:"target_audience"`
	FigmaURL       string   `json:"figma_url"`
	BudgetType     string   `json:"budget_type"`
	Skills         []string `json:"skills"`
	Deliverables   []string `json:"deliverables"`
	BudgetMinVND   int64    `json:"budget_min_vnd"`
	BudgetMaxVND   int64    `json:"budget_max_vnd"`
	DurationDays   int      `json:"duration_days"`
	EffortDays     int      `json:"effort_days"`
	Deadline       string   `json:"deadline"`
	Visibility     string   `json:"visibility"`
	Summary        string   `json:"summary"`
	NDAExtraTerms  string   `json:"nda_extra_terms"`
	NDAPenaltyVND  int64    `json:"nda_penalty_vnd"`
	// ADR-014
	NDAMode     string              `json:"nda_mode"`
	NDATemplate string              `json:"nda_template"`
	NDAArticles []entity.NDAArticle `json:"nda_articles"`
	NDAFileID   *uuid.UUID          `json:"nda_file_id"`
}

// jobView is a job with its visible files. Job is the full entity for the
// owner and moderators, publicJob for everyone else. Access is "full" or
// "summary" (the details of an nda job were left out).
type jobView struct {
	Job             any                  `json:"job"`
	Attachments     []entity.Attachment  `json:"attachments"`
	ApplicantsCount int                  `json:"applicants_count"`
	Access          string               `json:"access"`
	Logo            *entity.Attachment   `json:"logo,omitempty"`  // the owner's, any moderation state
	Match           *entity.MatchSummary `json:"match,omitempty"` // the owner's stored AI matching result (ADR-058)
}

// publicJob is a job as strangers see it. The nil omitempty fields shadow the
// embedded Flags, FlaggedAt and ClientID, so the moderation signals and the
// name of who is hiring are absent from the JSON (not null) and the shared
// entity is never touched.
type publicJob struct {
	entity.Job
	Flags     *struct{} `json:"flags,omitempty"`
	FlaggedAt *struct{} `json:"flagged_at,omitempty"`
	ClientID  *struct{} `json:"client_id,omitempty"`
}

func toView(v *usecase.Viewer, jv usecase.JobView) jobView {
	out := jobView{Job: jv.Job, Attachments: jv.Attachments, ApplicantsCount: jv.ApplicantsCount, Access: jv.Access}
	if v == nil || (v.AccountID != jv.Job.ClientID && !v.IsModerator()) {
		out.Job = publicJob{Job: *jv.Job}
	} else if v.AccountID == jv.Job.ClientID {
		out.Logo, out.Match = jv.Logo, jv.Match
	}
	return out
}

type jobPage struct {
	Items      []jobView `json:"items"`
	NextCursor string    `json:"next_cursor,omitempty"`
}

func toPage(v *usecase.Viewer, p *usecase.Page[usecase.JobView]) jobPage {
	out := jobPage{Items: make([]jobView, len(p.Items)), NextCursor: p.NextCursor}
	for i, jv := range p.Items {
		out.Items[i] = toView(v, jv)
	}
	return out
}

// parseSkills splits the comma-separated skills query, trimming and dropping empties.
func parseSkills(q string) []string {
	out := []string{}
	for _, s := range strings.Split(q, ",") {
		if s = strings.TrimSpace(s); s != "" {
			out = append(out, s)
		}
	}
	return out
}

func (h *Handler) listOpen(c *fiber.Ctx) error {
	p, err := h.Jobs.ListOpen(c.Context(), usecase.OpenFilter{Category: c.Query("category"), Q: c.Query("q"),
		Skills: parseSkills(c.Query("skills")), Cursor: c.Query("cursor")})
	if err != nil {
		return fail(c, "list open jobs", err)
	}
	return OK(c, toPage(viewerOf(c), p))
}

func (h *Handler) getJob(c *fiber.Ctx) error {
	id, ok := paramID(c, "id")
	if !ok {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "job not found")
	}
	v := viewerOf(c)
	jv, err := h.Jobs.Get(c.Context(), v, id)
	if err != nil {
		return fail(c, "get job", err)
	}
	return OK(c, toView(v, *jv))
}

func (h *Handler) myJobs(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		p, err := h.Jobs.ListMine(c.Context(), v, c.Query("status"), c.Query("cursor"))
		if err != nil {
			return fail(c, "my jobs", err)
		}
		return OK(c, toPage(&v, p))
	})
}

// jobStats counts the client's jobs for the Manage Jobs header.
func (h *Handler) jobStats(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		st, err := h.Jobs.Stats(c.Context(), v)
		if err != nil {
			return fail(c, "job stats", err)
		}
		return OK(c, st)
	})
}

// jobLimit is GET /me/jobs/limit: open jobs and the plan limit.
func (h *Handler) jobLimit(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		st, err := h.Limits.Status(c.Context(), v.AccountID)
		if err != nil {
			return fail(c, "plan limit", err)
		}
		return OK(c, st)
	})
}

func (h *Handler) flaggedJobs(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		p, err := h.Jobs.ListFlagged(c.Context(), v, c.Query("cursor"))
		if err != nil {
			return fail(c, "flagged jobs", err)
		}
		return OK(c, toPage(&v, p))
	})
}

func (h *Handler) createJob(c *fiber.Ctx) error {
	return asViewer(c, func(v usecase.Viewer) error {
		var req jobRequest
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		j, err := h.Jobs.CreateDraft(c.Context(), v, usecase.JobInput(req))
		if err != nil {
			return fail(c, "create job", err)
		}
		return Created(c, j)
	})
}

func (h *Handler) updateJob(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req jobRequest
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		j, err := h.Jobs.Update(c.Context(), v, id, usecase.JobInput(req))
		if err != nil {
			return fail(c, "update job", err)
		}
		return OK(c, j)
	})
}

// publishJob opens a draft. An nda job needs {"nda_confirmed_hash"}: the hash of the
// NDA preview the client confirmed (ADR-014 C2). A body is optional otherwise.
func (h *Handler) publishJob(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			NDAConfirmedHash string `json:"nda_confirmed_hash"`
		}
		if len(c.Body()) > 0 {
			if err := c.BodyParser(&req); err != nil {
				return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
			}
		}
		j, err := h.Jobs.Publish(c.Context(), v, id, req.NDAConfirmedHash, c.Get(fiber.HeaderUserAgent))
		if err != nil {
			return fail(c, "publish job", err)
		}
		return OK(c, j)
	})
}

// closeJob serves both the owner's close and the moderator's: the usecase
// tells them apart and prefixes a moderator's reason.
func (h *Handler) closeJob(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			Reason string `json:"reason"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		j, err := h.Jobs.Close(c.Context(), v, id, req.Reason)
		if err != nil {
			return fail(c, "close job", err)
		}
		return OK(c, j)
	})
}

func (h *Handler) deleteJob(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		if err := h.Jobs.Delete(c.Context(), v, id); err != nil {
			return fail(c, "delete job", err)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})
}

// maxNDAVersion bounds ?version=: far above any real job, low enough to stay an int32.
const maxNDAVersion = 1_000_000

// ndaVersionParam reads ?version= (absent = 0, the current version).
func ndaVersionParam(c *fiber.Ctx) (int, bool) {
	raw := c.Query("version")
	if raw == "" {
		return 0, true
	}
	n, err := strconv.Atoi(raw)
	return n, err == nil && n >= 1 && n <= maxNDAVersion
}

// ndaTemplates lists the industry NDA templates the wizard offers.
func (h *Handler) ndaTemplates(c *fiber.Ctx) error {
	return OK(c, usecase.NDATemplates())
}

// ndaTerms serves one version of the NDA (?version=n, default current) and its hash
// to a signed-in reader of the job.
func (h *Handler) ndaTerms(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		version, ok := ndaVersionParam(c)
		if !ok {
			return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input",
				fiber.Map{"fields": fiber.Map{"version": "must be a whole number from 1"}})
		}
		t, err := h.Jobs.NDA(c.Context(), &v, id, version)
		if err != nil {
			return fail(c, "nda terms", err)
		}
		return OK(c, t)
	})
}

// ndaFile sends the PDF of a file-mode NDA (?version=n) as a download, like an
// attachment: the web reads the bytes and draws them with pdf.js, never inline.
func (h *Handler) ndaFile(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		version, ok := ndaVersionParam(c)
		if !ok {
			return FailWithDetails(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid input",
				fiber.Map{"fields": fiber.Map{"version": "must be a whole number from 1"}})
		}
		select {
		case h.downloads <- struct{}{}:
			defer func() { <-h.downloads }()
		default:
			return Fail(c, fiber.StatusServiceUnavailable, "SCAN_UNAVAILABLE", "download capacity busy; retry shortly")
		}
		a, data, err := h.Files.NDAFile(c.Context(), &v, id, version)
		if err != nil {
			return fail(c, "nda file", err)
		}
		return sendAttachment(c, a, data)
	})
}

// ndaVersionRequest is the body of the two NDA version routes: the new NDA, and for
// the create call the client's confirmation of exactly the previewed content.
type ndaVersionRequest struct {
	NDAMode          string              `json:"nda_mode"`
	NDATemplate      string              `json:"nda_template"`
	NDAArticles      []entity.NDAArticle `json:"nda_articles"`
	NDAPenaltyVND    int64               `json:"nda_penalty_vnd"`
	NDAFileID        *uuid.UUID          `json:"nda_file_id"`
	BaseVersion      int                 `json:"base_version"`
	NDAConfirmedHash string              `json:"nda_confirmed_hash"`
	Confirm          bool                `json:"confirm"`
}

func (r ndaVersionRequest) input() usecase.NDAInput {
	return usecase.NDAInput{Mode: r.NDAMode, Template: r.NDATemplate, Articles: r.NDAArticles,
		PenaltyVND: r.NDAPenaltyVND, FileID: r.NDAFileID}
}

// previewNDAVersion renders a new NDA version for the owner to confirm; it stores nothing.
func (h *Handler) previewNDAVersion(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req ndaVersionRequest
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		p, err := h.Jobs.PreviewNDAVersion(c.Context(), v, id, req.input())
		if err != nil {
			return fail(c, "preview nda version", err)
		}
		return OK(c, p)
	})
}

// createNDAVersion publishes the confirmed new NDA version of the owner's open job.
func (h *Handler) createNDAVersion(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req ndaVersionRequest
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		ver, err := h.Jobs.CreateNDAVersion(c.Context(), v, id, req.input(), req.BaseVersion, req.NDAConfirmedHash,
			req.Confirm, c.Get(fiber.HeaderUserAgent))
		if err != nil {
			return fail(c, "create nda version", err)
		}
		return Created(c, ver)
	})
}

// acceptNDA records the caller's acceptance of the NDA whose hash they read.
// It is idempotent: a second call returns the first row, still 201.
func (h *Handler) acceptNDA(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		var req struct {
			NDAHash string `json:"nda_hash"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		a, err := h.Jobs.AcceptNDA(c.Context(), v, id, req.NDAHash, c.Get(fiber.HeaderUserAgent))
		if err != nil {
			return fail(c, "accept nda", err)
		}
		return Created(c, a)
	})
}

// accessLog pages who read an nda job and its files, for the owner or a moderator.
func (h *Handler) accessLog(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, id uuid.UUID) error {
		p, err := h.Jobs.AccessLog(c.Context(), v, id, c.Query("cursor"), c.Query("action"))
		if err != nil {
			return fail(c, "access log", err)
		}
		return OK(c, p)
	})
}

func (h *Handler) submitAttachment(c *fiber.Ctx) error {
	return withJob(c, func(v usecase.Viewer, jobID uuid.UUID) error {
		var req struct {
			Filename string `json:"filename"`
			Size     int64  `json:"size"`
			SHA256   string `json:"sha256"`
			Purpose  string `json:"purpose"`
		}
		if err := c.BodyParser(&req); err != nil {
			return Fail(c, fiber.StatusBadRequest, "VALIDATION_ERROR", "invalid JSON body")
		}
		up, err := h.Files.Submit(c.Context(), v, jobID, usecase.AttachmentRequest(req))
		if err != nil {
			return fail(c, "submit attachment", err)
		}
		return Created(c, up)
	})
}

// completeAttachment verifies and scans an upload. At most maxScans run at
// once; the rest get 503 and retry (the web client and E2E already do).
func (h *Handler) completeAttachment(c *fiber.Ctx) error {
	return withAttachment(c, func(v usecase.Viewer, jobID, id uuid.UUID) error {
		select {
		case h.scans <- struct{}{}:
			defer func() { <-h.scans }()
		default:
			return Fail(c, fiber.StatusServiceUnavailable, "SCAN_UNAVAILABLE", "scan capacity busy; retry shortly")
		}
		a, err := h.Files.Complete(c.Context(), v, jobID, id)
		if err != nil {
			return fail(c, "complete attachment", err)
		}
		return OK(c, a)
	})
}

func (h *Handler) removeAttachment(c *fiber.Ctx) error {
	return withAttachment(c, func(v usecase.Viewer, jobID, id uuid.UUID) error {
		if err := h.Files.Remove(c.Context(), v, jobID, id); err != nil {
			return fail(c, "remove attachment", err)
		}
		return c.SendStatus(fiber.StatusNoContent)
	})
}

// attachmentContent streams a decrypted, clean file as a download. At most
// maxDownloads run at once; the rest get 503 and retry.
func (h *Handler) attachmentContent(c *fiber.Ctx) error {
	jobID, okJob := paramID(c, "id")
	id, okFile := paramID(c, "aid")
	if !okJob || !okFile {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "attachment not found")
	}
	select {
	case h.downloads <- struct{}{}:
		defer func() { <-h.downloads }()
	default:
		return Fail(c, fiber.StatusServiceUnavailable, "SCAN_UNAVAILABLE", "download capacity busy; retry shortly")
	}
	a, data, err := h.Files.Content(c.Context(), viewerOf(c), jobID, id)
	if err != nil {
		return fail(c, "attachment content", err)
	}
	return sendAttachment(c, a, data)
}

// jobLogo serves the approved logo of a public job to anyone (ADR-035 D8).
func (h *Handler) jobLogo(c *fiber.Ctx) error {
	id, ok := paramID(c, "id")
	if !ok {
		return Fail(c, fiber.StatusNotFound, "NOT_FOUND", "logo not found")
	}
	_, data, err := h.Files.Logo(c.Context(), id)
	if err != nil {
		return fail(c, "job logo", err)
	}
	return sendLogo(c, data)
}

// sendLogo returns a logo PNG the server made; the web adds ?v=<logo_id>, so an hour of caching is safe.
func sendLogo(c *fiber.Ctx, data []byte) error {
	c.Set(fiber.HeaderContentType, "image/png")
	c.Set(fiber.HeaderCacheControl, "public, max-age=3600")
	c.Set(fiber.HeaderXContentTypeOptions, "nosniff")
	c.Set(fiber.HeaderContentSecurityPolicy, "default-src 'none'")
	return c.Send(data)
}

const docxMIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"

// sendAttachment returns a file as a download the browser never renders
// inline. A .docx is a zip to the content sniffer, so its name decides the type.
func sendAttachment(c *fiber.Ctx, a *entity.Attachment, data []byte) error {
	name := filescan.CleanFilename(a.Filename)
	if name == "" {
		name = "download"
	}
	mime := a.MimeType
	switch {
	case strings.HasSuffix(strings.ToLower(name), ".docx"):
		mime = docxMIME
	case mime == "":
		mime = fiber.MIMEOctetStream
	}
	c.Set(fiber.HeaderContentType, mime)
	c.Set(fiber.HeaderContentDisposition, "attachment; filename*=UTF-8''"+url.PathEscape(name))
	c.Set(fiber.HeaderXContentTypeOptions, "nosniff")
	c.Set(fiber.HeaderCacheControl, "private, no-store")
	return c.Send(data)
}
