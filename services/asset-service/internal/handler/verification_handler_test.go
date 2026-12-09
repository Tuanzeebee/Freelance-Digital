package handler

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

func verificationFixture() (*fakeRepo, *entity.Asset) {
	a := &entity.Asset{ID: uuid.New(), OwnerID: uuid.New(), Status: entity.StatusRegistered, SaleStatus: entity.SaleListed,
		ContentHash: strings.Repeat("b", 64), FileCount: 11, DetectionVerdict: "PASS", DetectionLevel: "safe", StagingKey: "staging/secret",
		DetectionReport: json.RawMessage(`{"verdict":"PASS","level":"safe","evidence":[{"path":"secret.py"}],"summary":{"files_scanned":0,"files_skipped":11}}`)}
	return &fakeRepo{assets: map[uuid.UUID]*entity.Asset{a.ID: a}}, a
}

func TestVerificationRoute_Guest_200Listed(t *testing.T) {
	repo, a := verificationFixture()
	resp, err := newApp(repo).Test(httptest.NewRequest(http.MethodGet, "/api/v1/assets/"+a.ID.String()+"/verification", nil))
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	var body struct {
		Success bool                `json:"success"`
		Data    entity.Verification `json:"data"`
	}
	if resp.StatusCode != 200 || json.Unmarshal(raw, &body) != nil || !body.Success || len(body.Data.Checks) != 6 || len(body.Data.NotChecked) != 8 {
		t.Fatalf("%d %s", resp.StatusCode, raw)
	}
	if body.Data.AssetID != a.ID || body.Data.ContentHash != a.ContentHash {
		t.Fatalf("%+v", body.Data)
	}
	for _, c := range body.Data.Checks {
		if c.Status == entity.CheckPassed {
			t.Errorf("%s passed with no stored evidence", c.ID)
		}
	}
	// evidence paths, matches, storage keys and the old words stay inside the service
	for _, leak := range []string{"secret.py", "staging/", `"safe"`, `"PASS"`, "detection_level"} {
		if strings.Contains(string(raw), leak) {
			t.Errorf("response leaks %q: %s", leak, raw)
		}
	}
	if got := resp.Header.Get("Cache-Control"); got != "private, no-store" {
		t.Errorf("Cache-Control %q", got)
	}
}

func TestVerificationRoute_Unlisted_404ExceptOwnerAndModerator(t *testing.T) {
	repo, a := verificationFixture()
	a.SaleStatus = entity.SaleDraft
	app := newApp(repo)
	path := "/api/v1/assets/" + a.ID.String() + "/verification"
	if got := status(t, app, httptest.NewRequest(http.MethodGet, path, nil)); got != 404 {
		t.Errorf("guest: %d", got)
	}
	for _, c := range []struct {
		account uuid.UUID
		roles   string
		want    int
	}{{uuid.New(), "CLIENT", 404}, {uuid.New(), "FREELANCER", 404}, {a.OwnerID, "FREELANCER", 200}, {uuid.New(), "MODERATOR", 200}} {
		req := httptest.NewRequest(http.MethodGet, path, nil)
		sign(req, testSecret, c.account, c.roles)
		if got := status(t, app, req); got != c.want {
			t.Errorf("%s: got %d, want %d", c.roles, got, c.want)
		}
	}
	// a role header without the gateway signature is worth nothing
	req := httptest.NewRequest(http.MethodGet, path, nil)
	sign(req, "wrong-secret", uuid.New(), "MODERATOR")
	if got := status(t, app, req); got == 200 {
		t.Error("forged moderator headers were accepted")
	}
}

func TestVerificationRoute_BadID_400(t *testing.T) {
	repo, _ := verificationFixture()
	if got := status(t, newApp(repo), httptest.NewRequest(http.MethodGet, "/api/v1/assets/nope/verification", nil)); got != 400 {
		t.Errorf("got %d", got)
	}
}
