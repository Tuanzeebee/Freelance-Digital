package handler

import (
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gofiber/fiber/v2"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

// These requests are refused before the usecase runs, so the handler needs none.
func cardsApp() *fiber.App {
	app := fiber.New()
	api := app.Group("/api/v1")
	auth := goauth.InternalAuth("hmac")
	NewProfileHandler(nil, nil, nil, nil).Register(api, auth, goauth.InternalAuth("hmac", goauth.InternalAuthOptions{Optional: true}), auth)
	return app
}

func signedHeaders(account string) map[string]string {
	s, ts := goauth.NewHeaderSigner("hmac"), time.Now()
	return map[string]string{goauth.HeaderUserID: account, goauth.HeaderUserRoles: "CLIENT",
		goauth.HeaderInternalTimestamp: strconv.FormatInt(ts.Unix(), 10),
		goauth.HeaderInternalSignature: s.Sign(account, "", "CLIENT", "", ts)}
}

func TestHandler_ProfileCards_Validation(t *testing.T) {
	app := cardsApp()
	many := make([]string, 51)
	for i := range many {
		many[i] = uuid.NewString()
	}
	for _, tc := range []struct {
		name, query string
		hdr         map[string]string
		status      int
	}{
		{"no ids", "", signedHeaders(uuid.NewString()), 400},
		{"51 ids", "?ids=" + strings.Join(many, ","), signedHeaders(uuid.NewString()), 400},
		{"bad id", "?ids=x", signedHeaders(uuid.NewString()), 400},
		{"no identity", "?ids=" + uuid.NewString(), nil, 401},
	} {
		req := httptest.NewRequest("GET", "/api/v1/profile-cards"+tc.query, nil)
		for k, v := range tc.hdr {
			req.Header.Set(k, v)
		}
		resp, err := app.Test(req)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != tc.status {
			t.Errorf("%s: %d, want %d", tc.name, resp.StatusCode, tc.status)
		}
	}
}
