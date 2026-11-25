package x402

import (
	"context"
	"crypto/ecdsa"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math/big"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/accounts/abi/bind"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient/simulated"
	"github.com/ethereum/go-ethereum/params"
	"github.com/gofiber/fiber/v2"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/txsend"
)

const price = 10000 // 0.01 USDC

type fixture struct {
	t        *testing.T
	backend  *simulated.Backend
	commitMu sync.Mutex
	svc      *Service
	token    *bind.BoundContract
	usdc     common.Address
	payTo    common.Address
	agentKey *ecdsa.PrivateKey
	agent    common.Address
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	gen := func() *ecdsa.PrivateKey { k, _ := crypto.GenerateKey(); return k }
	deployer, relayer, agentKey, payToKey := gen(), gen(), gen(), gen()
	addr := func(k *ecdsa.PrivateKey) common.Address { return crypto.PubkeyToAddress(k.PublicKey) }
	eth := new(big.Int).Mul(big.NewInt(10), big.NewInt(params.Ether))
	backend := simulated.NewBackend(types.GenesisAlloc{addr(deployer): {Balance: eth}, addr(relayer): {Balance: eth}})
	t.Cleanup(func() { backend.Close() })
	client := backend.Client()
	chainID, err := client.ChainID(context.Background())
	if err != nil {
		t.Fatal(err)
	}

	rawABI, err := os.ReadFile("testdata/MockUSDC3009.abi.json")
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := abi.JSON(strings.NewReader(string(rawABI)))
	if err != nil {
		t.Fatal(err)
	}
	bin, err := os.ReadFile("testdata/MockUSDC3009.bin")
	if err != nil {
		t.Fatal(err)
	}
	opts, _ := bind.NewKeyedTransactorWithChainID(deployer, chainID)
	opts.GasLimit = 3_000_000
	usdc, _, token, err := bind.DeployContract(opts, parsed, common.FromHex(strings.TrimSpace(string(bin))), client,
		addr(agentKey), big.NewInt(1_000_000)) // 1 USDC
	if err != nil {
		t.Fatal(err)
	}
	backend.Commit()

	sender, err := txsend.New(client, hexutil.Encode(crypto.FromECDSA(relayer)), chainID, 1)
	if err != nil {
		t.Fatal(err)
	}
	sender.PollInterval, sender.TxTimeout, sender.RetryBase = 5*time.Millisecond, 5*time.Second, time.Millisecond
	svc := New(client, sender, Config{ChainID: chainID, USDC: usdc, PayTo: addr(payToKey), Price: big.NewInt(price),
		Name: "USD Coin", Version: "2"})
	svc.retryBase = time.Millisecond
	return &fixture{t: t, backend: backend, svc: svc, token: token, usdc: usdc, payTo: addr(payToKey),
		agentKey: agentKey, agent: addr(agentKey)}
}

// mine commits blocks until the test ends, so settle receipts arrive.
func (f *fixture) mine() {
	stop, done := make(chan struct{}), make(chan struct{})
	go func() {
		defer close(done)
		for {
			select {
			case <-stop:
				return
			case <-time.After(3 * time.Millisecond):
				f.commitMu.Lock()
				f.backend.Commit()
				f.commitMu.Unlock()
			}
		}
	}()
	f.t.Cleanup(func() { close(stop); <-done })
}

func (f *fixture) balance(a common.Address) *big.Int {
	var out []any
	if err := f.token.Call(&bind.CallOpts{}, &out, "balanceOf", a); err != nil {
		f.t.Fatal(err)
	}
	return out[0].(*big.Int)
}

