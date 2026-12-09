package usecase

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Integration tests run the usecases against a real, migrated Postgres:
//
//	TEST_DATABASE_URL=postgres://... go test ./internal/usecase/
//
// Skipped without it. Every test uses fresh random ids and tags, so they share a DB.

type env struct {
	t    *testing.T
	pool *pgxpool.Pool
	jobs *JobUsecase
}

func newEnv(t *testing.T) *env {
	return newEnvWith(t, JobSettings{JobsPerDay: 1000, StrikeLimit: 2, StrikeWindow: 720 * time.Hour, RescanAfter: 168 * time.Hour})
}

func newEnvWith(t *testing.T, cfg JobSettings) *env {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		// CI=true (GitHub Actions): a missing service is a failure, not a skip.
		if os.Getenv("CI") != "" {
			t.Fatal("TEST_DATABASE_URL not set")
		}
		t.Skip("TEST_DATABASE_URL not set")
	}
	pool, err := pgxpool.New(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return &env{t: t, pool: pool, jobs: NewJobUsecase(repository.NewStore(pool), cfg)}
}

// publish publishes as the wizard does: for the owner's nda draft it first reads the
// NDA preview and confirms that hash (ADR-014 C2), so tests of other rules need not
// repeat the step. Anything else is passed through with no confirmation.
func (e *env) publish(ctx context.Context, v Viewer, id uuid.UUID) (*entity.Job, error) {
	hash := ""
	if j, err := repository.NewStore(e.pool).JobByID(ctx, id); err == nil && j.Visibility == visNDA && j.Status == statusDraft && j.ClientID == v.AccountID {
		if terms, err := e.jobs.NDA(ctx, &v, id, 0); err == nil {
			hash = terms.Hash
		}
	}
	return e.jobs.Publish(ctx, v, id, hash, "test-agent")
}

func clientViewer() Viewer { return Viewer{AccountID: uuid.New(), Roles: []string{"CLIENT"}} }
func modViewer() Viewer    { return Viewer{AccountID: uuid.New(), Roles: []string{"MODERATOR"}} }

// validInput is a job that passes ValidatePublish; tag makes its skills unique to one test.
func validInput(tag string) JobInput {
	return JobInput{
		Title: "Landing page design " + tag, Category: "design", ProjectType: "one_time", Level: "intermediate",
		Skills:       []string{tag, "Figma"},
		Description:  "We need a clean landing page for our new coffee brand, mobile first, with three sections.",
		Deliverables: []string{"Figma file", "Exported assets"}, TargetAudience: "Young professionals",
		BudgetType: "range", BudgetMinVND: 1_000_000, BudgetMaxVND: 2_000_000, DurationDays: 14,
		Deadline: time.Now().In(vnLoc).AddDate(0, 0, 30).Format(time.DateOnly),
	}
}

func tagOf() string { return "t" + strings.ReplaceAll(uuid.NewString(), "-", "")[:12] }

func (e *env) draft(v Viewer, in JobInput) uuid.UUID {
	e.t.Helper()
	j, err := e.jobs.CreateDraft(context.Background(), v, in)
	if err != nil {
		e.t.Fatalf("CreateDraft: %v", err)
	}
	return j.ID
}

func (e *env) open(v Viewer, in JobInput) uuid.UUID {
	e.t.Helper()
	id := e.draft(v, in)
	if _, err := e.publish(context.Background(), v, id); err != nil {
		e.t.Fatalf("Publish: %v", err)
	}
	return id
}

// attach inserts an attachment row directly (the upload pipeline arrives with the attachment usecase).
func (e *env) attach(jobID, by uuid.UUID, status, reason string, createdAt time.Time, deleted bool) uuid.UUID {
	e.t.Helper()
	id := uuid.New()
	var del *time.Time
	if deleted {
		del = &createdAt
	}
	_, err := e.pool.Exec(context.Background(), `INSERT INTO job.attachments
		(id, job_id, uploaded_by, filename, size_bytes, content_hash, scan_status, reject_reason, storage_key, created_at, deleted_at)
		VALUES ($1,$2,$3,'a.png',10,'\x01',$4,nullif($5,''),'k',$6,$7)`, id, jobID, by, status, reason, createdAt, del)
	if err != nil {
		e.t.Fatalf("attach: %v", err)
	}
	return id
}

// flaggedQueue walks every page of the moderation queue, oldest first.
func (e *env) flaggedQueue(m Viewer) []JobView {
	e.t.Helper()
	var all []JobView
	for cursor := ""; ; {
		page, err := e.jobs.ListFlagged(context.Background(), m, cursor)
		if err != nil {
			e.t.Fatal(err)
		}
		all = append(all, page.Items...)
		if cursor = page.NextCursor; cursor == "" {
			return all
		}
	}
}

func TestJob_CreateDraft_ClientRole_Draft(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	j, err := e.jobs.CreateDraft(ctx, c, validInput(tagOf()))
	if err != nil {
		t.Fatal(err)
	}
	if j.Status != "draft" || j.ClientID != c.AccountID || j.PublishedAt != nil || j.Flags == nil || len(j.Flags) != 0 {
		t.Fatalf("job = %+v", j)
	}
	_, err = e.jobs.CreateDraft(ctx, Viewer{AccountID: uuid.New(), Roles: []string{"FREELANCER"}}, validInput(tagOf()))
	if !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer err = %v, want ErrForbidden", err)
	}
	if _, err = e.jobs.CreateDraft(ctx, Viewer{AccountID: uuid.New(), Roles: []string{"BOTH"}}, validInput(tagOf())); err != nil {
		t.Fatalf("BOTH err = %v", err)
	}
}

