package handler

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"
)

// Without receipt keys the ADR-060 routes are off; seller role still comes first.
func TestDraftRoutes_OffAndRoles(t *testing.T) {
	app := newApp(&fakeRepo{})
	for _, tc := range []struct {
		path, roles string
		want        int
	}{
		{"/api/v1/me/assets/drafts/from-generation", "FREELANCER", 503},
		{"/api/v1/me/assets/drafts/from-generation", "CLIENT", 403},
		{"/api/v1/assets/" + uuid.NewString() + "/upload-session", "FREELANCER", 503},
		{"/api/v1/assets/not-a-uuid/upload-session", "FREELANCER", 400},
	} {
		req := httptest.NewRequest(http.MethodPost, tc.path, strings.NewReader(`{"receipt":"r","output":"{}","file_name":"a.zip","file_size":1}`))
		req.Header.Set("Content-Type", "application/json")
		signWallet(req, testSecret, uuid.New(), tc.roles, "0x1111111111111111111111111111111111111111")
		if got := status(t, app, req); got != tc.want {
			t.Errorf("%s as %s: %d want %d", tc.path, tc.roles, got, tc.want)
		}
	}
	missing := httptest.NewRequest(http.MethodPost, "/api/v1/me/assets/drafts/from-generation", strings.NewReader(`{}`))
	missing.Header.Set("Content-Type", "application/json")
	signWallet(missing, testSecret, uuid.New(), "FREELANCER", "")
	if got := status(t, app, missing); got != 400 {
		t.Errorf("empty body: %d", got)
	}
}
