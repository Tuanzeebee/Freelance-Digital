package handler

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Delivery routes (A1-A7), decided before any usecase runs, so no DB.

func deliveryRoutes(id, fid, did string) []struct{ method, path, scope string } {
	m := "/api/v1/contracts/" + id + "/milestones/1"
	return []struct{ method, path, scope string }{
		{"POST", m + "/files", "upload"},
		{"POST", m + "/files/" + fid + "/complete", "upload"},
		{"DELETE", m + "/files/" + fid, "write"},
		{"GET", m + "/files/" + fid + "/content", "read"},
		{"POST", m + "/deliveries", "write"},
		{"POST", "/api/v1/contracts/" + id + "/deliveries/" + did + "/accept", "write"},
		{"POST", "/api/v1/contracts/" + id + "/deliveries/" + did + "/request-revision", "write"},
	}
}

func TestHandler_DeliveryRoutes_RequireIdentity(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	for _, r := range deliveryRoutes(uuid.NewString(), uuid.NewString(), uuid.NewString()) {
		if code, _ := do(t, app, r.method, r.path, `{}`, nil); code != 401 {
			t.Errorf("%s %s without identity: %d, want 401", r.method, r.path, code)
		}
	}
}

func TestHandler_DeliveryRoutes_Limiters(t *testing.T) {
	acct := uuid.NewString()
	for _, r := range deliveryRoutes(uuid.NewString(), uuid.NewString(), uuid.NewString()) {
		lim := &denyAll{}
		req := httptest.NewRequest(r.method, r.path, strings.NewReader(`{}`))
		for k, v := range signed(acct, "FREELANCER") {
			req.Header.Set(k, v)
		}
		resp, err := newApp(New(nil, nil, nil, nil, lim)).Test(req)
		if err != nil {
			t.Fatal(err)
		}
		if resp.StatusCode != 429 || lim.key != r.scope+":acct:"+acct {
			t.Errorf("%s %s: %d key %q, want 429 %s", r.method, r.path, resp.StatusCode, lim.key, r.scope)
		}
	}
}

func TestHandler_DeliveryRoutes_BadInput(t *testing.T) {
	app := newApp(New(nil, nil, nil, nil, nil))
	hdr := signed(uuid.NewString(), "FREELANCER")
	id, fid := uuid.NewString(), uuid.NewString()
	for _, tc := range []struct {
		method, path, body string
		status             int
		code               string
	}{
		{"POST", "/api/v1/contracts/nope/milestones/1/files", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/contracts/" + id + "/milestones/0/files", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/contracts/" + id + "/milestones/6/deliveries", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/contracts/" + id + "/milestones/x/deliveries", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/contracts/" + id + "/milestones/1/files/nope/complete", `{}`, 404, "NOT_FOUND"},
		{"GET", "/api/v1/contracts/" + id + "/milestones/1/files/nope/content", ``, 404, "NOT_FOUND"},
		{"POST", "/api/v1/contracts/" + id + "/deliveries/nope/accept", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/contracts/" + id + "/milestones/1/files", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/contracts/" + id + "/milestones/1/deliveries", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/contracts/" + id + "/milestones/1/deliveries", `{"note":"x","file_ids":["nope"]}`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/contracts/" + id + "/deliveries/" + fid + "/request-revision", `{`, 400, "VALIDATION_ERROR"},
	} {
		if code, env := do(t, app, tc.method, tc.path, tc.body, hdr); code != tc.status || errCode(env) != tc.code {
			t.Errorf("%s %s %s: %d %v, want %d %s", tc.method, tc.path, tc.body, code, env, tc.status, tc.code)
		}
	}
}

func TestHandler_DeliveryErrors_MapToCodes(t *testing.T) {
	for _, tc := range []struct {
		err    error
		status int
		code   string
	}{
		{usecase.ErrRevisionsExhausted, 409, "REVISIONS_EXHAUSTED"},
		{usecase.ErrAlreadyReviewed, 409, "ALREADY_REVIEWED"},
		{usecase.ErrReviewWindowClosed, 409, "REVIEW_WINDOW_CLOSED"},
		{usecase.ErrContractCompleted, 409, "CONTRACT_COMPLETED"},
		{usecase.ErrFileExpired, 410, "FILE_EXPIRED"},
	} {
		status, env := do(t, failApp(fmt.Errorf("ContractUsecase.AcceptDelivery: %w", tc.err)), "GET", "/", "", nil)
		if status != tc.status || errCode(env) != tc.code {
			t.Errorf("%v: got %d %v, want %d %s", tc.err, status, env, tc.status, tc.code)
		}
	}
}

