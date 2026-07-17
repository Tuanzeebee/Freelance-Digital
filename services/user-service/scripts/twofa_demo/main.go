// CHECKPOINT 4 demo — drives the full 2FA lifecycle against a running
// user-service. It plays the role of Google Authenticator by generating RFC
// 6238 codes from the secret in the otpauth:// URI returned by /2fa/setup.
//
//	docker compose up -d postgres redis rabbitmq mailhog user-service
//	go run ./scripts/twofa_demo
//
// For the manual demo: base64-decode qr_png_base64 from step 3 into a PNG,
// scan it with real Google Authenticator, and type the shown codes.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/pquerna/otp"
	"github.com/pquerna/otp/totp"
)

var base = func() string {
	if v := os.Getenv("BASE"); v != "" {
		return v
	}
	return "http://localhost:8081/api/v1"
}()

var mailhog = func() string {
	if v := os.Getenv("MAILHOG"); v != "" {
		return v
	}
	return "http://localhost:8025"
}()

func main() {
	email := fmt.Sprintf("twofa%d@example.com", time.Now().Unix())
	const pass = "Sup3r-secret-pass!"

	fmt.Println("== 1. Register + verify email (", email, ")")
	post("/auth/register", map[string]any{"email": email, "password": pass}, "", 202)
	time.Sleep(time.Second)
	otpCode := fetchEmailOTP(email)
	post("/auth/verify-email", map[string]any{"email": email, "otp": otpCode}, "", 200)

	fmt.Println("== 2. Login (no 2FA yet) → token pair")
	login := post("/auth/login", map[string]any{"email": email, "password": pass}, "", 200)
	access := login["access_token"].(string)

	fmt.Println("== 3. /2fa/setup → otpauth URI + QR")
	setup := post("/auth/2fa/setup", map[string]any{}, access, 200)
	otpauthURL := setup["otpauth_url"].(string)
	qr := setup["qr_png_base64"].(string)
	must(strings.HasPrefix(otpauthURL, "otpauth://totp/FDASmart"), "bad otpauth url: %s", otpauthURL)
	must(len(qr) > 1000, "QR PNG suspiciously small (%d bytes b64)", len(qr))
	secret := secretFrom(otpauthURL)
	fmt.Println("   otpauth OK, QR", len(qr), "bytes base64, secret extracted")

	fmt.Println("== 4. /2fa/confirm with generated code → 10 recovery codes")
	confirm := post("/auth/2fa/confirm", map[string]any{"code": genCode(secret, 0)}, access, 200)
	recovery := confirm["recovery_codes"].([]any)
	must(len(recovery) == 10, "want 10 recovery codes, got %d", len(recovery))

	fmt.Println("== 5. Login again → mfa_required + mfa_token, NO access token")
	step5 := post("/auth/login", map[string]any{"email": email, "password": pass}, "", 200)
	must(step5["mfa_required"] == true, "expected mfa_required, got %v", step5)
	must(step5["access_token"] == nil, "access token must NOT be present")
	mfaToken := step5["mfa_token"].(string)

	fmt.Println("== 6. Wrong code → 401 MFA_INVALID_CODE")
	postExpectError("/auth/mfa/verify", map[string]any{"mfa_token": mfaToken, "code": "000000"}, "", 401, "MFA_INVALID_CODE")

	fmt.Println("== 7. Correct TOTP (next step, tests skew) → token pair")
	verified := post("/auth/mfa/verify", map[string]any{"mfa_token": mfaToken, "code": genCode(secret, 1)}, "", 200)
	access2 := verified["access_token"].(string)
	must(access2 != "", "expected access token after mfa verify")
	watermark := time.Now().Unix()/30 + 1 // replay protection now covers up to this step

	fmt.Println("== 8. Recovery code login → token pair; reuse → 401")
	step8 := post("/auth/login", map[string]any{"email": email, "password": pass}, "", 200)
	mfaToken2 := step8["mfa_token"].(string)
	rec0 := recovery[0].(string)
	post("/auth/mfa/verify", map[string]any{"mfa_token": mfaToken2, "code": rec0}, "", 200)
	step8b := post("/auth/login", map[string]any{"email": email, "password": pass}, "", 200)
	postExpectError("/auth/mfa/verify", map[string]any{"mfa_token": step8b["mfa_token"].(string), "code": rec0}, "", 401, "MFA_INVALID_CODE")

	fmt.Println("== 9. DELETE /2fa with step-up code → disabled; login is direct again")
	// §6.5 replay protection: a step authenticates once. Wait for a step newer
	// than the one consumed in step 7 (≤30s), like a real user would.
	for time.Now().Unix()/30 <= watermark {
		time.Sleep(2 * time.Second)
	}
	post2("DELETE", "/auth/2fa", map[string]any{"code": genCode(secret, 0)}, access2, 200)
	final := post("/auth/login", map[string]any{"email": email, "password": pass}, "", 200)
	must(final["access_token"] != nil && final["mfa_required"] == nil,
		"login after disable must return tokens directly: %v", final)

	fmt.Println("\nALL 2FA CHECKS PASSED ✔")
}

