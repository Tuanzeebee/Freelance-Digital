package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
)

// cartRepo backs both the asset lookups and the cart for these tests.
type cartRepo struct {
	fakeRepo
	in       map[uuid.UUID]bool
	entitled bool
	full     bool
}

func (f *cartRepo) HasEntitlement(context.Context, uuid.UUID, uuid.UUID) (bool, error) {
	return f.entitled, nil
}

func (f *cartRepo) OwnsLicense(context.Context, uuid.UUID, uuid.UUID, string) (bool, error) {
	return f.entitled, nil
}

func (f *cartRepo) ListCart(context.Context, uuid.UUID) ([]repository.CartRow, error) {
	var rows []repository.CartRow
	for id := range f.in {
		rows = append(rows, repository.CartRow{Asset: f.assets[id], License: entity.LicensePersonal})
	}
	return rows, nil
}

func (f *cartRepo) AddToCart(_ context.Context, _, asset uuid.UUID, _ string, _ int) (bool, error) {
	if f.in[asset] {
		return false, nil
	}
	if f.full {
		return false, repository.ErrCartFull
	}
	f.in[asset] = true
	return true, nil
}

func (f *cartRepo) RemoveFromCart(_ context.Context, _, asset uuid.UUID) error {
	delete(f.in, asset)
	return nil
}

func (f *cartRepo) ClearCart(context.Context, uuid.UUID) error {
	f.in = map[uuid.UUID]bool{}
	return nil
}

func newCartApp(t *testing.T, sale string) (*fiber.App, *cartRepo, *entity.Asset) {
	t.Helper()
	vnd, wei := int64(250_000), "1"
	a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), Title: "Kit", SaleStatus: sale,
		License: entity.LicensePersonal, PriceVND: &vnd, PriceAVAXWei: &wei}
	repo := &cartRepo{fakeRepo: fakeRepo{assets: map[uuid.UUID]*entity.Asset{a.ID: a}}, in: map[uuid.UUID]bool{}}
	app := fiber.New()
	u := usecases(repo)
	u.Cart = usecase.NewCartUsecase(repo, repo)
	NewAssetHandler(u, nil).Register(app, goauth.InternalAuth(testSecret),
		goauth.InternalAuth(testSecret, goauth.InternalAuthOptions{Optional: true}))
	return app, repo, a
}

type envelope struct {
	Data  json.RawMessage `json:"data"`
	Error *struct {
		Code string `json:"code"`
	} `json:"error"`
}

func call(t *testing.T, app *fiber.App, method, path, body string, account uuid.UUID) (int, envelope) {
	t.Helper()
	var req *http.Request
	if body != "" {
		req = httptest.NewRequest(method, path, strings.NewReader(body))
		req.Header.Set(fiber.HeaderContentType, fiber.MIMEApplicationJSON)
	} else {
		req = httptest.NewRequest(method, path, nil)
	}
	if account != uuid.Nil {
		sign(req, testSecret, account, "CLIENT")
	}
	resp, err := app.Test(req)
	if err != nil {
		t.Fatalf("app.Test: %v", err)
	}
	var env envelope
	_ = json.NewDecoder(resp.Body).Decode(&env)
	return resp.StatusCode, env
}

func TestCart_Unsigned_Unauthorized(t *testing.T) {
	app, _, a := newCartApp(t, entity.SaleListed)
	for _, r := range [][2]string{
		{http.MethodGet, "/api/v1/me/cart"},
		{http.MethodPost, "/api/v1/me/cart"},
		{http.MethodDelete, "/api/v1/me/cart/" + a.ID.String()},
		{http.MethodDelete, "/api/v1/me/cart"},
	} {
		if got, _ := call(t, app, r[0], r[1], "", uuid.Nil); got != fiber.StatusUnauthorized {
			t.Fatalf("%s %s: want 401, got %d", r[0], r[1], got)
		}
	}
}

func TestCart_Add_BadID_ValidationError(t *testing.T) {
	app, _, _ := newCartApp(t, entity.SaleListed)
	got, env := call(t, app, http.MethodPost, "/api/v1/me/cart", `{"asset_id":"nope"}`, uuid.New())
	if got != fiber.StatusBadRequest || env.Error == nil || env.Error.Code != "VALIDATION_ERROR" {
		t.Fatalf("want 400 VALIDATION_ERROR, got %d %+v", got, env.Error)
	}
}

