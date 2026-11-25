package proxy

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/gofiber/fiber/v2"
)

type x402Fakes struct {
	chain, ai             *httptest.Server
	verified, settled     atomic.Int32
	aiHits                atomic.Int32
	verifyCode, aiStatus  int
	verifyReason, settleR string
}

func newX402Fakes(t *testing.T) *x402Fakes {
	f := &x402Fakes{verifyCode: 200, aiStatus: 200}
	f.chain = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct{ Payment string }
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body.Payment != "sig-b64" {
			t.Errorf("payment forwarded = %q", body.Payment)
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/x402/verify":
			f.verified.Add(1)
			if f.verifyCode != 200 {
				w.WriteHeader(f.verifyCode)
				_, _ = io.WriteString(w, `{"success":false,"data":null,"error":{"code":"`+f.verifyReason+`"}}`)
				return
			}
			_, _ = io.WriteString(w, `{"success":true,"data":{"isValid":true,"payer":"0xAgent"}}`)
		case "/x402/settle":
			f.settled.Add(1)
			if f.settleR != "" {
				w.WriteHeader(402)
				_, _ = io.WriteString(w, `{"success":false,"data":null,"error":{"code":"`+f.settleR+`"}}`)
				return
			}
			_, _ = io.WriteString(w, `{"success":true,"data":{"success":true,"payer":"0xAgent","transaction":"0xtx","network":"eip155:43113"}}`)
		default:
			t.Errorf("unexpected chain path %s", r.URL.Path)
		}
	}))
	f.ai = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.aiHits.Add(1)
		if r.URL.Path != "/api/v1/similarity/check" || r.Header.Get(headerPaymentSignature) != "" {
			t.Errorf("ai got %s with payment header %q", r.URL.Path, r.Header.Get(headerPaymentSignature))
		}
		w.WriteHeader(f.aiStatus)
		_, _ = io.WriteString(w, `{"is_suspect":false,"score":0.1}`)
	}))
	t.Cleanup(func() { f.chain.Close(); f.ai.Close() })
	return f
}

func (f *x402Fakes) app(enabled bool) *fiber.App {
	app := fiber.New()
	Register(app, Config{AIServiceURL: f.ai.URL, UserServiceURL: f.ai.URL, RequireAuth: requireAuth, OptionalAuth: optionalAuth,
		X402: &X402Config{Enabled: enabled, BlockchainServiceURL: f.chain.URL, Network: "eip155:43113",
			Asset: "0x5425890298aed601595a70AB815c96711a31Bc65", PayTo: "0x8888888888888888888888888888888888888888", Amount: "10000"}})
	return app
}

func payCall(t *testing.T, app *fiber.App, payment string) (*http.Response, map[string]any) {
	t.Helper()
	req := httptest.NewRequest("POST", "/api/v1/x402/similarity/check", strings.NewReader(`{"text":"x","lang":"python"}`))
	req.Header.Set("Content-Type", "application/json")
	if payment != "" {
		req.Header.Set(headerPaymentSignature, payment)
	}
	resp, err := app.Test(req, 5000)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(resp.Body)
	var out map[string]any
	_ = json.Unmarshal(raw, &out)
	return resp, out
}

func decodeHeader(t *testing.T, v string) map[string]any {
	t.Helper()
	raw, err := base64.StdEncoding.DecodeString(v)
	if err != nil {
		t.Fatalf("header not base64: %v", err)
	}
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("header not JSON: %v", err)
	}
	return out
}