func TestHandler_FalsePositiveRoute_AuthLimiterInputAndCode(t *testing.T) {
	path := "/api/v1/moderation/jobs/attachments/" + uuid.NewString() + "/false-positive"
	if code, _ := do(t, newApp(New(nil, nil, nil, nil, nil)), "POST", path, `{}`, nil); code != 401 {
		t.Errorf("without identity: %d, want 401", code)
	}
	acct := uuid.NewString()
	lim := &denyAll{}
	req := httptest.NewRequest("POST", path, strings.NewReader(`{}`))
	for k, v := range signed(acct, "MODERATOR") {
		req.Header.Set(k, v)
	}
	if resp, err := newApp(New(nil, nil, nil, nil, lim)).Test(req); err != nil || resp.StatusCode != 429 || lim.key != "write:acct:"+acct {
		t.Errorf("limiter: %v %v key %q, want 429 write", resp, err, lim.key)
	}
	app, hdr := newApp(New(nil, nil, nil, nil, nil)), signed(acct, "MODERATOR")
	if code, env := do(t, app, "POST", "/api/v1/moderation/jobs/attachments/nope/false-positive", `{}`, hdr); code != 404 || errCode(env) != "NOT_FOUND" {
		t.Errorf("bad id: %d %v", code, env)
	}
	if code, env := do(t, app, "POST", path, `{`, hdr); code != 400 || errCode(env) != "VALIDATION_ERROR" {
		t.Errorf("bad JSON: %d %v", code, env)
	}
	status, env := do(t, failApp(fmt.Errorf("AttachmentUsecase.MarkFalsePositive: %w", usecase.ErrStrikeReviewed)), "GET", "/", "", nil)
	if status != 409 || errCode(env) != "STRIKE_ALREADY_REVIEWED" {
		t.Errorf("ErrStrikeReviewed: %d %v", status, env)
	}
}

func TestHandler_HoldRoutes_AuthLimiterInputAndCode(t *testing.T) {
	id := uuid.NewString()
	for _, r := range []struct{ method, path, scope string }{
		{"POST", "/api/v1/moderation/jobs/contracts/" + id + "/holds", "write"},
		{"GET", "/api/v1/moderation/jobs/contracts/" + id + "/holds", "read"},
		{"POST", "/api/v1/moderation/jobs/holds/" + id + "/release", "write"},
	} {
		if code, _ := do(t, newApp(New(nil, nil, nil, nil, nil)), r.method, r.path, `{}`, nil); code != 401 {
			t.Errorf("%s %s without identity: %d, want 401", r.method, r.path, code)
		}
		acct, lim := uuid.NewString(), &denyAll{}
		req := httptest.NewRequest(r.method, r.path, strings.NewReader(`{}`))
		for k, v := range signed(acct, "MODERATOR") {
			req.Header.Set(k, v)
		}
		if resp, err := newApp(New(nil, nil, nil, nil, lim)).Test(req); err != nil || resp.StatusCode != 429 || lim.key != r.scope+":acct:"+acct {
			t.Errorf("%s %s limiter: %v %v key %q", r.method, r.path, resp, err, lim.key)
		}
	}
	app, hdr := newApp(New(nil, nil, nil, nil, nil)), signed(uuid.NewString(), "MODERATOR")
	for _, tc := range []struct {
		method, path, body string
		status             int
		code               string
	}{
		{"POST", "/api/v1/moderation/jobs/contracts/nope/holds", `{}`, 404, "NOT_FOUND"},
		{"GET", "/api/v1/moderation/jobs/contracts/nope/holds", ``, 404, "NOT_FOUND"},
		{"POST", "/api/v1/moderation/jobs/holds/nope/release", `{}`, 404, "NOT_FOUND"},
		{"POST", "/api/v1/moderation/jobs/contracts/" + id + "/holds", `{`, 400, "VALIDATION_ERROR"},
		{"POST", "/api/v1/moderation/jobs/holds/" + id + "/release", `{`, 400, "VALIDATION_ERROR"},
	} {
		if code, env := do(t, app, tc.method, tc.path, tc.body, hdr); code != tc.status || errCode(env) != tc.code {
			t.Errorf("%s %s %s: %d %v, want %d %s", tc.method, tc.path, tc.body, code, env, tc.status, tc.code)
		}
	}
	status, env := do(t, failApp(fmt.Errorf("AttachmentUsecase.ReleaseHold: %w", usecase.ErrSameModerator)), "GET", "/", "", nil)
	if status != 403 || errCode(env) != "SAME_MODERATOR" {
		t.Errorf("ErrSameModerator: %d %v", status, env)
	}
}
