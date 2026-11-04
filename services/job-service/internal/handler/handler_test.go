package handler

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// These paths are decided before any usecase runs, so no DB is needed.
func newApp(h *Handler) *fiber.App {
	app := fiber.New()
	h.Register(app, goauth.InternalAuth("hmac"), goauth.InternalAuth("hmac", goauth.InternalAuthOptions{Optional: true}))
	return app
}

func do(t *testing.T, app *fiber.App, method, path, body string, hdr map[string]string) (int, map[string]any) {
	t.Helper()
	status, raw := doRaw(t, app, method, path, body, hdr)
	var env map[string]any
	_ = json.Unmarshal(raw, &env)
	return status, env
}

func doRaw(t *testing.T, app *fiber.App, method, path, body string, hdr map[string]string) (int, []byte) {
	t.Helper()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	for k, v := range hdr {
		req.Header.Set(k, v)
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, raw
}

func errBlock(env map[string]any) map[string]any {
	e, _ := env["error"].(map[string]any)
	return e
}

func errCode(env map[string]any) string {
	code, _ := errBlock(env)["code"].(string)
	return code
}

// signed returns gateway-signed identity headers.
func signed(account, roles string) map[string]string {
	s, ts := goauth.NewHeaderSigner("hmac"), time.Now()
	return map[string]string{goauth.HeaderUserID: account, goauth.HeaderUserRoles: roles,
		goauth.HeaderInternalTimestamp: strconv.FormatInt(ts.Unix(), 10),
		goauth.HeaderInternalSignature: s.Sign(account, "", roles, "", ts)}
}

// failApp serves one route that reports err through fail().
func failApp(err error) *fiber.App {
	app := fiber.New()
	app.Get("/", func(c *fiber.Ctx) error { return fail(c, "test", err) })
	return app
}

func TestFail_SentinelErrors_StatusAndCode(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{usecase.ErrValidation, 400, "VALIDATION_ERROR"},
		{usecase.ErrUploadMismatch, 400, "VALIDATION_ERROR"},
		{usecase.ErrForbidden, 403, "FORBIDDEN"},
		{usecase.ErrPostingBlocked, 403, "POSTING_BLOCKED"},
		{usecase.ErrOwnJob, 403, "OWN_JOB"},
		{usecase.ErrNotFound, 404, "NOT_FOUND"},
		{usecase.ErrInvalidState, 409, "INVALID_STATE"},
		{usecase.ErrAttachmentsPending, 409, "ATTACHMENTS_PENDING"},
		{usecase.ErrAttachmentLimit, 409, "ATTACHMENT_LIMIT"},
		{usecase.ErrAlreadyApplied, 409, "ALREADY_APPLIED"},
		{usecase.ErrJobChanged, 409, "JOB_CHANGED"},
		{usecase.ErrRateLimited, 429, "RATE_LIMITED"},
		{usecase.ErrScanUnavailable, 503, "SCAN_UNAVAILABLE"},
		{errors.New("pq: connection refused at 10.0.0.5"), 500, "INTERNAL"},
	} {
		// Usecases wrap with "<Type>.<Method>: %w"; the mapping must see through it.
		status, env := do(t, failApp(fmt.Errorf("JobUsecase.Publish: %w", tc.err)), "GET", "/", "", nil)
		if status != tc.status || errCode(env) != tc.code || env["success"] != false {
			t.Errorf("%v: got %d %v, want %d %s", tc.err, status, env, tc.status, tc.code)
		}
	}
}

func TestFail_UnknownError_DoesNotLeakDetails(t *testing.T) {
	_, raw := doRaw(t, failApp(errors.New("pq: password authentication failed for user freelance")), "GET", "/", "", nil)
	if strings.Contains(string(raw), "password") {
		t.Fatalf("internal error text leaked: %s", raw)
	}
}

func TestFail_ValidationError_FieldsInDetails(t *testing.T) {
	err := fmt.Errorf("JobUsecase.CreateDraft: %w", &usecase.ValidationError{Fields: map[string]string{"title": "must be 10 to 120 characters"}})
	status, env := do(t, failApp(err), "GET", "/", "", nil)
	fields, _ := errBlock(env)["details"].(map[string]any)["fields"].(map[string]any)
	if status != 400 || fields["title"] != "must be 10 to 120 characters" {
		t.Fatalf("got %d %v, want 400 with details.fields.title", status, env)
	}
}