func TestCart_Add_New_201_Then_Again_200(t *testing.T) {
	app, _, a := newCartApp(t, entity.SaleListed)
	buyer, body := uuid.New(), `{"asset_id":"`+a.ID.String()+`"}`
	got, env := call(t, app, http.MethodPost, "/api/v1/me/cart", body, buyer)
	if got != fiber.StatusCreated || !strings.Contains(string(env.Data), `"item_count":1`) {
		t.Fatalf("first add: %d %s", got, env.Data)
	}
	if got, env = call(t, app, http.MethodPost, "/api/v1/me/cart", body, buyer); got != fiber.StatusOK ||
		!strings.Contains(string(env.Data), `"item_count":1`) {
		t.Fatalf("second add: %d %s", got, env.Data)
	}
}

func TestCart_Add_Errors_MapToCodes(t *testing.T) {
	cases := []struct {
		name   string
		setup  func(*cartRepo, *entity.Asset) (assetID, buyer uuid.UUID)
		status int
		code   string
	}{
		{"not for sale", func(r *cartRepo, a *entity.Asset) (uuid.UUID, uuid.UUID) {
			a.SaleStatus = entity.SalePaused
			return a.ID, uuid.New()
		}, 400, "ASSET_NOT_FOR_SALE"},
		{"own asset", func(r *cartRepo, a *entity.Asset) (uuid.UUID, uuid.UUID) { return a.ID, a.OwnerID }, 400, "OWN_ASSET"},
		{"already owned", func(r *cartRepo, a *entity.Asset) (uuid.UUID, uuid.UUID) {
			r.entitled = true
			return a.ID, uuid.New()
		}, 400, "ALREADY_OWNED"},
		{"full", func(r *cartRepo, a *entity.Asset) (uuid.UUID, uuid.UUID) {
			r.full = true
			return a.ID, uuid.New()
		}, 400, "CART_FULL"},
		{"unknown", func(*cartRepo, *entity.Asset) (uuid.UUID, uuid.UUID) { return uuid.New(), uuid.New() }, 404, "NOT_FOUND"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			app, repo, a := newCartApp(t, entity.SaleListed)
			id, buyer := tc.setup(repo, a)
			got, env := call(t, app, http.MethodPost, "/api/v1/me/cart", `{"asset_id":"`+id.String()+`"}`, buyer)
			if got != tc.status || env.Error == nil || env.Error.Code != tc.code {
				t.Fatalf("want %d %s, got %d %+v", tc.status, tc.code, got, env.Error)
			}
		})
	}
}

func TestCart_List_ReturnsItemsArray(t *testing.T) {
	app, repo, a := newCartApp(t, entity.SaleListed)
	buyer := uuid.New()
	if got, env := call(t, app, http.MethodGet, "/api/v1/me/cart", "", buyer); got != 200 || string(env.Data) != `{"items":[]}` {
		t.Fatalf("empty cart: %d %s", got, env.Data)
	}
	repo.in[a.ID] = true
	got, env := call(t, app, http.MethodGet, "/api/v1/me/cart", "", buyer)
	if got != 200 || !strings.Contains(string(env.Data), `"asset_id":"`+a.ID.String()+`"`) ||
		!strings.Contains(string(env.Data), `"available":true`) {
		t.Fatalf("list: %d %s", got, env.Data)
	}
}

func TestCart_RemoveAndClear(t *testing.T) {
	app, repo, a := newCartApp(t, entity.SaleListed)
	buyer := uuid.New()
	repo.in[a.ID] = true
	if got, _ := call(t, app, http.MethodDelete, "/api/v1/me/cart/"+a.ID.String(), "", buyer); got != 200 || repo.in[a.ID] {
		t.Fatalf("remove: %d %v", got, repo.in)
	}
	if got, _ := call(t, app, http.MethodDelete, "/api/v1/me/cart/not-a-uuid", "", buyer); got != 400 {
		t.Fatalf("bad id: %d", got)
	}
	repo.in[a.ID] = true
	if got, _ := call(t, app, http.MethodDelete, "/api/v1/me/cart", "", buyer); got != 200 || len(repo.in) != 0 {
		t.Fatalf("clear: %d %v", got, repo.in)
	}
}

func TestCart_Add_LicenseNotOffered_400Validation(t *testing.T) {
	app, _, a := newCartApp(t, entity.SaleListed)
	got, env := call(t, app, http.MethodPost, "/api/v1/me/cart", `{"asset_id":"`+a.ID.String()+`","license":"extended"}`, uuid.New())
	if got != fiber.StatusBadRequest || env.Error == nil || env.Error.Code != "VALIDATION_ERROR" {
		t.Fatalf("want 400 VALIDATION_ERROR, got %d %+v", got, env.Error)
	}
}
