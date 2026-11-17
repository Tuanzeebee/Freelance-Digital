package handler

import (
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

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/usecase"
)

// These paths are decided before any usecase runs, so no DB is needed.
func newApp() *fiber.App {
	app := fiber.New()
	(&Handler{}).Register(app, goauth.InternalAuth("hmac"), goauth.InternalAuth("hmac", goauth.InternalAuthOptions{Optional: true}))
	return app
}

func do(t *testing.T, app *fiber.App, method, path, body string, hdr map[string]string) (int, map[string]any) {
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
	var env map[string]any
	_ = json.Unmarshal(raw, &env)
	return resp.StatusCode, env
}

func errCode(env map[string]any) string {
	if e, ok := env["error"].(map[string]any); ok {
		return e["code"].(string)
	}
	return ""
}

// signed returns gateway-signed identity headers.
func signed(account, roles string) map[string]string {
	s, ts := goauth.NewHeaderSigner("hmac"), time.Now()
	return map[string]string{goauth.HeaderUserID: account, goauth.HeaderUserRoles: roles,
		goauth.HeaderInternalTimestamp: strconv.FormatInt(ts.Unix(), 10),
		goauth.HeaderInternalSignature: s.Sign(account, "", roles, "", ts)}
}

func TestRoutes_RequireSignedIdentity(t *testing.T) {
	app := newApp()
	forged := map[string]string{goauth.HeaderUserID: uuid.NewString(), goauth.HeaderUserRoles: "ADMIN"}
	for _, p := range []struct{ method, path string }{
		{"GET", "/api/v1/me/cases"}, {"GET", "/api/v1/cases/DSP-2026-000001"},
		{"POST", "/api/v1/cases/DSP-2026-000001/withdraw"}, {"POST", "/api/v1/cases/DSP-2026-000001/evidence"},
		{"GET", "/api/v1/cases/DSP-2026-000001/evidence/" + uuid.NewString() + "/content"},
		{"GET", "/api/v1/staff/queue"}, {"POST", "/api/v1/staff/cases/DSP-2026-000001/decide"},
		{"POST", "/api/v1/cases/DSP-2026-000001/accept-decision"},
		{"POST", "/api/v1/staff/cases/VIO-2026-000001/request-info"},
		{"POST", "/api/v1/staff/cases/VIO-2026-000001/enforce"},
		{"GET", "/api/v1/cases/DSP-2026-000001/timeline"},
		{"GET", "/api/v1/staff/arbiter-wallets"}, {"POST", "/api/v1/staff/arbiter-wallets"},
		{"POST", "/api/v1/staff/arbiter-wallets/" + uuid.NewString() + "/approve"},
		{"GET", "/api/v1/staff/cases/DSP-2026-000001/typed-data"}, {"GET", "/api/v1/staff/cases/DSP-2026-000001/signatures"},
	} {
		if code, _ := do(t, app, p.method, p.path, `{}`, forged); code != 401 {
			t.Errorf("%s %s with forged identity: %d", p.method, p.path, code)
		}
	}
}