func TestJob_CreateDraft_EmptyAndFigma_StoredAsNullAndNormalized(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	empty, err := e.jobs.CreateDraft(ctx, c, JobInput{})
	if err != nil {
		t.Fatal(err)
	}
	if empty.Category != "" || empty.BudgetType != "" || empty.BudgetMinVND != 0 || empty.DurationDays != 0 ||
		empty.Deadline != "" || empty.FigmaURL != "" || empty.Skills == nil {
		t.Fatalf("empty draft = %+v", empty)
	}
	in := validInput(tagOf())
	in.FigmaURL = " https://figma.com/file/ABCDEFGHIJ/My-Name?utm=x "
	j, err := e.jobs.CreateDraft(ctx, c, in)
	if err != nil {
		t.Fatal(err)
	}
	if j.FigmaURL != "https://www.figma.com/file/ABCDEFGHIJ" || j.Deadline != in.Deadline || j.BudgetMaxVND != 2_000_000 {
		t.Fatalf("job = %+v", j)
	}
	in.Title = strings.Repeat("x", 121)
	_, err = e.jobs.CreateDraft(ctx, c, in)
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["title"] == "" {
		t.Fatalf("err = %v, want ValidationError on title", err)
	}
}

func TestJob_CreateDraftAndUpdate_OffensiveTitle_StoredMasked(t *testing.T) {
	e := newEnv(t)
	ctx, c := context.Background(), clientViewer()
	in := validInput(tagOf())
	in.Title = "Landing page vcl " + tagOf()
	j, err := e.jobs.CreateDraft(ctx, c, in)
	if err != nil {
		t.Fatal(err)
	}
	stored, err := repository.NewStore(e.pool).JobByID(ctx, j.ID)
	if err != nil || stored.Title != "Landing page *** "+in.Title[len("Landing page vcl "):] {
		t.Fatalf("stored title = %q, %v (ADR-067)", stored.Title, err)
	}
	in.Description = "Mô tả: đéo cần gấp. " + in.Description
	u, err := e.jobs.Update(ctx, c, j.ID, in)
	if err != nil || u.Description[:len("Mô tả: *** cần gấp.")] != "Mô tả: *** cần gấp." {
		t.Fatalf("updated description = %q, %v", u.Description, err)
	}
}

func TestJob_CreateDraft_OverDailyLimit_RateLimited(t *testing.T) {
	e, ctx := newEnvWith(t, JobSettings{JobsPerDay: 2, StrikeLimit: 2, StrikeWindow: 720 * time.Hour, RescanAfter: 168 * time.Hour}), context.Background()
	c := clientViewer()
	e.draft(c, validInput(tagOf()))
	id2 := e.draft(c, validInput(tagOf()))
	if _, err := e.jobs.CreateDraft(ctx, c, validInput(tagOf())); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("third err = %v, want ErrRateLimited", err)
	}
	// Deleting a job does not hand the quota back.
	if err := e.jobs.Delete(ctx, c, id2); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.CreateDraft(ctx, c, validInput(tagOf())); !errors.Is(err, ErrRateLimited) {
		t.Fatalf("after delete err = %v, want ErrRateLimited", err)
	}
	if _, err := e.jobs.CreateDraft(ctx, clientViewer(), validInput(tagOf())); err != nil {
		t.Fatalf("other client err = %v", err)
	}
}

func TestJob_Publish_Valid_OpenWithPublishedAt(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.draft(c, validInput(tagOf()))
	j, err := e.publish(ctx, c, id)
	if err != nil {
		t.Fatal(err)
	}
	if j.Status != "open" || j.PublishedAt == nil || j.FlaggedAt != nil || len(j.Flags) != 0 {
		t.Fatalf("job = %+v", j)
	}
	if _, err = e.publish(ctx, Viewer{AccountID: uuid.New(), Roles: []string{"FREELANCER"}}, id); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer err = %v, want ErrForbidden", err)
	}
	if _, err = e.publish(ctx, clientViewer(), id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger err = %v, want ErrNotFound", err)
	}
	if _, err = e.publish(ctx, c, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown id err = %v, want ErrNotFound", err)
	}
}

func TestJob_Publish_Invalid_ValidationFields(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	in := validInput(tagOf())
	in.Deadline = ""
	id := e.draft(c, in)
	_, err := e.publish(ctx, c, id)
	var ve *ValidationError
	if !errors.As(err, &ve) || ve.Fields["deadline"] == "" || !errors.Is(err, ErrValidation) {
		t.Fatalf("err = %v, want ValidationError on deadline", err)
	}
	got, err := e.jobs.Get(ctx, &c, id)
	if err != nil || got.Job.Status != "draft" {
		t.Fatalf("job after failed publish = %+v, %v", got, err)
	}
}

func TestJob_PublishTwice_Idempotent(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.draft(c, validInput(tagOf()))
	first, err := e.publish(ctx, c, id)
	if err != nil {
		t.Fatal(err)
	}
	second, err := e.publish(ctx, c, id)
	if err != nil {
		t.Fatalf("second publish: %v", err)
	}
	if second.Status != "open" || !second.PublishedAt.Equal(*first.PublishedAt) {
		t.Fatalf("first = %+v second = %+v", first, second)
	}
}

func TestJob_Publish_PendingAttachment_PendingError(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.draft(c, validInput(tagOf()))
	now := time.Now().UTC()
	pending := e.attach(id, c.AccountID, "pending", "", now, false)
	e.attach(id, c.AccountID, "pending", "", now, true) // removed: not blocking
	e.attach(id, c.AccountID, "clean", "", now, false)
	_, err := e.publish(ctx, c, id)
	var pe *PendingError
	if !errors.As(err, &pe) || !errors.Is(err, ErrAttachmentsPending) || !slices.Equal(pe.IDs, []uuid.UUID{pending}) {
		t.Fatalf("err = %v, want PendingError{%s}", err, pending)
	}
	if _, err = e.pool.Exec(ctx, `UPDATE job.attachments SET deleted_at = now() WHERE id = $1`, pending); err != nil {
		t.Fatal(err)
	}
	if _, err = e.publish(ctx, c, id); err != nil {
		t.Fatalf("publish after removing the pending file: %v", err)
	}
}

