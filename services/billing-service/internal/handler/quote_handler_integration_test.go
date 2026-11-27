package handler

import (
	"strconv"
	"testing"
	"time"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

var testConfirmSecret = []byte("test-mcp-confirm-secret")

// mcpSigned is the gateway's identity for an MCP access token of client dcr_test.
func mcpSigned(account string) map[string]string { return mcpSignedAs(account, "dcr_test") }

// claudeClient is a CIMD client on a host whose in-app confirmation counts.
const claudeClient = "https://claude.ai/oauth/mcp-oauth-client-metadata"

func mcpSignedAs(account, client string) map[string]string {
	h := signed(account)
	ts := time.Now()
	h[goauth.HeaderUserClient] = client
	h[goauth.HeaderUserClientSignature] = goauth.NewHeaderSigner(testSecret).SignClient(account, client, ts)
	h[goauth.HeaderInternalTimestamp] = strconv.FormatInt(ts.Unix(), 10)
	return h
}

func TestQuoteRoutes_MCPCreates_WebConfirms_MCPRuns(t *testing.T) {
	app, _ := newTestApp(t, nil)
	acct := uuid.NewString()
	st, env := send(t, app, "POST", "/api/v1/billing/ai/quotes", `{"action":"job_suggest_skills","input":"Logo quán cà phê","lang":"vi"}`, mcpSigned(acct))
	if st != 201 || data(env)["cost"] != float64(15) || data(env)["client_id"] != "dcr_test" || data(env)["input"] != "Logo quán cà phê" {
		t.Fatalf("create %d %v", st, env)
	}
	id := data(env)["quote_id"].(string)
	if st, env := send(t, app, "POST", "/api/v1/billing/ai/quotes/"+id+"/run", "", mcpSigned(acct)); st != 409 || errCode(env) != "QUOTE_NOT_CONFIRMED" {
		t.Fatalf("run unconfirmed %d %v", st, env)
	}
	if st, env := send(t, app, "POST", "/api/v1/billing/ai/quotes/"+id+"/confirm", "", mcpSigned(acct)); st != 403 || errCode(env) != "WEB_ONLY" {
		t.Fatalf("MCP confirm %d %v", st, env)
	}
	if st, env := send(t, app, "POST", "/api/v1/billing/ai/quotes/"+id+"/confirm", "", signed(acct)); st != 200 || data(env)["status"] != "confirmed" {
		t.Fatalf("web confirm %d %v", st, env)
	}
	st, env = send(t, app, "POST", "/api/v1/billing/ai/quotes/"+id+"/run", "", mcpSigned(acct))
	if st != 202 || data(env)["status"] != "pending" {
		t.Fatalf("run %d %v", st, env)
	}
	if st, env := call(t, app, "/api/v1/billing/ai/quotes/"+id, signed(acct)); st != 200 || data(env)["status"] != "consumed" {
		t.Fatalf("get %d %v", st, env)
	}
	if st, _ := call(t, app, "/api/v1/billing/ai/quotes/"+id, signed(uuid.NewString())); st != 404 {
		t.Fatalf("other account %d", st)
	}
}

// A DCR client (name chosen by whoever registered it) cannot confirm by its own elicitation answer,
// even with a valid mcp-server signature: the user confirms on Prova Web instead.
func TestQuoteRoutes_ConfirmElicited_UntrustedClient_WebConfirmationRequired(t *testing.T) {
	app, _ := newTestApp(t, nil)
	acct := uuid.NewString()
	_, env := send(t, app, "POST", "/api/v1/billing/ai/quotes", `{"action":"job_import","input":"Need a landing page"}`, mcpSigned(acct))
	id := data(env)["quote_id"].(string)
	h := mcpSigned(acct)
	h[goauth.HeaderMCPConfirmation] = goauth.SignConfirmation(testConfirmSecret, uuid.MustParse(id), uuid.MustParse(acct), time.Now())
	if st, env := send(t, app, "POST", "/api/v1/billing/ai/quotes/"+id+"/confirm-elicited", "", h); st != 403 || errCode(env) != "WEB_CONFIRMATION_REQUIRED" {
		t.Fatalf("dcr elicitation %d %v", st, env)
	}
	if st, env := call(t, app, "/api/v1/billing/ai/quotes/"+id, signed(acct)); st != 200 || data(env)["status"] != "pending" {
		t.Fatalf("quote must stay pending %d %v", st, env)
	}
}

func TestQuoteRoutes_ConfirmElicited_SignatureRequired(t *testing.T) {
	app, _ := newTestApp(t, nil)
	acct := uuid.NewString()
	_, env := send(t, app, "POST", "/api/v1/billing/ai/quotes", `{"action":"job_import","input":"Need a landing page"}`, mcpSignedAs(acct, claudeClient))
	id := data(env)["quote_id"].(string)
	h := mcpSignedAs(acct, claudeClient)
	h[goauth.HeaderMCPConfirmation] = "1.deadbeef"
	if st, env := send(t, app, "POST", "/api/v1/billing/ai/quotes/"+id+"/confirm-elicited", "", h); st != 403 || errCode(env) != "CONFIRMATION_REQUIRED" {
		t.Fatalf("forged %d %v", st, env)
	}
	h[goauth.HeaderMCPConfirmation] = goauth.SignConfirmation(testConfirmSecret, uuid.MustParse(id), uuid.MustParse(acct), time.Now())
	if st, env := send(t, app, "POST", "/api/v1/billing/ai/quotes/"+id+"/confirm-elicited", "", h); st != 200 || data(env)["status"] != "confirmed" {
		t.Fatalf("signed %d %v", st, env)
	}
}

func TestQuoteRoutes_MCPCancel_Allowed(t *testing.T) {
	app, _ := newTestApp(t, nil)
	acct := uuid.NewString()
	_, env := send(t, app, "POST", "/api/v1/billing/ai/quotes", `{"action":"job_import","input":"Need a landing page"}`, mcpSigned(acct))
	id := data(env)["quote_id"].(string)
	if st, env := send(t, app, "POST", "/api/v1/billing/ai/quotes/"+id+"/cancel", "", mcpSigned(acct)); st != 200 || data(env)["status"] != "cancelled" {
		t.Fatalf("MCP cancel %d %v", st, env)
	}
}

func TestQuoteRoutes_WebOnlyAction_400(t *testing.T) {
	app, _ := newTestApp(t, nil)
	st, env := send(t, app, "POST", "/api/v1/billing/ai/quotes", `{"action":"job_brief_optimize","input":"x"}`, mcpSigned(uuid.NewString()))
	if st != 400 || errCode(env) != "ACTION_UNAVAILABLE" {
		t.Fatalf("%d %v", st, env)
	}
}
