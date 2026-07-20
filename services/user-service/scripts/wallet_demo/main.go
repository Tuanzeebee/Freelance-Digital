// CHECKPOINT 3 demo — drives the SIWE wallet-auth flow end-to-end against a
// running user-service, signing exactly like MetaMask's personal_sign but
// with Hardhat's public dev keys (never real funds on these).
//
//	docker compose up -d postgres redis rabbitmq mailhog user-service
//	go run ./scripts/wallet_demo
//
// For the manual MetaMask-on-Fuji demo, point the web app at
// POST /auth/wallet/nonce and sign the returned message in the wallet.
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"

	"github.com/ethereum/go-ethereum/accounts"
	"github.com/ethereum/go-ethereum/common/hexutil"
	ethcrypto "github.com/ethereum/go-ethereum/crypto"
)

const (
	key1  = "ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
	addr1 = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
	key2  = "59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
	addr2 = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
)

var base = func() string {
	if v := os.Getenv("BASE"); v != "" {
		return v
	}
	return "http://localhost:8081/api/v1"
}()

func main() {
	fmt.Println("== 1. Login nonce for", addr1)
	msg := post("/auth/wallet/nonce", map[string]any{"address": addr1, "chainId": 43113}, "", 200)["message"].(string)
	fmt.Println("   SIWE message issued (", len(msg), "bytes )")

	fmt.Println("== 2. Sign + verify → auto-register (D2 pending_profile)")
	out := post("/auth/wallet/verify", map[string]any{"message": msg, "signature": sign(msg, key1)}, "", 200)
	account := out["account"].(map[string]any)
	access := out["access_token"].(string)
	must(account["status"] == "pending_profile", "status must be pending_profile, got %v", account["status"])
	fmt.Println("   account", account["id"], "status", account["status"], "— token pair received")

	fmt.Println("== 3. Replay same message → expect 401 SIWE_NONCE_INVALID")
	postExpectError("/auth/wallet/verify", map[string]any{"message": msg, "signature": sign(msg, key1)}, "", 401, "SIWE_NONCE_INVALID")

	fmt.Println("== 4. Nonce with unsupported chain → expect 400")
	postExpectError("/auth/wallet/nonce", map[string]any{"address": addr1, "chainId": 1}, "", 400, "SIWE_CHAIN_UNSUPPORTED")

	fmt.Println("== 5. Garbage signature must NOT crash the service → 401")
	msg2 := post("/auth/wallet/nonce", map[string]any{"address": addr1, "chainId": 43113}, "", 200)["message"].(string)
	postExpectError("/auth/wallet/verify", map[string]any{"message": msg2, "signature": "0xdeadbeef"}, "", 401, "SIWE_BAD_SIGNATURE")

	fmt.Println("== 6. Link second wallet", addr2, "(Resources-bound nonce)")
	linkMsg := post("/auth/wallets/nonce", map[string]any{"address": addr2, "chainId": 43113}, access, 200)["message"].(string)
	must(strings.Contains(linkMsg, "fdasmart:link-wallet:"), "link message must carry the account binding")
	post("/auth/wallets", map[string]any{"message": linkMsg, "signature": sign(linkMsg, key2), "label": "hot wallet"}, access, 201)

	fmt.Println("== 7. List wallets → expect 2")
	wallets := post2("GET", "/auth/wallets", nil, access, 200)["wallets"].([]any)
	must(len(wallets) == 2, "want 2 wallets, got %d", len(wallets))
	var secondID string
	for _, w := range wallets {
		if !w.(map[string]any)["is_primary"].(bool) {
			secondID = w.(map[string]any)["id"].(string)
		}
	}

	fmt.Println("== 8. Login nonce must NOT be usable for linking → 401 nonce invalid")
	loginMsg := post("/auth/wallet/nonce", map[string]any{"address": addr2, "chainId": 43113}, "", 200)["message"].(string)
	postExpectError("/auth/wallets", map[string]any{"message": loginMsg, "signature": sign(loginMsg, key2)}, access, 401, "SIWE_NONCE_INVALID")

	fmt.Println("== 9. Unlink secondary wallet → OK; unlink LAST wallet → 400 WALLET_LAST_CREDENTIAL")
	post2("DELETE", "/auth/wallets/"+secondID, nil, access, 200)
	remaining := post2("GET", "/auth/wallets", nil, access, 200)["wallets"].([]any)
	must(len(remaining) == 1, "want 1 wallet left, got %d", len(remaining))
	lastID := remaining[0].(map[string]any)["id"].(string)
	res := do("DELETE", "/auth/wallets/"+lastID, nil, access)
	must(res.status == 400 && strings.Contains(res.body, "WALLET_LAST_CREDENTIAL"),
		"want 400 WALLET_LAST_CREDENTIAL, got %d %s", res.status, res.body)

	fmt.Println("\nALL WALLET CHECKS PASSED ✔")
}

// ---- helpers ----

func sign(message, privKeyHex string) string {
	priv, err := ethcrypto.HexToECDSA(privKeyHex)
	if err != nil {
		panic(err)
	}
	sig, err := ethcrypto.Sign(accounts.TextHash([]byte(message)), priv)
	if err != nil {
		panic(err)
	}
	sig[64] += 27
	return hexutil.Encode(sig)
}

type result struct {
	status int
	body   string
}

func do(method, path string, payload map[string]any, bearer string) result {
	var body io.Reader
	if payload != nil {
		b, _ := json.Marshal(payload)
		body = bytes.NewReader(b)
	}
	req, err := http.NewRequest(method, base+path, body)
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
	res := do(method, path, payload, bearer)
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
	res := do("POST", path, payload, bearer)
	must(res.status == wantStatus && strings.Contains(res.body, wantCode),
		"POST %s: want %d %s, got %d: %s", path, wantStatus, wantCode, res.status, res.body)
}

func must(cond bool, format string, args ...any) {
	if !cond {
		fmt.Printf("FAIL: "+format+"\n", args...)
		os.Exit(1)
	}
}