func TestJob_PostingBlocked_TwoMaliciousUploads(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	bad, ok := clientViewer(), clientViewer()
	id := e.draft(bad, validInput(tagOf()))
	now := time.Now().UTC()
	e.attach(id, bad.AccountID, "rejected", "infected", now, false)
	if _, err := e.jobs.CreateDraft(ctx, bad, validInput(tagOf())); err != nil {
		t.Fatalf("one strike must not block: %v", err)
	}
	e.attach(id, bad.AccountID, "rejected", "infected", now, true) // a removed file still counts
	if _, err := e.jobs.CreateDraft(ctx, bad, validInput(tagOf())); !errors.Is(err, ErrPostingBlocked) {
		t.Fatalf("CreateDraft err = %v, want ErrPostingBlocked", err)
	}
	if _, err := e.publish(ctx, bad, id); !errors.Is(err, ErrPostingBlocked) {
		t.Fatalf("Publish err = %v, want ErrPostingBlocked", err)
	}
	// Other reasons (heuristic too: encrypted, macro, scan limits), old strikes
	// and other accounts do not count.
	id2 := e.draft(ok, validInput(tagOf()))
	e.attach(id2, ok.AccountID, "rejected", "size", now, false)
	e.attach(id2, ok.AccountID, "rejected", "archive", now, false)
	e.attach(id2, ok.AccountID, "rejected", "heuristic", now, false)
	e.attach(id2, ok.AccountID, "rejected", "heuristic", now, false)
	e.attach(id2, ok.AccountID, "rejected", "infected", now.Add(-31*24*time.Hour), false)
	e.attach(id2, ok.AccountID, "rejected", "infected", now.Add(-40*24*time.Hour), false)
	e.attach(id2, uuid.New(), "rejected", "infected", now, false) // uploaded by somebody else
	if _, err := e.publish(ctx, ok, id2); err != nil {
		t.Fatalf("Publish err = %v", err)
	}
}

func TestJob_PublishWithContact_FlaggedAndListed(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, m := clientViewer(), modViewer()
	in := validInput(tagOf())
	in.Description += " Contact me on t.me/x for details."
	j, err := e.publish(ctx, c, e.draft(c, in))
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(j.Flags, []string{"off_platform_contact"}) || j.FlaggedAt == nil {
		t.Fatalf("job = %+v", j)
	}
	var found bool
	for _, it := range e.flaggedQueue(m) {
		if it.Job.FlaggedAt == nil || it.Job.Status != "open" {
			t.Fatalf("queue holds an unflagged or non-open job: %+v", it.Job)
		}
		found = found || it.Job.ID == j.ID
	}
	if !found {
		t.Fatal("flagged job missing from the moderator queue")
	}
}

func TestJob_UpdateOpenAddsContact_Flagged(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	in := validInput(tagOf())
	id := e.open(c, in)
	in.Description += " Reach me at zalo.me/1 after you apply."
	j, err := e.jobs.Update(ctx, c, id, in)
	if err != nil {
		t.Fatal(err)
	}
	if j.FlaggedAt == nil || !slices.Contains(j.Flags, "off_platform_contact") || j.Status != "open" {
		t.Fatalf("job = %+v", j)
	}
	first := *j.FlaggedAt
	in.Description += " Also t.me/y."
	j, err = e.jobs.Update(ctx, c, id, in)
	if err != nil || j.FlaggedAt == nil || !j.FlaggedAt.Equal(first) {
		t.Fatalf("flagged_at must keep the earliest mark: %+v, %v", j, err)
	}
}

// An edit that drops the contact link clears the mark, so the job leaves the
// moderation queue; a stale mark with no flags never shows there either.
func TestJob_UpdateOpenRemovesContact_LeavesQueue(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, m := clientViewer(), modViewer()
	in := validInput(tagOf())
	clean := in.Description
	in.Description += " Contact me on t.me/x for details."
	id := e.open(c, in)
	in.Description = clean
	j, err := e.jobs.Update(ctx, c, id, in)
	if err != nil || len(j.Flags) != 0 || j.FlaggedAt != nil {
		t.Fatalf("job = %+v, %v; want no flags and no flagged_at", j, err)
	}
	stale := e.open(c, validInput(tagOf()))
	if _, err := e.pool.Exec(ctx, `UPDATE job.jobs SET flagged_at = now() WHERE id = $1`, stale); err != nil {
		t.Fatal(err)
	}
	for _, it := range e.flaggedQueue(m) {
		if it.Job.ID == id || it.Job.ID == stale || len(it.Job.Flags) == 0 {
			t.Fatalf("queue holds a job without flags: %+v", it.Job)
		}
	}
}

func TestJob_UpdateDraftAndOpen_ReplacesContentAndValidates(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.draft(c, JobInput{Title: "Work in progress"})
	in := validInput(tagOf())
	j, err := e.jobs.Update(ctx, c, id, in)
	if err != nil || j.Title != in.Title || j.Category != "design" || j.UpdatedAt.Before(j.CreatedAt) {
		t.Fatalf("draft update = %+v, %v", j, err)
	}
	if _, err = e.jobs.Update(ctx, clientViewer(), id, in); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger err = %v, want ErrNotFound", err)
	}
	if _, err = e.jobs.Update(ctx, Viewer{AccountID: c.AccountID, Roles: []string{"FREELANCER"}}, id, in); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer err = %v, want ErrForbidden", err)
	}
	// An open job must stay publishable: a draft-grade edit is rejected.
	if _, err = e.publish(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	bad := in
	bad.Deadline = ""
	var ve *ValidationError
	if _, err = e.jobs.Update(ctx, c, id, bad); !errors.As(err, &ve) || ve.Fields["deadline"] == "" {
		t.Fatalf("open update err = %v, want ValidationError on deadline", err)
	}
	in.Title = "Landing page redesign " + tagOf()
	if j, err = e.jobs.Update(ctx, c, id, in); err != nil || j.Title != in.Title || j.PublishedAt == nil {
		t.Fatalf("open update = %+v, %v", j, err)
	}
}

func TestJob_UpdateClosed_InvalidState(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	in := validInput(tagOf())
	id := e.open(c, in)
	if _, err := e.jobs.Close(ctx, c, id, "hired elsewhere"); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Update(ctx, c, id, in); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("err = %v, want ErrInvalidState", err)
	}
	if _, err := e.publish(ctx, c, id); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("publish closed err = %v, want ErrInvalidState", err)
	}
}

