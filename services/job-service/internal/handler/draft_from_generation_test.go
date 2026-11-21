package handler

import (
	"crypto/ed25519"
	"crypto/rand"
	"testing"
	"time"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// These cases end before the store is touched, so no DB is needed.
func TestDraftFromGeneration_ErrorCodes(t *testing.T) {
	jobs := usecase.NewJobUsecase(nil, usecase.JobSettings{JobsPerDay: 1, StrikeLimit: 1, StrikeWindow: time.Hour, RescanAfter: time.Hour})
	app := newApp(New(jobs, nil, nil, nil, nil))
	h := signed(uuid.NewString(), "CLIENT")
	path := "/api/v1/me/jobs/drafts/from-generation"
	if code, env := do(t, app, "POST", path, `{"receipt":"x","output":"{}"}`, h); code != 503 || errCode(env) != "DRAFTS_UNAVAILABLE" {
		t.Fatalf("off: %d %v", code, env)
	}
	pub, _, _ := ed25519.GenerateKey(rand.Reader)
	jobs.Receipts = &goauth.ReceiptVerifier{Keys: map[string]ed25519.PublicKey{goauth.ReceiptKeyID(pub): pub}, Audience: "job-service"}
	for _, tc := range []struct {
		body, hdrRoles string
		status         int
		code           string
	}{
		{`{"receipt":"","output":"{}"}`, "CLIENT", 400, "VALIDATION_ERROR"},
		{`{`, "CLIENT", 400, "VALIDATION_ERROR"},
		{`{"receipt":"forged.receipt.value","output":"{}"}`, "CLIENT", 403, "RECEIPT_INVALID"},
		{`{"receipt":"forged.receipt.value","output":"{}"}`, "FREELANCER", 403, "FORBIDDEN"},
	} {
		code, env := do(t, app, "POST", path, tc.body, signed(uuid.NewString(), tc.hdrRoles))
		if code != tc.status || errCode(env) != tc.code {
			t.Errorf("%s as %s: %d %s", tc.body, tc.hdrRoles, code, errCode(env))
		}
	}
	if code, _ := do(t, app, "POST", path, `{}`, nil); code != 401 {
		t.Errorf("no identity: %d", code)
	}
	_ = h
}