// payment builds a payload the way an agent does (viem signTypedData: v = 27/28).
func (f *fixture) payment(mutate func(*Payload)) Payload {
	f.t.Helper()
	now := time.Now().Unix()
	nonce := make([]byte, 32)
	copy(nonce, crypto.Keccak256([]byte(fmt.Sprint(time.Now().UnixNano()))))
	p := Payload{X402Version: 2, Accepted: f.svc.Requirements()}
	p.Payload.Authorization = Authorization{From: f.agent.Hex(), To: f.payTo.Hex(), Value: fmt.Sprint(price),
		ValidAfter: fmt.Sprint(now - 60), ValidBefore: fmt.Sprint(now + 600), Nonce: hexutil.Encode(nonce)}
	if mutate != nil {
		mutate(&p)
	}
	f.sign(&p)
	return p
}

func (f *fixture) sign(p *Payload) {
	f.t.Helper()
	a, err := parseAuthorization(p.Payload.Authorization)
	if err != nil {
		f.t.Fatal(err)
	}
	sig, err := crypto.Sign(f.svc.digest(a), f.agentKey)
	if err != nil {
		f.t.Fatal(err)
	}
	sig[64] += 27
	p.Payload.Signature = hexutil.Encode(sig)
}

func reason(err error) string {
	var e *Error
	if errors.As(err, &e) {
		return e.Reason
	}
	return ""
}

func TestVerify_ValidAuthorization_ReturnsPayer(t *testing.T) {
	f := newFixture(t)
	payer, err := f.svc.Verify(context.Background(), f.payment(nil))
	if err != nil {
		t.Fatalf("verify: %v", err)
	}
	if payer != f.agent {
		t.Fatalf("payer = %s, want %s", payer, f.agent)
	}
}

func TestVerify_InvalidPayloads_ReturnReason(t *testing.T) {
	f := newFixture(t)
	now := time.Now().Unix()
	other, _ := crypto.GenerateKey()
	cases := []struct {
		name   string
		mutate func(*Payload)
		want   string
	}{
		{"WrongVersion", func(p *Payload) { p.X402Version = 1 }, "invalid_x402_version"},
		{"WrongScheme", func(p *Payload) { p.Accepted.Scheme = "upto" }, "invalid_scheme"},
		{"WrongChain", func(p *Payload) { p.Accepted.Network = "eip155:43114" }, "invalid_network"},
		{"WrongAsset", func(p *Payload) { p.Accepted.Asset = f.payTo.Hex() }, "invalid_payment_requirements"},
		{"WrongPayTo", func(p *Payload) { p.Payload.Authorization.To = f.agent.Hex() }, "invalid_exact_evm_payload_recipient_mismatch"},
		{"AmountBelowPrice", func(p *Payload) { p.Payload.Authorization.Value = "9999" }, "invalid_exact_evm_payload_authorization_value"},
		{"NotYetValid", func(p *Payload) { p.Payload.Authorization.ValidAfter = fmt.Sprint(now + 60) }, "invalid_exact_evm_payload_authorization_valid_after"},
		{"Expired", func(p *Payload) { p.Payload.Authorization.ValidBefore = fmt.Sprint(now - 1) }, "invalid_exact_evm_payload_authorization_valid_before"},
		{"SignedByOther", func(p *Payload) { p.Payload.Authorization.From = crypto.PubkeyToAddress(other.PublicKey).Hex() }, "invalid_exact_evm_payload_signature"},
		{"InsufficientFunds", nil, "insufficient_funds"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			var p Payload
			if c.name == "InsufficientFunds" {
				p = f.payment(func(p *Payload) { p.Payload.Authorization.Value = "2000000" })
				f.svc.price = big.NewInt(2_000_000)
				defer func() { f.svc.price = big.NewInt(price) }()
			} else {
				p = f.payment(c.mutate)
			}
			if _, err := f.svc.Verify(context.Background(), p); reason(err) != c.want {
				t.Fatalf("err = %v, want reason %s", err, c.want)
			}
		})
	}
}