func TestJob_StrangerReadsDraft_NotFound(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, other, m := clientViewer(), clientViewer(), modViewer()
	draft := e.draft(c, validInput(tagOf()))
	open := e.open(c, validInput(tagOf()))
	if _, err := e.jobs.Get(ctx, nil, draft); !errors.Is(err, ErrNotFound) {
		t.Fatalf("guest err = %v, want ErrNotFound", err)
	}
	if _, err := e.jobs.Get(ctx, &other, draft); !errors.Is(err, ErrNotFound) {
		t.Fatalf("other client err = %v, want ErrNotFound", err)
	}
	for name, v := range map[string]*Viewer{"owner": &c, "moderator": &m} {
		if got, err := e.jobs.Get(ctx, v, draft); err != nil || got.Job.ID != draft {
			t.Fatalf("%s: %+v, %v", name, got, err)
		}
	}
	for name, v := range map[string]*Viewer{"guest": nil, "other client": &other} {
		got, err := e.jobs.Get(ctx, v, open)
		if err != nil || got.Job.Status != "open" || got.Attachments == nil || got.ApplicantsCount != 0 {
			t.Fatalf("%s: %+v, %v", name, got, err)
		}
	}
	if _, err := e.jobs.Get(ctx, &c, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown id err = %v, want ErrNotFound", err)
	}
}

