package handler

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
)

// previewApp registers the routes with previews switched off (no repository needed).
func previewApp(t *testing.T) *fiber.App {
	t.Helper()
	repo, _ := verificationFixture()
	uc := usecases(repo)
	uc.Previews = usecase.NewPreviewUsecase(repo, nil, false)
	app := fiber.New()
	NewAssetHandler(uc, nil).Register(app, goauth.InternalAuth(testSecret),
		goauth.InternalAuth(testSecret, goauth.InternalAuthOptions{Optional: true}))
	return app
}

func TestPreviewRoutes_FlagOff_404(t *testing.T) {
	app := previewApp(t)
	id, pid := uuid.NewString(), uuid.NewString()
	owner := uuid.New()
	for _, r := range []struct{ method, path, body string }{
		{http.MethodGet, "/api/v1/assets/" + id + "/previews", ""},
		{http.MethodGet, "/api/v1/assets/" + id + "/preview-options", ""},
		{http.MethodPost, "/api/v1/assets/" + id + "/previews", `{"strategy":"images"}`},
		{http.MethodPost, "/api/v1/assets/" + id + "/previews/" + pid + "/selection", `{"source_paths":["a.png"]}`},
		{http.MethodPost, "/api/v1/assets/" + id + "/previews/" + pid + "/publish", `{"output_hash":"x"}`},
		{http.MethodPost, "/api/v1/assets/" + id + "/previews/" + pid + "/unpublish", ""},
		{http.MethodDelete, "/api/v1/assets/" + id + "/previews/" + pid, ""},
		{http.MethodPost, "/api/v1/assets/" + id + "/preview-sessions", `{"preview_id":"` + pid + `"}`},
		{http.MethodPost, "/api/v1/assets/" + id + "/previews/" + pid + "/site-session", ""},
		{http.MethodPost, "/api/v1/assets/" + id + "/previews", `{"strategy":"site","site_root":"dist/","consent_version":"site-v1"}`},
		{http.MethodGet, "/api/v1/assets/" + id + "/previews/" + pid + "/pages/1/lg?s=x", ""},
		{http.MethodGet, "/api/v1/assets/" + id + "/previews/" + pid + "/candidates/0?s=x", ""},
	} {
		req := httptest.NewRequest(r.method, r.path, strings.NewReader(r.body))
		req.Header.Set("Content-Type", "application/json")
		sign(req, testSecret, owner, "FREELANCER")
		if code := status(t, app, req); code != http.StatusNotFound {
			t.Errorf("%s %s = %d, want 404", r.method, r.path, code)
		}
	}
}

func TestRoute_PreviewOptions_NotShadowedByID(t *testing.T) {
	app := previewApp(t)
	id := uuid.NewString()
	// preview-options needs a sign-in (401) while GET /:id answers guests: the route is its own.
	if code := status(t, app, httptest.NewRequest(http.MethodGet, "/api/v1/assets/"+id+"/preview-options", nil)); code != http.StatusUnauthorized {
		t.Fatalf("preview-options as a guest = %d", code)
	}
	if code := status(t, app, httptest.NewRequest(http.MethodGet, "/api/v1/assets/"+id+"/previews", nil)); code != http.StatusNotFound {
		t.Fatalf("previews as a guest = %d", code)
	}
}

// PE-2 Part B (Q5): a site session needs a sign-in; guests get 401, never a label.
func TestSiteSession_GuestRefused(t *testing.T) {
	app := previewApp(t)
	path := "/api/v1/assets/" + uuid.NewString() + "/previews/" + uuid.NewString() + "/site-session"
	if code := status(t, app, httptest.NewRequest(http.MethodPost, path, nil)); code != http.StatusUnauthorized {
		t.Fatalf("guest site session = %d", code)
	}
}

func TestDisablePreview_ModeratorOnly(t *testing.T) {
	app := previewApp(t)
	path := "/api/v1/moderation/assets/" + uuid.NewString() + "/previews/" + uuid.NewString() + "/disable"
	req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{"reason":"copyright claim"}`))
	req.Header.Set("Content-Type", "application/json")
	sign(req, testSecret, uuid.New(), "FREELANCER")
	if code := status(t, app, req); code != http.StatusForbidden {
		t.Fatalf("seller disabling = %d", code)
	}
	req = httptest.NewRequest(http.MethodPost, path, strings.NewReader(`{"reason":"copyright claim"}`))
	req.Header.Set("Content-Type", "application/json")
	sign(req, testSecret, uuid.New(), "MODERATOR")
	if code := status(t, app, req); code != http.StatusNotFound { // flag off
		t.Fatalf("moderator with previews off = %d", code)
	}
}

func TestPreviewImage_Headers(t *testing.T) {
	app := fiber.New()
	app.Get("/img", func(c *fiber.Ctx) error { return sendPreviewJPEG(c, []byte{0xff, 0xd8, 0xff}) })
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/img", nil))
	if err != nil {
		t.Fatal(err)
	}
	for h, want := range map[string]string{
		fiber.HeaderContentType: "image/jpeg", fiber.HeaderCacheControl: "private, no-store",
		fiber.HeaderXContentTypeOptions: "nosniff", fiber.HeaderContentSecurityPolicy: "default-src 'none'",
	} {
		if got := resp.Header.Get(h); got != want {
			t.Errorf("%s = %q, want %q", h, got, want)
		}
	}
}

func TestPreviewErrors_Mapped(t *testing.T) {
	for err, want := range map[error][2]any{
		usecase.ErrNotPreviewable:   {http.StatusUnprocessableEntity, "NOT_PREVIEWABLE"},
		usecase.ErrSelectionInvalid: {http.StatusUnprocessableEntity, "SELECTION_INVALID"},
		usecase.ErrPreviewExists:    {http.StatusConflict, "PREVIEW_EXISTS"},
		usecase.ErrPreviewChanged:   {http.StatusConflict, "PREVIEW_CHANGED"},
		usecase.ErrPreviewQuota:     {http.StatusTooManyRequests, "PREVIEW_QUOTA"},
		usecase.ErrPreviewToken:     {http.StatusForbidden, "PREVIEW_TOKEN"},
		usecase.ErrSiteQuota:        {http.StatusTooManyRequests, "SITE_SESSION_QUOTA"},
		repository.ErrNotFound:      {http.StatusNotFound, "NOT_FOUND"},
	} {
		app := fiber.New()
		wrapped := errors.Join(errors.New("op"), err)
		app.Get("/x", func(c *fiber.Ctx) error { return fail(c, "preview", wrapped) })
		code, body := get(t, app, httptest.NewRequest(http.MethodGet, "/x", nil))
		if code != want[0].(int) || !strings.Contains(body, `"code":"`+want[1].(string)+`"`) {
			t.Errorf("%v: %d %s", err, code, body)
		}
	}
}
