package handler

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/usecase"
)

// Payment routes (ADR-062 G6-G10), decided before any usecase runs, so no DB.

func TestHandler_PaymentRoutes_AuthLimiterInputAndCodes(t *testing.T) {
	id, pid := uuid.NewString(), uuid.NewString()
	m := "/api/v1/contracts/" + id + "/milestones/1/payments"
	for _, path := range []string{m, m + "/confirm", m + "/receipt", m + "/" + pid + "/contest"} {
		if code, _ := do(t, newApp(New(nil, nil, nil, nil, nil)), "POST", path, `{}`, nil); code != 401 {
			t.Errorf("%s without identity: %d, want 401", path, code)
		}
		acct, lim := uuid.NewString(), &denyAll{}
		req := httptest.NewRequest("POST", path, strings.NewReader(`{}`))
		for k, v := range signed(acct, "CLIENT") {
			req.Header.Set(k, v)
		}
		if resp, err := newApp(New(nil, nil, nil, nil, lim)).Test(req); err != nil || resp.StatusCode != 429 || lim.key != "write:acct:"+acct {
			t.Errorf("%s limiter: %v %v key %q", path, resp, err, lim.key)
		}
	}
	app, hdr := newApp(New(nil, nil, nil, nil, nil)), signed(uuid.NewString(), "CLIENT")
	for _, tc := range []struct {
		path, body string
		status     int
		code       string
	}{
		{"/api/v1/contracts/nope/milestones/1/payments", `{}`, 404, "NOT_FOUND"},
		{"/api/v1/contracts/" + id + "/milestones/0/payments", `{}`, 404, "NOT_FOUND"},
		{"/api/v1/contracts/" + id + "/milestones/6/payments/confirm", `{}`, 404, "NOT_FOUND"},
		{m + "/nope/contest", `{}`, 404, "NOT_FOUND"},
		{m, `{`, 400, "VALIDATION_ERROR"},
		{m + "/confirm", `{"declaration_id":"nope"}`, 400, "VALIDATION_ERROR"},
		// a confirmation names the declaration it answers; a receipt alone goes to /receipt with its evidence
		{m + "/confirm", `{}`, 400, "VALIDATION_ERROR"},
		{m + "/receipt", `{`, 400, "VALIDATION_ERROR"},
		{m + "/" + pid + "/contest", `{`, 400, "VALIDATION_ERROR"},
	} {
		if code, env := do(t, app, "POST", tc.path, tc.body, hdr); code != tc.status || errCode(env) != tc.code {
			t.Errorf("%s %s: %d %v, want %d %s", tc.path, tc.body, code, env, tc.status, tc.code)
		}
	}
	for _, tc := range []struct {
		err  error
		code string
	}{
		{usecase.ErrPaymentClosed, "PAYMENT_CLOSED"},
		{usecase.ErrDeclarationAnswered, "DECLARATION_ANSWERED"},
		{usecase.ErrDeclarationOpen, "DECLARATION_OPEN"},
		{usecase.ErrDeclarationsExhausted, "DECLARATIONS_EXHAUSTED"},
	} {
		status, env := do(t, failApp(fmt.Errorf("ContractUsecase.DeclarePayment: %w", tc.err)), "GET", "/", "", nil)
		if status != 409 || errCode(env) != tc.code {
			t.Errorf("%v: %d %v, want 409 %s", tc.err, status, env, tc.code)
		}
	}
}