func TestJob_Get_AttachmentVisibility(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.open(c, validInput(tagOf()))
	now := time.Now().UTC()
	clean := e.attach(id, c.AccountID, "clean", "", now, false)
	pending := e.attach(id, c.AccountID, "pending", "", now, false)
	rejected := e.attach(id, c.AccountID, "rejected", "infected", now, false)
	e.attach(id, c.AccountID, "clean", "", now, true)
	ids := func(v *Viewer) []uuid.UUID {
		got, err := e.jobs.Get(ctx, v, id)
		if err != nil {
			t.Fatal(err)
		}
		out := make([]uuid.UUID, len(got.Attachments))
		for i, a := range got.Attachments {
			out[i] = a.ID
		}
		slices.SortFunc(out, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
		return out
	}
	want := []uuid.UUID{clean, pending, rejected}
	slices.SortFunc(want, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
	if got := ids(&c); !slices.Equal(got, want) {
		t.Fatalf("owner sees %v, want %v", got, want)
	}
	for name, v := range map[string]*Viewer{"guest": nil, "freelancer": {AccountID: uuid.New(), Roles: []string{"FREELANCER"}}} {
		if got := ids(v); !slices.Equal(got, []uuid.UUID{clean}) {
			t.Fatalf("%s sees %v, want only the clean file", name, got)
		}
	}
}

func TestJob_Close_OwnerAndReasonRules(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.draft(c, validInput(tagOf()))
	for _, bad := range []string{"", "   ", strings.Repeat("x", 201), "bad\x00reason", "bad\xc3\x28reason"} {
		var ve *ValidationError
		if _, err := e.jobs.Close(ctx, c, id, bad); !errors.As(err, &ve) || ve.Fields["reason"] == "" {
			t.Fatalf("reason %q err = %v, want ValidationError on reason", bad, err)
		}
	}
	if _, err := e.jobs.Close(ctx, clientViewer(), id, "nope"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger err = %v, want ErrNotFound", err)
	}
	if _, err := e.jobs.Close(ctx, Viewer{AccountID: uuid.New(), Roles: []string{"FREELANCER"}}, id, "nope"); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer err = %v, want ErrForbidden", err)
	}
	j, err := e.jobs.Close(ctx, c, id, strings.Repeat("x", 200))
	if err != nil || j.Status != "closed" || j.ClosedAt == nil || j.CloseReason != strings.Repeat("x", 200) {
		t.Fatalf("close = %+v, %v", j, err)
	}
	again, err := e.jobs.Close(ctx, c, id, "different reason")
	if err != nil || again.CloseReason != j.CloseReason || !again.ClosedAt.Equal(*j.ClosedAt) {
		t.Fatalf("second close = %+v, %v", again, err)
	}
}

func TestJob_ModeratorClose_ReasonPrefixed(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, m := clientViewer(), modViewer()
	in := validInput(tagOf())
	in.Description += " Message t.me/x please."
	id := e.open(c, in)
	j, err := e.jobs.Close(ctx, m, id, "spam")
	if err != nil {
		t.Fatal(err)
	}
	if j.Status != "closed" || j.CloseReason != "moderation: spam" {
		t.Fatalf("job = %+v", j)
	}
	if _, err = e.jobs.ListFlagged(ctx, c, ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("client queue err = %v, want ErrForbidden", err)
	}
	// A closed job leaves the moderation queue (walk every page: the shared queue is long).
	for _, it := range e.flaggedQueue(m) {
		if it.Job.ID == id {
			t.Fatal("closed job still in the flagged queue")
		}
	}
	if _, err = e.jobs.Close(ctx, Viewer{AccountID: uuid.New(), Roles: []string{"ADMIN"}}, e.open(c, validInput(tagOf())), "scam"); err != nil {
		t.Fatalf("admin close: %v", err)
	}
}

func TestJob_Delete_HiddenEverywhere(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	tag := tagOf()
	id := e.open(c, validInput(tag))
	if err := e.jobs.Delete(ctx, clientViewer(), id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger err = %v, want ErrNotFound", err)
	}
	if err := e.jobs.Delete(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Get(ctx, &c, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("Get err = %v, want ErrNotFound", err)
	}
	if err := e.jobs.Delete(ctx, c, id); !errors.Is(err, ErrNotFound) {
		t.Fatalf("second delete err = %v, want ErrNotFound", err)
	}
	mine, err := e.jobs.ListMine(ctx, c, "", "")
	if err != nil || len(mine.Items) != 0 {
		t.Fatalf("ListMine = %+v, %v", mine, err)
	}
	open, err := e.jobs.ListOpen(ctx, OpenFilter{Skills: []string{tag}})
	if err != nil || len(open.Items) != 0 {
		t.Fatalf("ListOpen = %+v, %v", open, err)
	}
	// Any state can be deleted, including a closed job.
	closed := e.open(c, validInput(tagOf()))
	if _, err = e.jobs.Close(ctx, c, closed, "done"); err != nil {
		t.Fatal(err)
	}
	if err = e.jobs.Delete(ctx, c, closed); err != nil {
		t.Fatalf("delete closed: %v", err)
	}
}

func TestJob_ListMine_StatusFilterAndCursor(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	d1 := e.draft(c, validInput(tagOf()))
	o1 := e.open(c, validInput(tagOf()))
	d2 := e.draft(c, validInput(tagOf()))
	e.draft(clientViewer(), validInput(tagOf())) // somebody else's
	all, err := e.jobs.ListMine(ctx, c, "", "")
	if err != nil || len(all.Items) != 3 || all.Items[0].Job.ID != d2 || all.Items[2].Job.ID != d1 {
		t.Fatalf("all = %+v, %v", all, err)
	}
	drafts, err := e.jobs.ListMine(ctx, c, "draft", "")
	if err != nil || len(drafts.Items) != 2 {
		t.Fatalf("drafts = %+v, %v", drafts, err)
	}
	open, err := e.jobs.ListMine(ctx, c, "open", "")
	if err != nil || len(open.Items) != 1 || open.Items[0].Job.ID != o1 {
		t.Fatalf("open = %+v, %v", open, err)
	}
	var ve *ValidationError
	if _, err = e.jobs.ListMine(ctx, c, "bogus", ""); !errors.As(err, &ve) || ve.Fields["status"] == "" {
		t.Fatalf("bad status err = %v", err)
	}
	if _, err = e.jobs.ListMine(ctx, c, "", "not-a-cursor"); !errors.As(err, &ve) || ve.Fields["cursor"] == "" {
		t.Fatalf("bad cursor err = %v", err)
	}
	if _, err = e.jobs.ListMine(ctx, Viewer{AccountID: c.AccountID, Roles: []string{"FREELANCER"}}, "", ""); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer err = %v, want ErrForbidden", err)
	}
	// Walk two pages of one.
	small := e.jobs
	var seen []uuid.UUID
	cursor := ""
	for i := 0; i < 5; i++ {
		page, err := small.listMine(ctx, c, "", cursor, 1)
		if err != nil {
			t.Fatal(err)
		}
		for _, it := range page.Items {
			seen = append(seen, it.Job.ID)
		}
		if cursor = page.NextCursor; cursor == "" {
			break
		}
	}
	if !slices.Equal(seen, []uuid.UUID{d2, o1, d1}) {
		t.Fatalf("paged = %v, want [%s %s %s]", seen, d2, o1, d1)
	}
}

func TestJob_ListOpen_SkillsCaseInsensitive(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	tag := tagOf()
	mk := func(skill string) uuid.UUID {
		in := validInput(tag)
		in.Skills = []string{skill}
		return e.open(c, in)
	}
	upper := mk("Figma" + tag) // stored mixed-case
	lower := mk("sketch" + tag)
	ids := func(skills ...string) []uuid.UUID {
		t.Helper()
		p, err := e.jobs.ListOpen(ctx, OpenFilter{Skills: skills})
		if err != nil {
			t.Fatal(err)
		}
		out := make([]uuid.UUID, len(p.Items))
		for i, it := range p.Items {
			out[i] = it.Job.ID
		}
		return out
	}
	if got := ids("figma"+tag, "FIGMA"+tag); !slices.Equal(got, []uuid.UUID{upper}) {
		t.Fatalf("lower/duplicate filter = %v, want [%s]", got, upper)
	}
	if got := ids("SKETCH" + tag); !slices.Equal(got, []uuid.UUID{lower}) {
		t.Fatalf("upper filter = %v, want [%s]", got, lower)
	}
}

func TestJob_ListOpen_FilterAndCursor(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	tag := tagOf()
	mk := func(title string, skills ...string) uuid.UUID {
		in := validInput(tag)
		in.Title, in.Skills = title+" "+tag, append([]string{tag}, skills...)
		return e.open(c, in)
	}
	j1 := mk("Landing page 1000 visits", "Figma")
	j2 := mk("Logo for 100% vegan brand", "Sketch")
	j3 := mk("LANDING hero section", "Figma")
	e.draft(c, validInput(tag)) // a draft never lists
	ids := func(p *Page[JobView], err error) []uuid.UUID {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		out := make([]uuid.UUID, len(p.Items))
		for i, it := range p.Items {
			out[i] = it.Job.ID
		}
		return out
	}
	base := OpenFilter{Category: "design", Skills: []string{tag}}

	p1, err := e.jobs.ListOpen(ctx, OpenFilter{Category: "design", Skills: []string{tag}, Limit: 2})
	if got := ids(p1, err); !slices.Equal(got, []uuid.UUID{j3, j2}) || p1.NextCursor == "" {
		t.Fatalf("page 1 = %v cursor %q, want [j3 j2]", got, p1.NextCursor)
	}
	p2, err := e.jobs.ListOpen(ctx, OpenFilter{Category: "design", Skills: []string{tag}, Limit: 2, Cursor: p1.NextCursor})
	if got := ids(p2, err); !slices.Equal(got, []uuid.UUID{j1}) || p2.NextCursor != "" {
		t.Fatalf("page 2 = %v cursor %q, want [j1]", got, p2.NextCursor)
	}

	f := base
	f.Skills = []string{"Figma", "Nope"}
	f.Q = tag // narrow the shared table down to this test's jobs
	if got := ids(e.jobs.ListOpen(ctx, f)); !slices.Equal(got, []uuid.UUID{j3, j1}) {
		t.Fatalf("Figma = %v, want [j3 j1]", got)
	}
	f = base
	f.Q = "landing"
	if got := ids(e.jobs.ListOpen(ctx, f)); !slices.Equal(got, []uuid.UUID{j3, j1}) {
		t.Fatalf("Q landing (case-insensitive) = %v, want [j3 j1]", got)
	}
	f.Q = "100%"
	if got := ids(e.jobs.ListOpen(ctx, f)); !slices.Equal(got, []uuid.UUID{j2}) {
		t.Fatalf(`Q "100%%" = %v, want [j2] (the percent sign is literal)`, got)
	}
	f.Q = `a_b\c`
	if got := ids(e.jobs.ListOpen(ctx, f)); len(got) != 0 {
		t.Fatalf("Q with _ and backslash = %v, want none", got)
	}
	f = base
	f.Category = "music"
	if got := ids(e.jobs.ListOpen(ctx, f)); len(got) != 0 {
		t.Fatalf("other category = %v, want none", got)
	}
	f = base
	f.Limit = 500 // capped at 50, still fine
	if got := ids(e.jobs.ListOpen(ctx, f)); len(got) != 3 {
		t.Fatalf("limit cap = %v, want 3 jobs", got)
	}
	f.Cursor = base64.RawURLEncoding.EncodeToString([]byte("garbage"))
	var ve *ValidationError
	if _, err = e.jobs.ListOpen(ctx, f); !errors.As(err, &ve) || ve.Fields["cursor"] == "" {
		t.Fatalf("bad cursor err = %v", err)
	}
}

func TestJob_ListFlagged_OldestFirstModeratorsOnly(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, m := clientViewer(), modViewer()
	mk := func() uuid.UUID {
		in := validInput(tagOf())
		in.Description += " t.me/x"
		return e.open(c, in)
	}
	a, b := mk(), mk()
	for _, v := range []Viewer{c, {AccountID: uuid.New(), Roles: []string{"FREELANCER"}}} {
		if _, err := e.jobs.ListFlagged(ctx, v, ""); !errors.Is(err, ErrForbidden) {
			t.Fatalf("%v err = %v, want ErrForbidden", v.Roles, err)
		}
	}
	var order []uuid.UUID
	for _, it := range e.flaggedQueue(m) {
		if it.Job.ID == a || it.Job.ID == b {
			order = append(order, it.Job.ID)
		}
	}
	if !slices.Equal(order, []uuid.UUID{a, b}) {
		t.Fatalf("queue order = %v, want [%s %s]", order, a, b)
	}
}

func TestJob_ListOpen_UnsafeInput_ValidationError(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	tooMany := make([]string, 16)
	for i := range tooMany {
		tooMany[i] = "s"
	}
	for name, tc := range map[string]struct {
		f     OpenFilter
		field string
	}{
		"NUL in q":                  {OpenFilter{Q: "a\x00b"}, "q"},
		"invalid UTF-8 in q":        {OpenFilter{Q: "\xc3\x28"}, "q"},
		"q over 100 runes":          {OpenFilter{Q: strings.Repeat("ê", 101)}, "q"},
		"NUL in category":           {OpenFilter{Category: "design\x00"}, "category"},
		"invalid UTF-8 in category": {OpenFilter{Category: "\xff"}, "category"},
		"unknown category":          {OpenFilter{Category: "cooking"}, "category"},
		"NUL in skill":              {OpenFilter{Skills: []string{"Figma", "a\x00"}}, "skills"},
		"invalid UTF-8 in skill":    {OpenFilter{Skills: []string{"\xc3\x28"}}, "skills"},
		"more than 15 skills":       {OpenFilter{Skills: tooMany}, "skills"},
	} {
		var ve *ValidationError
		if _, err := e.jobs.ListOpen(ctx, tc.f); !errors.As(err, &ve) || ve.Fields[tc.field] == "" {
			t.Errorf("%s: err = %v, want ValidationError on %q", name, err, tc.field)
		}
	}
	// Edge values that are fine: exactly 100 runes, 15 skills, accented text.
	ok := OpenFilter{Q: strings.Repeat("ê", 100), Skills: tooMany[:15], Category: "music"}
	if _, err := e.jobs.ListOpen(ctx, ok); err != nil {
		t.Fatalf("valid filter: %v", err)
	}
	// A cursor with an extreme (but well-formed) date must not reach Postgres as an error.
	far := encodeCursor(time.Date(9999, 12, 31, 0, 0, 0, 0, time.UTC), uuid.New())
	if _, err := e.jobs.ListOpen(ctx, OpenFilter{Cursor: far}); err != nil {
		t.Fatalf("far-future cursor: %v", err)
	}
	if _, err := e.jobs.ListOpen(ctx, OpenFilter{Cursor: encodeCursor(time.Time{}, uuid.New())}); err != nil {
		t.Fatalf("year-1 cursor: %v", err)
	}
}

func TestJob_ListOpen_SameInstant_PagesWithoutGapsOrRepeats(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	instant := time.Now().UTC().Truncate(time.Microsecond)
	e.jobs.now = func() time.Time { return instant } // every job gets the same published_at
	c, tag := clientViewer(), tagOf()
	want := []uuid.UUID{e.open(c, validInput(tag)), e.open(c, validInput(tag)), e.open(c, validInput(tag))}
	slices.SortFunc(want, func(a, b uuid.UUID) int { return -strings.Compare(a.String(), b.String()) }) // id DESC breaks the tie
	f := OpenFilter{Skills: []string{tag}, Limit: 2}
	p1, err := e.jobs.ListOpen(ctx, f)
	if err != nil || len(p1.Items) != 2 || p1.NextCursor == "" {
		t.Fatalf("page 1 = %+v, %v", p1, err)
	}
	f.Cursor = p1.NextCursor
	p2, err := e.jobs.ListOpen(ctx, f)
	if err != nil || len(p2.Items) != 1 || p2.NextCursor != "" {
		t.Fatalf("page 2 = %+v, %v", p2, err)
	}
	got := []uuid.UUID{p1.Items[0].Job.ID, p1.Items[1].Job.ID, p2.Items[0].Job.ID}
	if !slices.Equal(got, want) {
		t.Fatalf("paged ids = %v, want %v (no gaps, no repeats, id DESC)", got, want)
	}
}

func TestJob_CreateDraft_Concurrent_QuotaHolds(t *testing.T) {
	e, ctx := newEnvWith(t, JobSettings{JobsPerDay: 2, StrikeLimit: 2, StrikeWindow: 720 * time.Hour, RescanAfter: 168 * time.Hour}), context.Background()
	c := clientViewer()
	const n = 12
	errs := make(chan error, n)
	start := make(chan struct{})
	for i := 0; i < n; i++ {
		go func() {
			<-start
			_, err := e.jobs.CreateDraft(ctx, c, validInput(tagOf()))
			errs <- err
		}()
	}
	close(start)
	var created, limited int
	for i := 0; i < n; i++ {
		switch err := <-errs; {
		case err == nil:
			created++
		case errors.Is(err, ErrRateLimited):
			limited++
		default:
			t.Fatalf("unexpected error: %v", err)
		}
	}
	if created != 2 || limited != n-2 {
		t.Fatalf("created %d, rate limited %d; want exactly 2 and %d", created, limited, n-2)
	}
}

// ndaInput is a confidential job that passes ValidatePublish.
func ndaInput(tag string) JobInput {
	in := validInput(tag)
	in.Visibility, in.Summary = "nda", "Thiết kế lại trang bán hàng cho một thương hiệu cà phê"
	in.NDAPenaltyVND, in.NDAExtraTerms = 5_000_000, "Không đăng ảnh thiết kế lên portfolio."
	return in
}

func (e *env) get(v Viewer, id uuid.UUID) *entity.Job {
	e.t.Helper()
	view, err := e.jobs.Get(context.Background(), &v, id)
	if err != nil {
		e.t.Fatalf("Get: %v", err)
	}
	return view.Job
}

func TestJob_CreateDraft_EmptyVisibility_Public(t *testing.T) {
	e := newEnv(t)
	c := clientViewer()
	in := validInput(tagOf())
	in.Visibility = ""
	j := e.get(c, e.draft(c, in))
	if j.Visibility != "public" {
		t.Fatalf("visibility = %q, want public", j.Visibility)
	}
}

func TestJob_PublicJob_NDAFieldsCleared(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	in := validInput(tagOf())
	in.NDAPenaltyVND, in.NDAExtraTerms = 5_000_000, "Stray terms from a form that switched back to public."
	id := e.draft(c, in)
	if j := e.get(c, id); j.NDAPenaltyVND != 0 || j.NDAExtraTerms != "" {
		t.Fatalf("draft kept stray NDA fields: penalty=%d terms=%q", j.NDAPenaltyVND, j.NDAExtraTerms)
	}
	if _, err := e.publish(ctx, c, id); err != nil {
		t.Fatal(err)
	}
	if j := e.get(c, id); j.NDAPenaltyVND != 0 || j.NDAExtraTerms != "" || j.NDAHash != nil || j.NDATemplate != "" {
		t.Fatalf("open public job = penalty %d terms %q template %q hash %x, want all empty", j.NDAPenaltyVND, j.NDAExtraTerms, j.NDATemplate, j.NDAHash)
	}
}

func TestJob_PublishNDA_HashAndTemplateSet(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.draft(c, ndaInput(tagOf()))
	if j := e.get(c, id); j.NDAHash != nil || j.NDATemplate != "" {
		t.Fatalf("draft already has template %q / hash %x", j.NDATemplate, j.NDAHash)
	}
	first, err := e.publish(ctx, c, id)
	if err != nil {
		t.Fatal(err)
	}
	_, want, err := RenderNDA(first)
	if err != nil {
		t.Fatal(err)
	}
	if first.NDATemplate != ndaTemplateV1 || !bytes.Equal(first.NDAHash, want) {
		t.Fatalf("after publish template=%q hash=%x, want nda-v1 / %x", first.NDATemplate, first.NDAHash, want)
	}
	if stored := e.get(c, id); stored.NDATemplate != ndaTemplateV1 || !bytes.Equal(stored.NDAHash, want) {
		t.Fatalf("stored template=%q hash=%x, want nda-v1 / %x", stored.NDATemplate, stored.NDAHash, want)
	}
	second, err := e.publish(ctx, c, id)
	if err != nil || !bytes.Equal(second.NDAHash, want) {
		t.Fatalf("second publish = %x, %v; want the same hash", second.NDAHash, err)
	}
}

func TestJob_PublishNDA_MissingSummaryOrPenalty_ValidationError(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	in := ndaInput(tagOf())
	in.Summary, in.NDAPenaltyVND = "", 0
	id := e.draft(c, in) // a draft may lack both
	var ve *ValidationError
	_, err := e.publish(ctx, c, id)
	if !errors.As(err, &ve) || ve.Fields["summary"] != "required" || ve.Fields["nda_penalty_vnd"] == "" {
		t.Fatalf("err = %v, want ValidationError on summary and nda_penalty_vnd", err)
	}
	if j := e.get(c, id); j.Status != "draft" || j.NDAHash != nil {
		t.Fatalf("job after failed publish = %+v", j)
	}
}

func TestJob_UpdateOpenNDA_SameNDAFields_OK(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	in := ndaInput(tagOf())
	id := e.open(c, in)
	before := e.get(c, id)

	// The web re-sends the whole body: a new title with every NDA field as it was.
	in.Title = "Landing page redesign " + tagOf()
	j, err := e.jobs.Update(ctx, c, id, in)
	if err != nil {
		t.Fatalf("update with unchanged NDA fields: %v", err)
	}
	if j.Title != in.Title || !bytes.Equal(j.NDAHash, before.NDAHash) || j.NDATemplate != ndaTemplateV1 {
		t.Fatalf("after update title=%q template=%q hash=%x, want the new title and hash %x", j.Title, j.NDATemplate, j.NDAHash, before.NDAHash)
	}

	// Same terms typed on Windows (CRLF, trailing blanks) are the same terms.
	in.NDAExtraTerms = "Không đăng ảnh thiết kế lên portfolio.  \r\n"
	in.Summary = "A new summary is not locked: it is not part of the NDA text"
	j, err = e.jobs.Update(ctx, c, id, in)
	if err != nil || !bytes.Equal(j.NDAHash, before.NDAHash) || j.NDAExtraTerms != before.NDAExtraTerms || j.Summary != in.Summary {
		t.Fatalf("CRLF variant = %+v, %v; want accepted, hash and terms unchanged, summary updated", j, err)
	}
}

func TestJob_UpdateOpenPublic_StrayNDAFields_OK(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	in := validInput(tagOf())
	id := e.open(c, in)
	in.NDAPenaltyVND, in.NDAExtraTerms = 5_000_000, "Left over in the form."
	j, err := e.jobs.Update(ctx, c, id, in)
	if err != nil {
		t.Fatalf("stray NDA fields on a public job: %v (nothing stored changes, so no 400)", err)
	}
	if j.Visibility != "public" || j.NDAPenaltyVND != 0 || j.NDAExtraTerms != "" || j.NDAHash != nil {
		t.Fatalf("job = %+v, want public with every NDA field empty", j)
	}
}

func TestJob_UpdateOpenNDA_ChangedNDAField_ValidationError(t *testing.T) {
	tag := tagOf()
	anonymous := validInput(tag)
	anonymous.Visibility = "anonymous"
	cases := []struct {
		name   string
		base   JobInput
		mutate func(*JobInput)
		field  string
	}{
		{"penalty", ndaInput(tag), func(in *JobInput) { in.NDAPenaltyVND = 6_000_000 }, "nda_penalty_vnd"},
		{"extra terms", ndaInput(tag), func(in *JobInput) { in.NDAExtraTerms = "Điều khoản khác." }, "nda_extra_terms"},
		{"extra terms removed", ndaInput(tag), func(in *JobInput) { in.NDAExtraTerms = "" }, "nda_extra_terms"},
		{"nda to public", ndaInput(tag), func(in *JobInput) { in.Visibility = "public" }, "visibility"},
		{"nda to anonymous", ndaInput(tag), func(in *JobInput) { in.Visibility = "anonymous" }, "visibility"},
		{"public to nda", validInput(tag), func(in *JobInput) { *in = ndaInput(tag) }, "visibility"},
		{"anonymous to nda", anonymous, func(in *JobInput) { *in = ndaInput(tag) }, "visibility"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			e, ctx := newEnv(t), context.Background()
			owner := clientViewer()
			id := e.open(owner, c.base)
			before := e.get(owner, id)
			in := c.base
			c.mutate(&in)
			_, err := e.jobs.Update(ctx, owner, id, in)
			var ve *ValidationError
			if !errors.As(err, &ve) || !strings.Contains(ve.Fields[c.field], "cannot change after publish") {
				t.Fatalf("err = %v, want ValidationError fields[%q] = cannot change after publish", err, c.field)
			}
			after := e.get(owner, id)
			if after.Visibility != before.Visibility || after.NDAPenaltyVND != before.NDAPenaltyVND ||
				after.NDAExtraTerms != before.NDAExtraTerms || !bytes.Equal(after.NDAHash, before.NDAHash) {
				t.Fatalf("rejected update changed the job: before %+v after %+v", before, after)
			}
		})
	}
}