func TestFail_PendingError_PendingIDsInDetails(t *testing.T) {
	a, b := uuid.New(), uuid.New()
	err := fmt.Errorf("JobUsecase.Publish: %w", &usecase.PendingError{IDs: []uuid.UUID{a, b}})
	status, env := do(t, failApp(err), "GET", "/", "", nil)
	ids, _ := errBlock(env)["details"].(map[string]any)["pending_ids"].([]any)
	if status != 409 || len(ids) != 2 || ids[0] != a.String() || ids[1] != b.String() {
		t.Fatalf("got %d %v, want 409 with details.pending_ids [%s %s]", status, env, a, b)
	}
}

func TestFail_UploadMismatch_ExplainsWithoutInternals(t *testing.T) {
	err := fmt.Errorf("AttachmentUsecase.Complete: %w: upload window expired", usecase.ErrUploadMismatch)
	_, env := do(t, failApp(err), "GET", "/", "", nil)
	msg, _ := errBlock(env)["message"].(string)
	if !strings.Contains(msg, "upload window expired") || strings.Contains(msg, "AttachmentUsecase") {
		t.Fatalf("message = %q, want the reason without the function name", msg)
	}
}

// requireRoutes are every route that needs a signed identity ({id} is filled with a UUID).
var requireRoutes = []struct{ method, path string }{
	{"POST", "/api/v1/jobs"}, {"PUT", "/api/v1/jobs/{id}"}, {"POST", "/api/v1/jobs/{id}/publish"},
	{"POST", "/api/v1/jobs/{id}/close"}, {"DELETE", "/api/v1/jobs/{id}"}, {"GET", "/api/v1/me/jobs"},
	{"POST", "/api/v1/jobs/{id}/attachments"}, {"POST", "/api/v1/jobs/{id}/attachments/{id}/complete"},
	{"DELETE", "/api/v1/jobs/{id}/attachments/{id}"}, {"GET", "/api/v1/moderation/jobs"},
	{"POST", "/api/v1/moderation/jobs/{id}/close"},
	{"POST", "/api/v1/jobs/{id}/proposals"}, {"GET", "/api/v1/jobs/{id}/proposals"}, {"GET", "/api/v1/me/proposals"},
	{"POST", "/api/v1/me/proposals/{id}/withdraw"},
	{"GET", "/api/v1/jobs/{id}/nda"}, {"POST", "/api/v1/jobs/{id}/nda/accept"}, {"GET", "/api/v1/jobs/{id}/access-log"},
	// ADR-014
	{"GET", "/api/v1/jobs/nda-templates"}, {"GET", "/api/v1/jobs/{id}/nda/file"},
	{"POST", "/api/v1/jobs/{id}/nda/versions/preview"}, {"POST", "/api/v1/jobs/{id}/nda/versions"},
}

func fill(path string) string {
	for strings.Contains(path, "{id}") {
		path = strings.Replace(path, "{id}", uuid.NewString(), 1)
	}
	return path
}

func TestRegister_WriteWithoutIdentity_401(t *testing.T) {
	code, env := do(t, newApp(New(nil, nil, nil, nil, nil)), "POST", "/api/v1/jobs", `{}`, nil)
	if code != 401 || env["success"] != false {
		t.Fatalf("POST /jobs without identity: %d %v", code, env)
	}
}

func TestRegister_RequireRoutes_MissingOrForgedIdentity_401(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	forged := map[string]string{goauth.HeaderUserID: uuid.NewString(), goauth.HeaderUserRoles: "ADMIN"}
	for _, r := range requireRoutes {
		for name, hdr := range map[string]map[string]string{"no": nil, "unsigned": forged} {
			if code, _ := do(t, app, r.method, fill(r.path), `{}`, hdr); code != 401 {
				t.Errorf("%s %s with %s identity: %d, want 401", r.method, r.path, name, code)
			}
		}
	}
}