// ---- helpers ----

func genCode(secret string, deltaSteps int64) string {
	at := time.Unix((time.Now().Unix()/30+deltaSteps)*30, 0)
	code, err := totp.GenerateCodeCustom(secret, at, totp.ValidateOpts{
		Period: 30, Digits: otp.DigitsSix, Algorithm: otp.AlgorithmSHA1,
	})
	if err != nil {
		panic(err)
	}
	return code
}

func secretFrom(otpauthURL string) string {
	u, err := url.Parse(otpauthURL)
	if err != nil {
		panic(err)
	}
	return u.Query().Get("secret")
}

var sixDigits = regexp.MustCompile(`: ([0-9]{6})`)

func fetchEmailOTP(email string) string {
	res := doRaw("GET", mailhog+"/api/v2/search?kind=to&query="+url.QueryEscape(email), nil, "")
	m := sixDigits.FindStringSubmatch(res.body)
	must(len(m) == 2, "no OTP found in Mailhog for %s", email)
	return m[1]
}

type result struct {
	status int
	body   string
}

func doRaw(method, fullURL string, payload map[string]any, bearer string) result {
	var body io.Reader
	if payload != nil {
		b, _ := json.Marshal(payload)
		body = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, fullURL, body)
	if err != nil {
		panic(err)
	}
	req.Header.Set("Content-Type", "application/json")
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		panic(err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	return result{status: resp.StatusCode, body: string(raw)}
}

func post(path string, payload map[string]any, bearer string, wantStatus int) map[string]any {
	return post2("POST", path, payload, bearer, wantStatus)
}

func post2(method, path string, payload map[string]any, bearer string, wantStatus int) map[string]any {
	res := doRaw(method, base+path, payload, bearer)
	must(res.status == wantStatus, "%s %s: want %d, got %d: %s", method, path, wantStatus, res.status, res.body)
	var envelope struct {
		Data map[string]any `json:"data"`
	}
	if err := json.Unmarshal([]byte(res.body), &envelope); err != nil {
		panic(fmt.Sprintf("%s %s: bad JSON: %v", method, path, err))
	}
	return envelope.Data
}

func postExpectError(path string, payload map[string]any, bearer string, wantStatus int, wantCode string) {
	res := doRaw("POST", base+path, payload, bearer)
	must(res.status == wantStatus && strings.Contains(res.body, wantCode),
		"POST %s: want %d %s, got %d: %s", path, wantStatus, wantCode, res.status, res.body)
}

func must(cond bool, format string, args ...any) {
	if !cond {
		fmt.Printf("FAIL: "+format+"\n", args...)
		os.Exit(1)
	}
}