func TestJob_UpdateDraftNDA_FieldsEditable(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	in := ndaInput(tagOf())
	id := e.draft(c, in)

	in.NDAPenaltyVND, in.NDAExtraTerms = 7_000_000, "Điều khoản mới."
	if j, err := e.jobs.Update(ctx, c, id, in); err != nil || j.NDAPenaltyVND != 7_000_000 || j.NDAExtraTerms != "Điều khoản mới." {
		t.Fatalf("edit penalty and terms = %+v, %v", j, err)
	}
	in.Visibility = "public"
	if j, err := e.jobs.Update(ctx, c, id, in); err != nil || j.Visibility != "public" || j.NDAPenaltyVND != 0 || j.NDAExtraTerms != "" {
		t.Fatalf("nda to public = %+v, %v; want the NDA fields cleared", j, err)
	}
	in.Visibility, in.NDAPenaltyVND = "nda", 3_000_000
	if j, err := e.jobs.Update(ctx, c, id, in); err != nil || j.Visibility != "nda" || j.NDAPenaltyVND != 3_000_000 {
		t.Fatalf("public to nda = %+v, %v", j, err)
	}
	if got := e.get(c, id); got.Visibility != "nda" || got.NDAPenaltyVND != 3_000_000 || got.Status != "draft" {
		t.Fatalf("stored = %+v", got)
	}
}