func TestX402_NoPaymentHeader_Returns402WithAccepts(t *testing.T) {
	f := newX402Fakes(t)
	resp, out := payCall(t, f.app(true), "")
	if resp.StatusCode != 402 || out["success"] != false || out["x402Version"] != float64(2) {
		t.Fatalf("%d %v", resp.StatusCode, out)
	}
	acc := out["accepts"].([]any)[0].(map[string]any)
	if acc["network"] != "eip155:43113" || acc["amount"] != "10000" || acc["scheme"] != "exact" ||
		acc["payTo"] != "0x8888888888888888888888888888888888888888" || acc["extra"].(map[string]any)["name"] != "USD Coin" {
		t.Fatalf("accepts %v", acc)
	}
	if out["meta"].(map[string]any)["request_id"] == "" || out["error"].(map[string]any)["code"] != "payment_required" {
		t.Fatalf("envelope %v", out)
	}
	if !strings.HasSuffix(out["resource"].(map[string]any)["url"].(string), "/api/v1/x402/similarity/check") {
		t.Fatalf("resource %v", out["resource"])
	}
	hdr := decodeHeader(t, resp.Header.Get(headerPaymentRequired))
	if hdr["x402Version"] != float64(2) || len(hdr["accepts"].([]any)) != 1 {
		t.Fatalf("PAYMENT-REQUIRED %v", hdr)
	}
	if f.verified.Load()+f.aiHits.Load() != 0 {
		t.Fatal("called upstream without payment")
	}
}

func TestX402_VerifyFails_Returns402AndSkipsUpstream(t *testing.T) {
	f := newX402Fakes(t)
	f.verifyCode, f.verifyReason = 402, "nonce_used"
	resp, out := payCall(t, f.app(true), "sig-b64")
	if resp.StatusCode != 402 || out["error"].(map[string]any)["code"] != "nonce_used" || out["accepts"] == nil {
		t.Fatalf("%d %v", resp.StatusCode, out)
	}
	if decodeHeader(t, resp.Header.Get(headerPaymentRequired))["error"] != "nonce_used" {
		t.Fatal("PAYMENT-REQUIRED without the reason")
	}
	if f.aiHits.Load() != 0 || f.settled.Load() != 0 {
		t.Fatal("served or settled after a failed verify")
	}
}

func TestX402_ChainDown_Returns502AndSkipsUpstream(t *testing.T) {
	f := newX402Fakes(t)
	f.verifyCode, f.verifyReason = 502, "chain_unavailable"
	resp, _ := payCall(t, f.app(true), "sig-b64")
	if resp.StatusCode != 502 || f.aiHits.Load() != 0 {
		t.Fatalf("%d ai hits %d", resp.StatusCode, f.aiHits.Load())
	}
}

func TestX402_UpstreamError_DoesNotSettle(t *testing.T) {
	f := newX402Fakes(t)
	f.aiStatus = 503
	resp, _ := payCall(t, f.app(true), "sig-b64")
	if resp.StatusCode != 503 || f.settled.Load() != 0 {
		t.Fatalf("%d settled %d", resp.StatusCode, f.settled.Load())
	}
	if resp.Header.Get(headerPaymentResponse) != "" {
		t.Fatal("payment response without settling")
	}
}

func TestX402_SettleFails_Returns402WithoutResult(t *testing.T) {
	f := newX402Fakes(t)
	f.settleR = "settle_reverted"
	resp, out := payCall(t, f.app(true), "sig-b64")
	if resp.StatusCode != 402 || out["error"].(map[string]any)["code"] != "settle_reverted" || out["score"] != nil {
		t.Fatalf("%d %v", resp.StatusCode, out)
	}
}

func TestX402_Success_SetsPaymentResponseHeader(t *testing.T) {
	f := newX402Fakes(t)
	resp, out := payCall(t, f.app(true), "sig-b64")
	if resp.StatusCode != 200 || out["score"] != 0.1 {
		t.Fatalf("%d %v", resp.StatusCode, out)
	}
	pr := decodeHeader(t, resp.Header.Get(headerPaymentResponse))
	if pr["success"] != true || pr["transaction"] != "0xtx" || pr["network"] != "eip155:43113" || pr["payer"] != "0xAgent" {
		t.Fatalf("PAYMENT-RESPONSE %v", pr)
	}
	if f.verified.Load() != 1 || f.settled.Load() != 1 || f.aiHits.Load() != 1 {
		t.Fatal("verify, serve, settle should each run once")
	}
}

func TestX402_Disabled_RouteNotServed(t *testing.T) {
	f := newX402Fakes(t)
	resp, _ := payCall(t, f.app(false), "")
	if resp.StatusCode == 402 || f.aiHits.Load() != 0 {
		t.Fatalf("disabled paywall answered %d", resp.StatusCode)
	}
}
