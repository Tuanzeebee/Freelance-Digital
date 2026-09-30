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

	"github.com/Tuanzeebee/Freelance-Digital/services/dispute-service/internal/usecase"
)

// These paths are decided before any usecase runs, so no DB is needed.
func newApp() *fiber.App {
	app := fiber.New()
	(&Handler{}).Register(app, goauth.InternalAuth("hmac"))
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
		errors.New("db down"):        500,
	} {
		app := fiber.New()
		app.Get("/", func(c *fiber.Ctx) error { return fail(c, "t", fmt.Errorf("wrapped: %w", err)) })
		if code, env := do(t, app, "GET", "/", "", nil); code != want || env["success"] != false {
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