// The summary is the only text a guest sees of an nda job, and the extra terms are
// client text too: both go through LinkFlags like the description does.
func TestJob_SummaryContact_Flagged(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, m := clientViewer(), modViewer()

	in := ndaInput(tagOf())
	in.Summary = "Thiết kế lại trang bán hàng, gọi 0912345678 để biết thêm"
	id := e.draft(c, in)
	if j := e.get(c, id); !slices.Equal(j.Flags, []string{"phone"}) {
		t.Fatalf("draft flags = %v, want [phone]", j.Flags)
	}
	j, err := e.publish(ctx, c, id)
	if err != nil || !slices.Equal(j.Flags, []string{"phone"}) || j.FlaggedAt == nil {
		t.Fatalf("published = %+v, %v; want flagged with phone", j, err)
	}
	var queued bool
	for _, it := range e.flaggedQueue(m) {
		queued = queued || it.Job.ID == id
	}
	if !queued {
		t.Fatal("job with a phone number in its summary is missing from the moderator queue")
	}

	// Adding a contact to the summary of an open job flags it too.
	open := validInput(tagOf())
	oid := e.open(c, open)
	open.Summary = "Liên hệ qua zalo.me/123 sau khi ứng tuyển"
	j, err = e.jobs.Update(ctx, c, oid, open)
	if err != nil || j.FlaggedAt == nil || !slices.Equal(j.Flags, []string{"off_platform_contact"}) {
		t.Fatalf("open update = %+v, %v; want flagged with off_platform_contact", j, err)
	}
}

func TestJob_NDAExtraTermsContact_FlaggedAtPublish(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()

	clean, err := e.publish(ctx, c, e.draft(c, ndaInput(tagOf())))
	if err != nil || len(clean.Flags) != 0 || clean.FlaggedAt != nil {
		t.Fatalf("clean nda job = %+v, %v; want no flags", clean, err)
	}

	in := ndaInput(tagOf())
	in.NDAExtraTerms = "Liên hệ t.me/abc để trao đổi thêm."
	j, err := e.publish(ctx, c, e.draft(c, in))
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(j.Flags, []string{"off_platform_contact"}) || j.FlaggedAt == nil || j.NDATemplate != ndaTemplateV1 || len(j.NDAHash) != 32 {
		t.Fatalf("published = %+v; want flagged with off_platform_contact and the NDA hash set", j)
	}
}