func TestVerify_TamperedAfterSigning_ReturnsSignatureError(t *testing.T) {
	f := newFixture(t)
	p := f.payment(nil)
	p.Payload.Authorization.ValidBefore = fmt.Sprint(time.Now().Unix() + 3000)
	if _, err := f.svc.Verify(context.Background(), p); reason(err) != "invalid_exact_evm_payload_signature" {
		t.Fatalf("err = %v", err)
	}
}

func TestDecode_Malformed_ReturnsInvalidPayload(t *testing.T) {
	for _, in := range []string{"", "not base64!", base64.StdEncoding.EncodeToString([]byte("{"))} {
		if _, err := Decode(in); reason(err) != "invalid_payload" {
			t.Fatalf("Decode(%q) err = %v", in, err)
		}
	}
}

func TestSettle_Valid_TransfersAndReturnsTx(t *testing.T) {
	f := newFixture(t)
	f.mine()
	tx, payer, err := f.svc.Settle(context.Background(), f.payment(nil))
	if err != nil {
		t.Fatalf("settle: %v", err)
	}
	if payer != f.agent || tx == (common.Hash{}) {
		t.Fatalf("payer %s tx %s", payer, tx)
	}
	if got := f.balance(f.payTo); got.Int64() != price {
		t.Fatalf("payTo balance = %s, want %d", got, price)
	}
}

func TestSettle_ReplaySameNonce_ReturnsNonceUsed(t *testing.T) {
	f := newFixture(t)
	f.mine()
	p := f.payment(nil)
	if _, _, err := f.svc.Settle(context.Background(), p); err != nil {
		t.Fatalf("first settle: %v", err)
	}
	if _, _, err := f.svc.Settle(context.Background(), p); reason(err) != "nonce_used" {
		t.Fatalf("replay err = %v, want nonce_used", err)
	}
	if got := f.balance(f.payTo); got.Int64() != price {
		t.Fatalf("payTo balance = %s, want one payment", got)
	}
}

func post(t *testing.T, app *fiber.App, path, payment string) (int, map[string]any) {
	t.Helper()
	body, _ := json.Marshal(map[string]string{"payment": payment})
	req := httptest.NewRequest("POST", path, strings.NewReader(string(body)))
	req.Header.Set("Content-Type", "application/json")
	resp, err := app.Test(req, 10_000)
	if err != nil {
		t.Fatal(err)
	}
	raw, _ := io.ReadAll(resp.Body)
	var out map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		t.Fatalf("body %s: %v", raw, err)
	}
	return resp.StatusCode, out
}

func encode(p Payload) string {
	b, _ := json.Marshal(p)
	return base64.StdEncoding.EncodeToString(b)
}

func TestHTTP_VerifyAndSettle_EnvelopeAndStatus(t *testing.T) {
	f := newFixture(t)
	f.mine()
	app := fiber.New()
	f.svc.Mount(app)
	p := encode(f.payment(nil))

	status, out := post(t, app, "/x402/verify", p)
	if status != 200 || out["success"] != true {
		t.Fatalf("verify %d %v", status, out)
	}
	if out["data"].(map[string]any)["payer"] != f.agent.Hex() {
		t.Fatalf("verify data %v", out["data"])
	}
	status, out = post(t, app, "/x402/settle", p)
	if status != 200 || out["data"].(map[string]any)["transaction"] == "" {
		t.Fatalf("settle %d %v", status, out)
	}
	if out["data"].(map[string]any)["network"] != f.svc.Requirements().Network {
		t.Fatalf("settle network %v", out["data"])
	}
	status, out = post(t, app, "/x402/settle", p)
	if status != 402 || out["error"].(map[string]any)["code"] != "nonce_used" {
		t.Fatalf("replay %d %v", status, out)
	}
	if out["meta"].(map[string]any)["request_id"] == "" {
		t.Fatalf("missing meta %v", out)
	}
	status, out = post(t, app, "/x402/verify", "garbage")
	if status != 402 || out["error"].(map[string]any)["code"] != "invalid_payload" {
		t.Fatalf("garbage %d %v", status, out)
	}
}