func TestRoutes_BadInputRejectedBeforeUsecase(t *testing.T) {
	app := newApp()
	h := signed(uuid.NewString(), "CLIENT")
	for _, tc := range []struct {
		method, path, body string
		code               int
		errCode            string
	}{
		{"GET", "/api/v1/cases/not-a-case", "", 404, "NOT_FOUND"},
		{"GET", "/api/v1/cases/DSP-2026-1", "", 404, "NOT_FOUND"},
		{"GET", "/api/v1/me/cases?order_id=nope", "", 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/cases/DSP-2026-000001/offer-response", `{"decision":"maybe"}`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/cases/DSP-2026-000001/messages", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/cases/DSP-2026-000001/evidence/not-a-uuid/complete", "", 404, "NOT_FOUND"},
		{"GET", "/api/v1/cases/DSP-2026-000001/evidence/not-a-uuid/content", "", 404, "NOT_FOUND"},
		{"POST", "/api/v1/staff/cases/DSP-2026-000001/approve", `{"decision":"maybe"}`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/staff/cases/DSP-2026-000001/decide", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/staff/cases/nope/claim", "", 404, "NOT_FOUND"},
		{"GET", "/api/v1/staff/cases/DSP-2026-000001/evidence/not-a-uuid/url", "", 404, "NOT_FOUND"},
		{"POST", "/api/v1/staff/cases/VIO-2026-000001/request-info", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/staff/cases/VIO-2026-000001/enforce", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/staff/cases/nope/enforce", `{}`, 404, "NOT_FOUND"},
		{"GET", "/api/v1/cases/nope/timeline", "", 404, "NOT_FOUND"},
		{"POST", "/api/v1/staff/arbiter-wallets", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/staff/arbiter-wallets/not-a-uuid/approve", "", 404, "NOT_FOUND"},
		{"POST", "/api/v1/staff/arbiter-wallets/not-a-uuid/revoke", "", 404, "NOT_FOUND"},
		{"GET", "/api/v1/staff/cases/nope/typed-data", "", 404, "NOT_FOUND"},
		{"GET", "/api/v1/staff/cases/nope/signatures", "", 404, "NOT_FOUND"},
		{"GET", "/api/v1/cases/nope/proof", "", 404, "NOT_FOUND"},
		{"POST", "/api/v1/assets/not-a-uuid/reports", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/assets/" + uuid.NewString() + "/reports", `{`, 400, "VALIDATION_ERROR"},
	} {
		if code, env := do(t, app, tc.method, tc.path, tc.body, h); code != tc.code || errCode(env) != tc.errCode {
			t.Errorf("%s %s: %d %v", tc.method, tc.path, code, env)
		}
	}
}

func TestFail_MapsUsecaseErrors(t *testing.T) {
	for err, want := range map[error]int{
		usecase.ErrValidation:        400,
		usecase.ErrUploadMismatch:    400,
		usecase.ErrNotFound:          404,
		usecase.ErrForbidden:         403,
		usecase.ErrInvalidState:      409,
		usecase.ErrInvalidTransition: 409,
		usecase.ErrEvidenceLimit:     409,
		usecase.ErrScanUnavailable:   503,
		usecase.ErrClaimed:           409,
		usecase.ErrNotClaimed:        409,
		usecase.ErrUseDispute:        409,
		usecase.ErrAlreadyRecorded:   409,
		usecase.ErrRateLimited:       429,
		usecase.ErrMailUnavailable:   503,
		errors.New("db down"):        500,
	} {
		app := fiber.New()
		app.Get("/", func(c *fiber.Ctx) error { return fail(c, "t", fmt.Errorf("wrapped: %w", err)) })
		if code, env := do(t, app, "GET", "/", "", nil); code != want || env["success"] != false {
			t.Errorf("%v: %d %v", err, code, env)
		}
	}
	// signed decisions (01_DESIGN §6.2): status and the code clients branch on
	for err, want := range map[error]struct {
		code int
		name string
	}{
		usecase.ErrSignatureRequired: {400, "SIGNATURE_REQUIRED"}, usecase.ErrBadSignature: {400, "BAD_SIGNATURE"},
		usecase.ErrSignatureExpired: {400, "SIGNATURE_EXPIRED"}, usecase.ErrSignerNotAllowed: {403, "SIGNER_NOT_ALLOWED"},
		usecase.ErrNonceReused: {409, "NONCE_REUSED"}, usecase.ErrStaleCase: {409, "STALE_CASE"},
		usecase.ErrWalletExists: {409, "WALLET_EXISTS"}, usecase.ErrWalletNotFound: {404, "NOT_FOUND"},
	} {
		app := fiber.New()
		app.Get("/", func(c *fiber.Ctx) error { return fail(c, "t", fmt.Errorf("wrapped: %w", err)) })
		if code, env := do(t, app, "GET", "/", "", nil); code != want.code || errCode(env) != want.name {
			t.Errorf("%v: %d %v", err, code, env)
		}
	}
}

func TestViewer_StaffRolesFromSignedHeaders(t *testing.T) {
	app := fiber.New()
	app.Get("/", goauth.InternalAuth("hmac"), func(c *fiber.Ctx) error {
		v, _ := viewer(c)
		return c.JSON(fiber.Map{"mod": v.Moderator, "admin": v.Admin, "super": v.SuperAdmin})
	})
	for roles, want := range map[string][3]bool{
		"CLIENT": {false, false, false}, "MODERATOR": {true, false, false}, "ADMIN": {false, true, false},
		"SUPER_ADMIN,MODERATOR": {true, true, true},
	} {
		_, got := do(t, app, "GET", "/", "", signed(uuid.NewString(), roles))
		if got["mod"] != want[0] || got["admin"] != want[1] || got["super"] != want[2] {
			t.Errorf("%s: %v", roles, got)
		}
	}
}

func TestReportRoutes_GuestsAllowed(t *testing.T) {
	app := newApp()
	// A guest (no identity headers) reaches the handler: bad input, not 401.
	if code, env := do(t, app, "POST", "/api/v1/assets/not-a-uuid/reports", `{}`, nil); code != 404 || errCode(env) != "NOT_FOUND" {
		t.Fatalf("guest report: %d %v", code, env)
	}
	if code, env := do(t, app, "POST", "/api/v1/reports/verify-email", `{`, nil); code != 400 || errCode(env) != "VALIDATION_ERROR" {
		t.Fatalf("verify: %d %v", code, env)
	}
	// Unsigned X-User-* headers are ignored (the request is a guest's); a
	// present but wrong signature is refused, never downgraded to a guest.
	forged := map[string]string{goauth.HeaderUserID: uuid.NewString(), goauth.HeaderUserRoles: "ADMIN",
		goauth.HeaderInternalTimestamp: strconv.FormatInt(time.Now().Unix(), 10), goauth.HeaderInternalSignature: "Zm9yZ2Vk"}
	if code, _ := do(t, app, "POST", "/api/v1/assets/"+uuid.NewString()+"/reports", `{}`, forged); code != 401 {
		t.Fatalf("forged signature on the report route: %d", code)
	}
}

// The gateway stamps the client IP in X-Forwarded-For; without it the
// service would rate-limit and count "independent" reporters by the
// gateway's own address.
func TestClientIP_FromGatewayHeader(t *testing.T) {
	app := fiber.New()
	app.Get("/", func(c *fiber.Ctx) error { return c.SendString(clientIP(c)) })
	for xff, want := range map[string]string{"203.0.113.9": "203.0.113.9", " 198.51.100.4 , 10.0.0.1": "198.51.100.4", "": "0.0.0.0"} {
		req := httptest.NewRequest("GET", "/", nil)
		if xff != "" {
			req.Header.Set("X-Forwarded-For", xff)
		}
		resp, _ := app.Test(req)
		body, _ := io.ReadAll(resp.Body)
		if string(body) != want {
			t.Errorf("xff %q: %q", xff, body)
		}
	}
}

// The parties read an appeal's argument; who filed it and who reviews it is staff only.
func TestAppealViews_Parties_HideWhoFiledAndReviews(t *testing.T) {
	rev := uuid.New()
	as := []*entity.Appeal{{AppellantID: uuid.New(), Party: "seller", Reason: "why", NewEvidenceIDs: []uuid.UUID{uuid.New()}, ReviewerID: &rev}}
	party, _ := json.Marshal(appealViews(as, false))
	if strings.Contains(string(party), "appellant_id") || strings.Contains(string(party), "reviewer_id") ||
		!strings.Contains(string(party), `"reason":"why"`) || !strings.Contains(string(party), "new_evidence_ids") {
		t.Fatalf("party view: %s", party)
	}
	staff := appealViews(as, true)
	if staff[0].AppellantID == nil || *staff[0].AppellantID != as[0].AppellantID || staff[0].ReviewerID != &rev {
		t.Fatalf("staff view: %+v", staff[0])
	}
}

// ADR-053: a ruling amount and a typed-data amount are integer strings, checked before any usecase runs.
func TestDecideAmount_NotAnInteger_Returns400(t *testing.T) {
	app := newApp()
	hdr := signed(uuid.NewString(), "ADMIN")
	for _, amount := range []string{`"12.5"`, `"-1"`, `"x"`, `5`} {
		body := `{"outcome":"favor_buyer","rationale":"r","amount":` + amount + `}`
		if code, env := do(t, app, "POST", "/api/v1/staff/cases/DSP-2026-000001/decide", body, hdr); code != 400 || errCode(env) != "VALIDATION_ERROR" {
			t.Fatalf("amount %s: %d %v", amount, code, env)
		}
	}
	if code, env := do(t, app, "GET", "/api/v1/staff/cases/DSP-2026-000001/typed-data?action=decide&outcome=favor_buyer&amount=1.5", "", hdr); code != 400 || errCode(env) != "VALIDATION_ERROR" {
		t.Fatalf("typed-data amount: %d %v", code, env)
	}
}
