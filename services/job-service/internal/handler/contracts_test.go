package handler

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Contract routes (spec 2026-10-21-dot2 D17). Decided before any usecase runs, so no DB.

func TestHandler_ContractRoutes_RequireIdentity(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	id := uuid.NewString()
	for _, r := range []struct{ method, path string }{
		{"POST", "/api/v1/jobs/" + id + "/contracts"}, {"GET", "/api/v1/jobs/" + id + "/contracts"},
		{"GET", "/api/v1/jobs/" + id + "/proof"}, {"GET", "/api/v1/contracts/" + id},
		{"PUT", "/api/v1/contracts/" + id}, {"POST", "/api/v1/contracts/" + id + "/send"},
		{"PUT", "/api/v1/contracts/" + id + "/party"}, {"POST", "/api/v1/contracts/" + id + "/sign"},
		{"POST", "/api/v1/contracts/" + id + "/decline"}, {"POST", "/api/v1/contracts/" + id + "/cancel"},
		{"GET", "/api/v1/me/contracts"},
	} {
		if code, _ := do(t, app, r.method, r.path, `{}`, nil); code != 401 {
			t.Errorf("%s %s without identity: %d, want 401", r.method, r.path, code)
		}
	}
}

func TestHandler_ContractProof_PublicAndBadIDNotFound(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	if code, env := do(t, app, "GET", "/api/v1/contracts/not-a-uuid/proof", "", nil); code != 404 || errCode(env) != "NOT_FOUND" {
		t.Fatalf("guest proof with a bad id: %d %v, want 404 (not 401: the proof is public)", code, env)
	}
	hdr := signed(uuid.NewString(), "CLIENT")
	if code, _ := do(t, app, "GET", "/api/v1/contracts/not-a-uuid", "", hdr); code != 404 {
		t.Fatalf("bad contract id: %d", code)
	}
	if code, env := do(t, app, "POST", "/api/v1/contracts/"+uuid.NewString()+"/sign", `{`, hdr); code != 400 || errCode(env) != "VALIDATION_ERROR" {
		t.Fatalf("bad JSON: %d %v", code, env)
	}
}

func TestHandler_ContractErrors_MapToCodes(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{usecase.ErrContractExists, 409, "CONTRACT_EXISTS"},
		{usecase.ErrContractChanged, 409, "CONTRACT_CHANGED"},
		{usecase.ErrPartyInfoRequired, 400, "PARTY_INFO_REQUIRED"},
		{usecase.ErrNDALockedByContract, 409, "NDA_LOCKED_BY_CONTRACT"},
	} {
		status, env := do(t, failApp(fmt.Errorf("ContractUsecase.Sign: %w", tc.err)), "GET", "/", "", nil)
		if status != tc.status || errCode(env) != tc.code {
			t.Errorf("%v: got %d %v, want %d %s", tc.err, status, env, tc.status, tc.code)
		}
	}
}

func TestHandler_ContractSignature_NoIPOrUserAgent(t *testing.T) {
	raw, _ := json.Marshal(entity.ContractSignature{ContractID: uuid.New(), Version: 2, ContractHash: []byte{1, 2},
		AccountID: uuid.New(), Role: "client", SignedAt: time.Now(), IP: "203.0.113.9", UserAgent: "Mozilla/5.0 secret"})
	for _, leak := range []string{"203.0.113.9", "secret", "contract_hash", `"ip"`, "user_agent"} {
		if strings.Contains(string(raw), leak) {
			t.Fatalf("signature JSON leaks %q: %s", leak, raw)
		}
	}
}
