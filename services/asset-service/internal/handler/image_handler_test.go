package handler

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/storage"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/usecase"
)

// mediaStore serves fixed bytes for every key; only Open is reached here.
type mediaStore struct{ usecase.ImageStore }

type readerObject struct{ *bytes.Reader }

func (readerObject) Close() error { return nil }

func (mediaStore) Open(context.Context, string, string) (storage.Object, error) {
	return readerObject{bytes.NewReader([]byte("\xff\xd8\xff jpeg"))}, nil
}

func imageApp(a *entity.Asset) *fiber.App {
	repo := &fakeRepo{assets: map[uuid.UUID]*entity.Asset{a.ID: a}}
	u := usecases(repo)
	u.Images = usecase.NewImageUsecase(repo, mediaStore{}, usecase.ImageBuckets{Media: "asset-media"}, nil, time.Minute)
	app := fiber.New()
	NewAssetHandler(u, nil).Register(app, goauth.InternalAuth(testSecret),
		goauth.InternalAuth(testSecret, goauth.InternalAuthOptions{Optional: true}))
	return app
}

func TestImageContent_Headers_NosniffAndPublicCache(t *testing.T) {
	approved, pending := uuid.New(), uuid.New()
	a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), SaleStatus: entity.SaleListed, Images: []entity.AssetImage{
		{ID: approved, Status: entity.ImageApproved}, {ID: pending, Status: entity.ImagePending},
	}}
	app := imageApp(a)

	resp, err := app.Test(httptest.NewRequest(http.MethodGet, "/api/v1/assets/"+a.ID.String()+"/images/"+approved.String()+"/thumb", nil))
	if err != nil {
		t.Fatal(err)
	}
	if resp.StatusCode != fiber.StatusOK {
		t.Fatalf("guest GET approved: %d", resp.StatusCode)
	}
	for h, want := range map[string]string{
		"Content-Type": "image/jpeg", "Cache-Control": "public, max-age=3600",
		"X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'",
	} {
		if got := resp.Header.Get(h); got != want {
			t.Errorf("%s = %q, want %q", h, got, want)
		}
	}
	if b, _ := io.ReadAll(resp.Body); !bytes.HasPrefix(b, []byte("\xff\xd8\xff")) {
		t.Errorf("body = %q", b)
	}

	for name, path := range map[string]string{
		"pending":  "/api/v1/assets/" + a.ID.String() + "/images/" + pending.String() + "/thumb",
		"bad size": "/api/v1/assets/" + a.ID.String() + "/images/" + approved.String() + "/raw",
		"bad id":   "/api/v1/assets/" + a.ID.String() + "/images/nope/thumb",
	} {
		if got := status(t, app, httptest.NewRequest(http.MethodGet, path, nil)); got != fiber.StatusNotFound {
			t.Errorf("%s: got %d, want 404", name, got)
		}
	}
}

func TestImageWrites_Unsigned_Unauthorized(t *testing.T) {
	a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New()}
	app := imageApp(a)
	base := "/api/v1/assets/" + a.ID.String() + "/images"
	img := base + "/" + uuid.NewString()
	for _, r := range []*http.Request{
		httptest.NewRequest(http.MethodPost, base, nil),
		httptest.NewRequest(http.MethodPost, img+"/complete", nil),
		httptest.NewRequest(http.MethodPost, img+"/cover", nil),
		httptest.NewRequest(http.MethodDelete, img, nil),
	} {
		if got := status(t, app, r); got != fiber.StatusUnauthorized {
			t.Errorf("%s %s: got %d, want 401", r.Method, r.URL.Path, got)
		}
	}
}

func TestImageStart_OtherOwner_NotFound(t *testing.T) {
	a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New()}
	req := httptest.NewRequest(http.MethodPost, "/api/v1/assets/"+a.ID.String()+"/images", nil)
	sign(req, testSecret, uuid.New(), "FREELANCER")
	if got := status(t, imageApp(a), req); got != fiber.StatusNotFound {
		t.Fatalf("got %d, want 404", got)
	}
}