func TestRegister_BadInputRejectedBeforeUsecase(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	h := signed(uuid.NewString(), "CLIENT")
	id := uuid.NewString()
	for _, tc := range []struct {
		method, path, body string
		status             int
		code               string
	}{
		{"POST", "/api/v1/jobs", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/jobs", `{"budget_min_vnd":"lots"}`, 400, "VALIDATION_ERROR"},
		{"PUT", "/api/v1/jobs/not-a-uuid", `{}`, 404, "NOT_FOUND"},
		{"PUT", "/api/v1/jobs/" + id, `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/jobs/nope/publish", ``, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/nope/close", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/" + id + "/close", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/moderation/jobs/" + id + "/close", `{`, 400, "VALIDATION_ERROR"},
		{"DELETE", "/api/v1/jobs/nope", ``, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/" + id + "/attachments", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/jobs/nope/attachments", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/" + id + "/attachments/nope/complete", ``, 404, "NOT_FOUND"},
		{"DELETE", "/api/v1/jobs/" + id + "/attachments/nope", ``, 404, "NOT_FOUND"},
		{"GET", "/api/v1/jobs/nope", ``, 404, "NOT_FOUND"},
		{"GET", "/api/v1/jobs/" + id + "/attachments/nope/content", ``, 404, "NOT_FOUND"},
		{"GET", "/api/v1/jobs/nope/attachments/" + id + "/content", ``, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/nope/proposals", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/" + id + "/proposals", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/jobs/" + id + "/proposals", `{"price_vnd":"cheap"}`, 400, "VALIDATION_ERROR"},
		{"GET", "/api/v1/jobs/nope/proposals", ``, 404, "NOT_FOUND"},
		{"POST", "/api/v1/me/proposals/nope/withdraw", ``, 404, "NOT_FOUND"},
		{"GET", "/api/v1/jobs/nope/nda", ``, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/nope/nda/accept", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/" + id + "/nda/accept", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/jobs/" + id + "/nda/accept", `{"nda_hash":1}`, 400, "VALIDATION_ERROR"},
		{"GET", "/api/v1/jobs/nope/access-log", ``, 404, "NOT_FOUND"},
		// ADR-014
		{"POST", "/api/v1/jobs/" + id + "/publish", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/jobs/" + id + "/publish", `{"nda_confirmed_hash":1}`, 400, "VALIDATION_ERROR"},
		{"GET", "/api/v1/jobs/nope/nda/file", ``, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/nope/nda/versions/preview", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/" + id + "/nda/versions/preview", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/jobs/nope/nda/versions", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/jobs/" + id + "/nda/versions", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/jobs/" + id + "/nda/versions", `{"base_version":"one"}`, 400, "VALIDATION_ERROR"},
	} {
		if code, env := do(t, app, tc.method, tc.path, tc.body, h); code != tc.status || errCode(env) != tc.code {
			t.Errorf("%s %s: %d %v, want %d %s", tc.method, tc.path, code, env, tc.status, tc.code)
		}
	}
}

// denyAll records the key and limit of the hit and refuses it.
type denyAll struct {
	key   string
	limit int
}

func (d *denyAll) Allow(_ context.Context, key string, limit int, _ time.Duration) (bool, time.Duration, error) {
	d.key, d.limit = key, limit
	return false, 7 * time.Second, nil
}

func TestRateLimit_GroupsAndKeys(t *testing.T) {
	acct, jobID := uuid.NewString(), uuid.NewString()
	for _, tc := range []struct {
		name, method, path string
		hdr                map[string]string
		wantKey            string // "read:ip:" alone means "any address"
		wantLimit          int
	}{
		{"guest read keyed by forwarded ip", "GET", "/api/v1/jobs", map[string]string{"X-Forwarded-For": "203.0.113.9, 10.0.0.1"}, "read:ip:203.0.113.9", 120},
		{"account read", "GET", "/api/v1/me/jobs", signed(acct, "CLIENT"), "read:acct:" + acct, 120},
		{"optional identity keys by account", "GET", "/api/v1/jobs/" + jobID, signed(acct, "FREELANCER"), "read:acct:" + acct, 120},
		{"write", "POST", "/api/v1/jobs", signed(acct, "CLIENT"), "write:acct:" + acct, 30},
		{"attachment remove is a write", "DELETE", "/api/v1/jobs/" + jobID + "/attachments/" + jobID, signed(acct, "CLIENT"), "write:acct:" + acct, 30},
		{"moderation close is a write", "POST", "/api/v1/moderation/jobs/" + jobID + "/close", signed(acct, "MODERATOR"), "write:acct:" + acct, 30},
		{"attachment submit is an upload", "POST", "/api/v1/jobs/" + jobID + "/attachments", signed(acct, "CLIENT"), "upload:acct:" + acct, 20},
		{"attachment complete is an upload", "POST", "/api/v1/jobs/" + jobID + "/attachments/" + jobID + "/complete", signed(acct, "CLIENT"), "upload:acct:" + acct, 20},
		{"proposal submit is a write", "POST", "/api/v1/jobs/" + jobID + "/proposals", signed(acct, "FREELANCER"), "write:acct:" + acct, 30},
		{"proposal list for a job is a read", "GET", "/api/v1/jobs/" + jobID + "/proposals", signed(acct, "CLIENT"), "read:acct:" + acct, 120},
		{"my proposals is a read", "GET", "/api/v1/me/proposals", signed(acct, "FREELANCER"), "read:acct:" + acct, 120},
		{"proposal withdraw is a write", "POST", "/api/v1/me/proposals/" + jobID + "/withdraw", signed(acct, "FREELANCER"), "write:acct:" + acct, 30},
		{"nda text is a read", "GET", "/api/v1/jobs/" + jobID + "/nda", signed(acct, "FREELANCER"), "read:acct:" + acct, 120},
		{"nda accept has its own limit", "POST", "/api/v1/jobs/" + jobID + "/nda/accept", signed(acct, "FREELANCER"), "nda:acct:" + acct, 10},
		{"access log is a read", "GET", "/api/v1/jobs/" + jobID + "/access-log", signed(acct, "CLIENT"), "read:acct:" + acct, 120},
		{"download is a read", "GET", "/api/v1/jobs/" + jobID + "/attachments/" + jobID + "/content", nil, "read:ip:", 120},
		{"logo has its own image-sized limit", "GET", "/api/v1/jobs/" + jobID + "/logo", nil, "logo:ip:", 600},
	} {
		lim := &denyAll{}
		req := httptest.NewRequest(tc.method, tc.path, strings.NewReader(`{}`))
		for k, v := range tc.hdr {
			req.Header.Set(k, v)
		}
		h := New(nil, nil, nil, nil, lim)
		resp, err := newApp(h).Test(req)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != 429 || resp.Header.Get("Retry-After") != "8" {
			t.Errorf("%s: %d Retry-After=%q, want 429 and 8", tc.name, resp.StatusCode, resp.Header.Get("Retry-After"))
		}
		keyOK := lim.key == tc.wantKey || (strings.HasSuffix(tc.wantKey, ":ip:") && strings.HasPrefix(lim.key, tc.wantKey))
		if !keyOK || lim.limit != tc.wantLimit {
			t.Errorf("%s: key %q limit %d, want %q %d", tc.name, lim.key, lim.limit, tc.wantKey, tc.wantLimit)
		}
	}
}

func TestParseSkills_CommaSeparated_TrimmedNoEmpties(t *testing.T) {
	for in, want := range map[string]string{
		"":                  "[]",
		"go":                `["go"]`,
		" go , react ,, ,":  `["go","react"]`,
		"a,b,c":             `["a","b","c"]`,
		",,":                "[]",
		"Figma, UI Design ": `["Figma","UI Design"]`,
	} {
		got, _ := json.Marshal(parseSkills(in))
		if string(got) != want {
			t.Errorf("parseSkills(%q) = %s, want %s", in, got, want)
		}
	}
}

func TestJobView_FlagsOnlyForOwnerAndModerator(t *testing.T) {
	owner := uuid.New()
	flagged := time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC)
	for _, tc := range []struct {
		name     string
		viewer   *usecase.Viewer
		wantFlag bool
	}{
		{"guest", nil, false},
		{"freelancer", &usecase.Viewer{AccountID: uuid.New(), Roles: []string{"FREELANCER"}}, false},
		{"other client", &usecase.Viewer{AccountID: uuid.New(), Roles: []string{"CLIENT"}}, false},
		{"owner", &usecase.Viewer{AccountID: owner, Roles: []string{"CLIENT"}}, true},
		{"moderator", &usecase.Viewer{AccountID: uuid.New(), Roles: []string{"MODERATOR"}}, true},
		{"admin", &usecase.Viewer{AccountID: uuid.New(), Roles: []string{"ADMIN"}}, true},
	} {
		j := &entity.Job{ID: uuid.New(), ClientID: owner, Title: "Landing page", Skills: []string{"go"},
			Flags: []string{"telegram"}, FlaggedAt: &flagged}
		raw, err := json.Marshal(toView(tc.viewer, usecase.JobView{Job: j, Attachments: []entity.Attachment{}}))
		if err != nil {
			t.Fatal(err)
		}
		var out struct {
			Job map[string]any `json:"job"`
		}
		_ = json.Unmarshal(raw, &out)
		_, hasFlags := out.Job["flags"]
		_, hasAt := out.Job["flagged_at"]
		if hasFlags != tc.wantFlag || hasAt != tc.wantFlag {
			t.Errorf("%s: flags=%v flagged_at=%v, want both %v: %s", tc.name, hasFlags, hasAt, tc.wantFlag, raw)
		}
		if out.Job["title"] != "Landing page" {
			t.Errorf("%s: public fields lost: %s", tc.name, raw)
		}
		if len(j.Flags) != 1 || j.FlaggedAt == nil {
			t.Errorf("%s: the shared entity was mutated: %+v", tc.name, j)
		}
	}
}

// The route encodes with fiber's JSON encoder, not encoding/json: the keys must vanish there too.
func TestJobView_ThroughEnvelope_GuestSeesNoFlagKeys(t *testing.T) {
	flagged := time.Now()
	j := &entity.Job{ID: uuid.New(), ClientID: uuid.New(), Title: "Landing page", Flags: []string{"telegram"}, FlaggedAt: &flagged}
	app := fiber.New()
	app.Get("/", func(c *fiber.Ctx) error {
		return OK(c, toPage(nil, &usecase.Page[usecase.JobView]{Items: []usecase.JobView{{Job: j}}}))
	})
	_, raw := doRaw(t, app, "GET", "/", "", nil)
	if strings.Contains(string(raw), "flag") || !strings.Contains(string(raw), "Landing page") {
		t.Fatalf("guest response: %s", raw)
	}
}

// A client edits a job by sending back what GET returned: every request key must be a job key.
func TestJobRequest_KeysMatchJobEntity(t *testing.T) {
	raw, _ := json.Marshal(entity.Job{Title: "t", Category: "c", ProjectType: "p", Level: "l", Description: "d", TargetAudience: "a",
		FigmaURL: "f", BudgetType: "b", Skills: []string{"s"}, Deliverables: []string{"x"}, BudgetMinVND: 1, BudgetMaxVND: 2,
		DurationDays: 3, EffortDays: 4, Deadline: "2026-12-01", Visibility: "nda", Summary: "sum", NDAPenaltyVND: 5, NDAExtraTerms: "terms"})
	var job, req map[string]any
	_ = json.Unmarshal(raw, &job)
	reqRaw, _ := json.Marshal(jobRequest{})
	_ = json.Unmarshal(reqRaw, &req)
	if len(req) != 23 { // 18 in P0 + nda_mode, nda_template, nda_articles, nda_file_id (ADR-014) + effort_days
		t.Fatalf("jobRequest has %d keys, want 23", len(req))
	}
	for k := range req {
		if _, ok := job[k]; !ok {
			t.Errorf("request key %q is not a job key", k)
		}
	}
	var back jobRequest
	if err := json.Unmarshal(raw, &back); err != nil || back.Title != "t" || back.ProjectType != "p" || back.BudgetMaxVND != 2 ||
		back.TargetAudience != "a" || back.FigmaURL != "f" || back.DurationDays != 3 || back.EffortDays != 4 || back.Deadline != "2026-12-01" || len(back.Deliverables) != 1 ||
		back.Visibility != "nda" || back.Summary != "sum" || back.NDAPenaltyVND != 5 || back.NDAExtraTerms != "terms" {
		t.Errorf("round trip lost fields: %+v, %v", back, err)
	}
}

func TestSendAttachment_Headers(t *testing.T) {
	const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	for _, tc := range []struct {
		name, filename, mime, wantType, wantName string
	}{
		{"docx overrides the stored zip type", "Brief v2.docx", "application/zip", docx, "Brief%20v2.docx"},
		{"upper-case docx", "BRIEF.DOCX", "application/zip", docx, "BRIEF.DOCX"},
		{"stored type kept", "mock.png", "image/png", "image/png", "mock.png"},
		{"missing type falls back", "mock.png", "", "application/octet-stream", "mock.png"},
		{"name is cleaned and escaped", "a\"b/évil‮.pdf", "application/pdf", "application/pdf", "%C3%A9vil.pdf"},
	} {
		app := fiber.New()
		app.Get("/", func(c *fiber.Ctx) error {
			return sendAttachment(c, &entity.Attachment{Filename: tc.filename, MimeType: tc.mime}, []byte("bytes"))
		})
		resp, err := app.Test(httptest.NewRequest("GET", "/", nil))
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		hdr := resp.Header
		if resp.StatusCode != 200 || string(body) != "bytes" ||
			hdr.Get("Content-Type") != tc.wantType ||
			hdr.Get("Content-Disposition") != "attachment; filename*=UTF-8''"+tc.wantName ||
			hdr.Get("X-Content-Type-Options") != "nosniff" ||
			hdr.Get("Cache-Control") != "private, no-store" {
			t.Errorf("%s: %d %q type=%q disp=%q nosniff=%q cache=%q", tc.name, resp.StatusCode, body, hdr.Get("Content-Type"),
				hdr.Get("Content-Disposition"), hdr.Get("X-Content-Type-Options"), hdr.Get("Cache-Control"))
		}
	}
}

func TestSendLogo_Headers_PublicCacheNosniffCSP(t *testing.T) {
	app := fiber.New()
	app.Get("/", func(c *fiber.Ctx) error { return sendLogo(c, []byte("png")) })
	resp, err := app.Test(httptest.NewRequest("GET", "/", nil))
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	h := resp.Header
	if resp.StatusCode != 200 || string(body) != "png" || h.Get("Content-Type") != "image/png" ||
		h.Get("Cache-Control") != "public, max-age=3600" || h.Get("X-Content-Type-Options") != "nosniff" ||
		h.Get("Content-Security-Policy") != "default-src 'none'" || h.Get("Content-Disposition") != "" {
		t.Fatalf("logo response: %d %v", resp.StatusCode, h)
	}
}

func TestJobLogo_BadIDWithoutIdentity_404NotUnauthorized(t *testing.T) {
	code, env := do(t, newApp(New(nil, nil, nil, nil, nil)), "GET", "/api/v1/jobs/nope/logo", "", nil)
	if code != 404 || errCode(env) != "NOT_FOUND" {
		t.Fatalf("GET /jobs/nope/logo: %d %v", code, env)
	}
}

func TestJobView_OwnerLogo_OnlyForOwner(t *testing.T) {
	owner := uuid.New()
	jv := usecase.JobView{Job: &entity.Job{ID: uuid.New(), ClientID: owner}, Logo: &entity.Attachment{ID: uuid.New()}}
	if got := toView(&usecase.Viewer{AccountID: owner}, jv); got.Logo == nil {
		t.Fatal("owner lost the logo")
	}
	if got := toView(nil, jv); got.Logo != nil {
		t.Fatal("a guest got the owner's logo file")
	}
}

func TestAttachmentContent_AllSlotsBusy_503ScanUnavailable(t *testing.T) {
	h := New(nil, nil, nil, nil, nil)
	for range maxDownloads {
		h.downloads <- struct{}{}
	}
	path := "/api/v1/jobs/" + uuid.NewString() + "/attachments/" + uuid.NewString() + "/content"
	status, env := do(t, newApp(h), "GET", path, "", nil)
	if status != 503 || errCode(env) != "SCAN_UNAVAILABLE" || errBlock(env)["message"] != "download capacity busy; retry shortly" {
		t.Fatalf("got %d %v, want 503 SCAN_UNAVAILABLE busy", status, env)
	}
}

func TestAttachmentContent_BadIDs_DoNotTakeASlot(t *testing.T) {
	h := New(nil, nil, nil, nil, nil)
	if status, _ := do(t, newApp(h), "GET", "/api/v1/jobs/nope/attachments/nope/content", "", nil); status != 404 || len(h.downloads) != 0 {
		t.Fatalf("status %d with %d slots held, want 404 and none", status, len(h.downloads))
	}
}

// Complete holds the staged copy and its inspection in memory, so only
// maxScans run at once; bad ids are refused before taking a slot.
func TestCompleteAttachment_AllSlotsBusy_503ScanUnavailable(t *testing.T) {
	h := New(nil, nil, nil, nil, nil)
	app, who := newApp(h), signed(uuid.NewString(), "CLIENT")
	if status, _ := do(t, app, "POST", "/api/v1/jobs/nope/attachments/nope/complete", "", who); status != 404 || len(h.scans) != 0 {
		t.Fatalf("bad ids: %d with %d slots held, want 404 and none", status, len(h.scans))
	}
	for range maxScans {
		h.scans <- struct{}{}
	}
	path := "/api/v1/jobs/" + uuid.NewString() + "/attachments/" + uuid.NewString() + "/complete"
	status, env := do(t, app, "POST", path, "", who)
	if status != 503 || errCode(env) != "SCAN_UNAVAILABLE" || errBlock(env)["message"] != "scan capacity busy; retry shortly" {
		t.Fatalf("got %d %v, want 503 SCAN_UNAVAILABLE busy", status, env)
	}
}

// Moderation flags of a cover letter go to moderators only; the route encodes with fiber's
// JSON encoder, so the check runs through the envelope.
func TestToProposal_FlagsOnlyForModerators(t *testing.T) {
	p := entity.Proposal{ID: uuid.New(), JobID: uuid.New(), FreelancerID: uuid.New(), PriceVND: 3_000_000, Days: 7,
		CoverLetter: "call 0912345678", Flags: []string{"phone"}, Status: "submitted"}
	for _, tc := range []struct {
		name     string
		roles    []string
		wantFlag bool
	}{
		{"freelancer", []string{"FREELANCER"}, false},
		{"owner client", []string{"CLIENT"}, false},
		{"both", []string{"BOTH"}, false},
		{"moderator", []string{"MODERATOR"}, true},
		{"admin", []string{"ADMIN"}, true},
	} {
		app := fiber.New()
		app.Get("/", func(c *fiber.Ctx) error {
			return OK(c, fiber.Map{"item": toProposal(usecase.Viewer{AccountID: uuid.New(), Roles: tc.roles}, p)})
		})
		_, raw := doRaw(t, app, "GET", "/", "", nil)
		var out struct {
			Data struct {
				Item map[string]any `json:"item"`
			} `json:"data"`
		}
		_ = json.Unmarshal(raw, &out)
		_, hasFlags := out.Data.Item["flags"]
		if hasFlags != tc.wantFlag {
			t.Errorf("%s: flags present = %v, want %v: %s", tc.name, hasFlags, tc.wantFlag, raw)
		}
		if out.Data.Item["cover_letter"] != "call 0912345678" || out.Data.Item["price_vnd"] != float64(3_000_000) ||
			out.Data.Item["status"] != "submitted" || out.Data.Item["freelancer_id"] != p.FreelancerID.String() {
			t.Errorf("%s: proposal fields lost: %s", tc.name, raw)
		}
		if len(p.Flags) != 1 {
			t.Errorf("%s: the shared entity was mutated: %+v", tc.name, p)
		}
	}
}

func TestProposalRequest_KeysMatchProposalEntity(t *testing.T) {
	raw, _ := json.Marshal(entity.Proposal{PriceVND: 1, Days: 2, CoverLetter: "c"})
	var prop, req map[string]any
	_ = json.Unmarshal(raw, &prop)
	reqRaw, _ := json.Marshal(proposalRequest{})
	_ = json.Unmarshal(reqRaw, &req)
	if len(req) != 3 {
		t.Fatalf("proposalRequest has %d keys, want 3", len(req))
	}
	for k := range req {
		if _, ok := prop[k]; !ok {
			t.Errorf("request key %q is not a proposal key", k)
		}
	}
}

// client_id tells a stranger who is hiring; only the owner and moderators may see it. The
// second half runs through the envelope, where fiber's JSON encoder does the encoding.
func TestJobView_ClientIDOnlyForOwnerAndModerator(t *testing.T) {
	owner := uuid.New()
	for _, tc := range []struct {
		name   string
		viewer *usecase.Viewer
		want   bool
	}{
		{"guest", nil, false},
		{"freelancer", &usecase.Viewer{AccountID: uuid.New(), Roles: []string{"FREELANCER"}}, false},
		{"other client", &usecase.Viewer{AccountID: uuid.New(), Roles: []string{"CLIENT"}}, false},
		{"owner", &usecase.Viewer{AccountID: owner, Roles: []string{"CLIENT"}}, true},
		{"moderator", &usecase.Viewer{AccountID: uuid.New(), Roles: []string{"MODERATOR"}}, true},
		{"admin", &usecase.Viewer{AccountID: uuid.New(), Roles: []string{"ADMIN"}}, true},
	} {
		j := &entity.Job{ID: uuid.New(), ClientID: owner, Title: "Landing page"}
		view := toView(tc.viewer, usecase.JobView{Job: j, Attachments: []entity.Attachment{}, Access: "summary"})
		app := fiber.New()
		app.Get("/", func(c *fiber.Ctx) error { return OK(c, view) })
		_, raw := doRaw(t, app, "GET", "/", "", nil)
		var out struct {
			Data struct {
				Job    map[string]any `json:"job"`
				Access string         `json:"access"`
			} `json:"data"`
		}
		_ = json.Unmarshal(raw, &out)
		got, has := out.Data.Job["client_id"]
		if has != tc.want || (tc.want && got != owner.String()) {
			t.Errorf("%s: client_id = %v (present %v), want present %v as %s: %s", tc.name, got, has, tc.want, owner, raw)
		}
		if out.Data.Job["title"] != "Landing page" || out.Data.Access != "summary" {
			t.Errorf("%s: title or access lost: %s", tc.name, raw)
		}
		if j.ClientID != owner {
			t.Errorf("%s: the shared entity was mutated: %+v", tc.name, j)
		}
	}
}

func TestRoutes_NDAAndAccessLog_RequireIdentity(t *testing.T) {
	app, id := newApp(New(nil, nil, nil, nil, nil)), uuid.NewString()
	for _, r := range []struct{ method, path string }{
		{"GET", "/api/v1/jobs/" + id + "/nda"},
		{"POST", "/api/v1/jobs/" + id + "/nda/accept"},
		{"GET", "/api/v1/jobs/" + id + "/access-log"},
	} {
		if code, env := do(t, app, r.method, r.path, `{}`, nil); code != 401 || env["success"] != false {
			t.Errorf("%s %s without identity: %d %v, want 401", r.method, r.path, code, env)
		}
	}
}

func TestFail_NDAErrors_Mapped(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{usecase.ErrNDARequired, 403, "NDA_REQUIRED"},
		{usecase.ErrNDAChanged, 409, "NDA_CHANGED"},
		{usecase.ErrNDAFileScanning, 409, "NDA_FILE_SCANNING"},
		{&usecase.NDAFileRejectedError{Reason: "active_content"}, 422, "NDA_FILE_REJECTED"},
		{usecase.ErrNDAUnchanged, 409, "NDA_UNCHANGED"},
		{&usecase.NDAVersionExistsError{Version: 2}, 409, "NDA_VERSION_EXISTS"},
	} {
		status, env := do(t, failApp(fmt.Errorf("JobUsecase.AcceptNDA: %w", tc.err)), "GET", "/", "", nil)
		if status != tc.status || errCode(env) != tc.code || env["success"] != false {
			t.Errorf("%v: got %d %v, want %d %s", tc.err, status, env, tc.status, tc.code)
		}
	}
}

// The usecase stores the IP of the first X-Forwarded-For hop (the gateway overwrites the
// header); a value that is not an address becomes "" instead of reaching an inet column.
func TestViewerOf_ForwardedFor_IPSet(t *testing.T) {
	app := fiber.New()
	app.Get("/", goauth.InternalAuth("hmac"), func(c *fiber.Ctx) error {
		return c.SendString(viewerOf(c).IP)
	})
	for xff, want := range map[string]string{
		"203.0.113.7, 10.0.0.1": "203.0.113.7",
		"2001:db8::1":           "2001:db8::1",
		"not-an-ip":             "",
	} {
		hdr := signed(uuid.NewString(), "FREELANCER")
		hdr["X-Forwarded-For"] = xff
		_, raw := doRaw(t, app, "GET", "/", "", hdr)
		if string(raw) != want {
			t.Errorf("X-Forwarded-For %q: IP %q, want %q", xff, raw, want)
		}
	}
}

func TestFail_NDAFileAndVersionErrors_DetailsCarryReasonAndVersion(t *testing.T) {
	_, env := do(t, failApp(fmt.Errorf("x: %w", &usecase.NDAFileRejectedError{Reason: "active_content"})), "GET", "/", "", nil)
	if d, _ := errBlock(env)["details"].(map[string]any); d["reject_reason"] != "active_content" {
		t.Errorf("rejected details = %v", errBlock(env))
	}
	_, env = do(t, failApp(fmt.Errorf("x: %w", &usecase.NDAVersionExistsError{Version: 2})), "GET", "/", "", nil)
	if d, _ := errBlock(env)["details"].(map[string]any); d["version"] != float64(2) {
		t.Errorf("version exists details = %v", errBlock(env))
	}
}

// /jobs/nda-templates is registered before /jobs/:id, which would take it for a job id.
func TestHandler_NDATemplates_RouteNotShadowedByID(t *testing.T) {
	status, env := do(t, newApp(New(nil, nil, nil, nil, nil)), "GET", "/api/v1/jobs/nda-templates", "", signed(uuid.NewString(), "CLIENT"))
	data, _ := env["data"].([]any)
	if status != 200 || len(data) != 4 {
		t.Fatalf("got %d with %d templates (%v), want 200 and 4", status, len(data), env)
	}
	first, _ := data[0].(map[string]any)
	if first["code"] != "general-v2" || first["articles"] == nil {
		t.Fatalf("first template = %v", first)
	}
}

func TestHandler_Version_QueryParamValidation(t *testing.T) {
	app, id, hdr := newApp(New(nil, nil, nil, nil, nil)), uuid.NewString(), signed(uuid.NewString(), "FREELANCER")
	for _, route := range []string{"/nda", "/nda/file"} {
		for _, v := range []string{"abc", "0", "-1", "1000001", "1.5"} {
			status, env := do(t, app, "GET", "/api/v1/jobs/"+id+route+"?version="+v, "", hdr)
			fields, _ := errBlock(env)["details"].(map[string]any)["fields"].(map[string]any)
			if status != 400 || errCode(env) != "VALIDATION_ERROR" || fields["version"] == nil {
				t.Errorf("%s?version=%s: %d %v, want 400 on version", route, v, status, env)
			}
		}
	}
}
