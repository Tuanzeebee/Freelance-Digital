package handler

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
)

const testSecret = "test-secret"

// fakeRepo implements only what these tests reach; other methods panic via
// the nil embedded interface.
type fakeRepo struct {
	repository.AssetRepository
	assets map[uuid.UUID]*entity.Asset
}

func (f *fakeRepo) HasEntitlement(context.Context, uuid.UUID, uuid.UUID) (bool, error) {
	return false, nil
}

func (f *fakeRepo) GetByID(_ context.Context, id uuid.UUID) (*entity.Asset, error) {
	if a, ok := f.assets[id]; ok {
		return a, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeRepo) LastTransitionAt(context.Context, uuid.UUID, string, string) (*time.Time, error) {
	return nil, nil
}

func usecases(repo repository.AssetRepository) Usecases {
	return Usecases{
		Uploads:      usecase.NewUploadUsecase(repo, nil, usecase.Buckets{}, 500<<20),
		Registration: usecase.NewRegistrationUsecase(repo, "https://testnet.snowtrace.io"),
		Market:       usecase.NewMarketUsecase(repo, nil, nil),
		Commerce:     usecase.NewCommerceUsecase(repo, nil, usecase.Buckets{}, nil, nil, nil, ""),
		Moderation:   usecase.NewModerationUsecase(repo),
		Images:       usecase.NewImageUsecase(repo, nil, usecase.ImageBuckets{}, nil, time.Minute),
	}
}

func newApp(repo repository.AssetRepository) *fiber.App {
	app := fiber.New()
	h := NewAssetHandler(usecases(repo), nil)
	h.Register(app,
		goauth.InternalAuth(testSecret),
		goauth.InternalAuth(testSecret, goauth.InternalAuthOptions{Optional: true}))
	return app
}

// sign sets gateway-style identity headers signed with secret.
func sign(req *http.Request, secret string, account uuid.UUID, roles string) {
	signWallet(req, secret, account, roles, "")
}

func signWallet(req *http.Request, secret string, account uuid.UUID, roles, wallet string) {
	ts := time.Now()
	req.Header.Set(goauth.HeaderUserID, account.String())
	req.Header.Set(goauth.HeaderUserRoles, roles)
	req.Header.Set(goauth.HeaderUserWallet, wallet)
	req.Header.Set(goauth.HeaderInternalTimestamp, strconv.FormatInt(ts.Unix(), 10))
	req.Header.Set(goauth.HeaderInternalSignature,
		goauth.NewHeaderSigner(secret).Sign(account.String(), "", roles, wallet, ts))
}

func status(t *testing.T, app *fiber.App, req *http.Request) int {
	t.Helper()
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test: %v", err)
	}
	return resp.StatusCode
}

func TestCreate_UnsignedOrForgedIdentity_Unauthorized(t *testing.T) {
	app := newApp(&fakeRepo{})

	raw := httptest.NewRequest(http.MethodPost, "/api/v1/assets", nil)
	raw.Header.Set(goauth.HeaderUserID, uuid.NewString()) // header alone, no signature
	if got := status(t, app, raw); got != fiber.StatusUnauthorized {
		t.Fatalf("raw X-User-ID: got %d, want 401", got)
	}

	forged := httptest.NewRequest(http.MethodPost, "/api/v1/assets", nil)
	sign(forged, "attacker-secret", uuid.New(), "FREELANCER")
	if got := status(t, app, forged); got != fiber.StatusUnauthorized {
		t.Fatalf("wrong secret: got %d, want 401", got)
	}
}

func TestCreate_ClientRole_Forbidden(t *testing.T) {
	app := newApp(&fakeRepo{})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/assets", nil)
	sign(req, testSecret, uuid.New(), "CLIENT")
	if got := status(t, app, req); got != fiber.StatusForbidden {
		t.Fatalf("got %d, want 403", got)
	}
}

func TestCreate_FreelancerWithoutWallet_WalletRequired(t *testing.T) {
	app := newApp(&fakeRepo{})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/assets", strings.NewReader(`{"title":"hello world"}`))
	req.Header.Set("Content-Type", "application/json")
	sign(req, testSecret, uuid.New(), "CLIENT,FREELANCER")
	resp, err := app.Test(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != fiber.StatusBadRequest || !strings.Contains(string(body), "WALLET_REQUIRED") {
		t.Fatalf("got %d %s, want 400 WALLET_REQUIRED", resp.StatusCode, body)
	}
}

func TestDelete_OtherOwner_NotFound(t *testing.T) {
	id := uuid.New()
	app := newApp(&fakeRepo{assets: map[uuid.UUID]*entity.Asset{id: {ID: id, OwnerID: uuid.New(), Status: entity.StatusDraft}}})
	req := httptest.NewRequest(http.MethodDelete, "/api/v1/assets/"+id.String(), nil)
	sign(req, testSecret, uuid.New(), "FREELANCER")
	if got := status(t, app, req); got != fiber.StatusNotFound {
		t.Fatalf("got %d, want 404", got)
	}
}

func TestGet_OnlyOwnerSeesUnlistedAsset(t *testing.T) {
	owner := uuid.New()
	id := uuid.New()
	app := newApp(&fakeRepo{assets: map[uuid.UUID]*entity.Asset{id: {ID: id, OwnerID: owner, Status: entity.StatusPending}}})
	path := "/api/v1/assets/" + id.String()

	if got := status(t, app, httptest.NewRequest(http.MethodGet, path, nil)); got != fiber.StatusNotFound {
		t.Fatalf("guest: got %d, want 404", got)
	}
	other := httptest.NewRequest(http.MethodGet, path, nil)
	sign(other, testSecret, uuid.New(), "CLIENT")
	if got := status(t, app, other); got != fiber.StatusNotFound {
		t.Fatalf("other user: got %d, want 404", got)
	}
	mine := httptest.NewRequest(http.MethodGet, path, nil)
	sign(mine, testSecret, owner, "FREELANCER")
	if got := status(t, app, mine); got != fiber.StatusOK {
		t.Fatalf("owner: got %d, want 200", got)
	}
}

func TestPatch_UnknownFieldOrMissingIfMatch_Rejected(t *testing.T) {
	owner, id := uuid.New(), uuid.New()
	app := newApp(&fakeRepo{assets: map[uuid.UUID]*entity.Asset{id: {ID: id, OwnerID: owner, Status: entity.StatusRegistered}}})
	for body, want := range map[string]int{
		`{"content_hash":"abc"}`: fiber.StatusBadRequest,           // content is immutable
		`{"title":"New title"}`:  fiber.StatusPreconditionRequired, // no If-Match
	} {
		req := httptest.NewRequest(http.MethodPatch, "/api/v1/assets/"+id.String(), strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		sign(req, testSecret, owner, "FREELANCER")
		if got := status(t, app, req); got != want {
			t.Fatalf("%s: got %d, want %d", body, got, want)
		}
	}
}

type denyAll struct{}

func (denyAll) Allow(context.Context, string, int, time.Duration) (bool, time.Duration, error) {
	return false, 30 * time.Second, nil
}

func TestRateLimit_Exceeded_429WithRetryAfter(t *testing.T) {
	repo := &fakeRepo{}
	app := fiber.New()
	NewAssetHandler(usecases(repo), denyAll{}).
		Register(app, goauth.InternalAuth(testSecret), goauth.InternalAuth(testSecret, goauth.InternalAuthOptions{Optional: true}))
	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/assets", nil))
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != fiber.StatusTooManyRequests || resp.Header.Get("Retry-After") != "31" {
		t.Fatalf("got %d Retry-After=%q", resp.StatusCode, resp.Header.Get("Retry-After"))
	}
}
