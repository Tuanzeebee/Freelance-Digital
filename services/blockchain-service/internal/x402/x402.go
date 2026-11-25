// Package x402 is Prova's own facilitator for the x402 v2 "exact" scheme on
// EVM (ADR-063 §x402): it checks an EIP-3009 TransferWithAuthorization signed
// by a paying agent and settles it with the relayer key, which pays the gas.
// Testnet USDC on Fuji only; no exchange rate, no VND.
package x402

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum"
	"github.com/ethereum/go-ethereum/accounts/abi"
	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/rpcretry"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/txsend"
)

// Requirements is one x402 v2 PaymentRequirements entry.
type Requirements struct {
	Scheme            string            `json:"scheme"`
	Network           string            `json:"network"`
	Amount            string            `json:"amount"`
	Asset             string            `json:"asset"`
	PayTo             string            `json:"payTo"`
	MaxTimeoutSeconds int               `json:"maxTimeoutSeconds"`
	Extra             map[string]string `json:"extra,omitempty"`
}

// Authorization is the EIP-3009 message; numbers are decimal strings.
type Authorization struct {
	From        string `json:"from"`
	To          string `json:"to"`
	Value       string `json:"value"`
	ValidAfter  string `json:"validAfter"`
	ValidBefore string `json:"validBefore"`
	Nonce       string `json:"nonce"`
}

// Payload is the x402 v2 PaymentPayload sent in PAYMENT-SIGNATURE.
type Payload struct {
	X402Version int             `json:"x402Version"`
	Resource    json.RawMessage `json:"resource,omitempty"`
	Accepted    Requirements    `json:"accepted"`
	Payload     struct {
		Signature     string        `json:"signature"`
		Authorization Authorization `json:"authorization"`
	} `json:"payload"`
}

// Error is a refusal with an x402 reason code (ADR-063 §x402).
type Error struct{ Reason string }

func (e *Error) Error() string { return "x402: " + e.Reason }

func refuse(reason string) error { return &Error{Reason: reason} }

// Config is what this facilitator accepts.
type Config struct {
	ChainID       *big.Int
	USDC, PayTo   common.Address
	Price         *big.Int // atomic units, 6 decimals
	Name, Version string   // the token's EIP-712 domain
}

// Caller reads contract state; ethclient and the simulated backend satisfy it.
type Caller interface {
	CallContract(ctx context.Context, msg ethereum.CallMsg, block *big.Int) ([]byte, error)
}

// settleGas caps transferWithAuthorization (the test token uses ~268k; unused
// gas is not charged).
const settleGas = 300_000

// Service verifies and settles payments.
type Service struct {
	client    Caller
	sender    *txsend.Sender
	chainID   *big.Int
	usdc      common.Address
	payTo     common.Address
	price     *big.Int
	domain    common.Hash
	now       func() time.Time
	retryBase time.Duration
}

var (
	tokenABI = mustABI(`[
	{"name":"balanceOf","type":"function","stateMutability":"view","inputs":[{"name":"a","type":"address"}],"outputs":[{"name":"","type":"uint256"}]},
	{"name":"authorizationState","type":"function","stateMutability":"view","inputs":[{"name":"a","type":"address"},{"name":"n","type":"bytes32"}],"outputs":[{"name":"","type":"bool"}]},
	{"name":"transferWithAuthorization","type":"function","stateMutability":"nonpayable","inputs":[
		{"name":"from","type":"address"},{"name":"to","type":"address"},{"name":"value","type":"uint256"},
		{"name":"validAfter","type":"uint256"},{"name":"validBefore","type":"uint256"},{"name":"nonce","type":"bytes32"},
		{"name":"v","type":"uint8"},{"name":"r","type":"bytes32"},{"name":"s","type":"bytes32"}],"outputs":[]}]`)
	domainTypeHash = crypto.Keccak256Hash([]byte("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"))
	authTypeHash   = crypto.Keccak256Hash([]byte("TransferWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"))
)

func mustABI(s string) abi.ABI {
	a, err := abi.JSON(strings.NewReader(s))
	if err != nil {
		panic(err)
	}
	return a
}

// New builds the facilitator. sender is the relayer that pays settle gas.
func New(client Caller, sender *txsend.Sender, cfg Config) *Service {
	word := func(b []byte) []byte { return common.LeftPadBytes(b, 32) }
	domain := crypto.Keccak256Hash(domainTypeHash[:], crypto.Keccak256([]byte(cfg.Name)), crypto.Keccak256([]byte(cfg.Version)),
		word(cfg.ChainID.Bytes()), word(cfg.USDC[:]))
	return &Service{client: client, sender: sender, chainID: cfg.ChainID, usdc: cfg.USDC, payTo: cfg.PayTo,
		price: cfg.Price, domain: domain, now: time.Now, retryBase: 500 * time.Millisecond}
}

// Network is the CAIP-2 id of the chain, e.g. "eip155:43113".
func (s *Service) Network() string { return fmt.Sprintf("eip155:%s", s.chainID) }

// Requirements is what the gateway puts in accepts[0].
func (s *Service) Requirements() Requirements {
	return Requirements{Scheme: "exact", Network: s.Network(), Amount: s.price.String(), Asset: s.usdc.Hex(),
		PayTo: s.payTo.Hex(), MaxTimeoutSeconds: 60, Extra: map[string]string{"name": "USD Coin", "version": "2"}}
}

// Decode reads a base64 PAYMENT-SIGNATURE header value.
func Decode(header string) (Payload, error) {
	var p Payload
	raw, err := base64.StdEncoding.DecodeString(strings.TrimSpace(header))
	if err != nil || len(raw) == 0 || json.Unmarshal(raw, &p) != nil {
		return Payload{}, refuse("invalid_payload")
	}
	return p, nil
}

type authorization struct {
	from, to                      common.Address
	value, validAfter, validBefor *big.Int
	nonce                         [32]byte
}

func parseAuthorization(a Authorization) (authorization, error) {
	var out authorization
	if !common.IsHexAddress(a.From) || !common.IsHexAddress(a.To) {
		return out, refuse("invalid_payload")
	}
	out.from, out.to = common.HexToAddress(a.From), common.HexToAddress(a.To)
	for _, f := range []struct {
		in  string
		out **big.Int
	}{{a.Value, &out.value}, {a.ValidAfter, &out.validAfter}, {a.ValidBefore, &out.validBefor}} {
		v, ok := new(big.Int).SetString(f.in, 10)
		if !ok || v.Sign() < 0 || v.BitLen() > 256 {
			return out, refuse("invalid_payload")
		}
		*f.out = v
	}
	nonce, err := hexutil.Decode(a.Nonce)
	if err != nil || len(nonce) != 32 {
		return out, refuse("invalid_payload")
	}
	copy(out.nonce[:], nonce)
	return out, nil
}

// digest is the EIP-712 hash the token checks in transferWithAuthorization.
func (s *Service) digest(a authorization) []byte {
	word := func(b []byte) []byte { return common.LeftPadBytes(b, 32) }
	st := crypto.Keccak256(authTypeHash[:], word(a.from[:]), word(a.to[:]), word(a.value.Bytes()),
		word(a.validAfter.Bytes()), word(a.validBefor.Bytes()), a.nonce[:])
	return crypto.Keccak256([]byte{0x19, 0x01}, s.domain[:], st)
}

// check runs every offline rule and returns the parsed authorization and the
// signature with v normalised to 27/28.
func (s *Service) check(p Payload) (authorization, []byte, error) {
	switch {
	case p.X402Version != 2:
		return authorization{}, nil, refuse("invalid_x402_version")
	case p.Accepted.Scheme != "exact":
		return authorization{}, nil, refuse("invalid_scheme")
	case p.Accepted.Network != s.Network():
		return authorization{}, nil, refuse("invalid_network")
	case !common.IsHexAddress(p.Accepted.Asset) || common.HexToAddress(p.Accepted.Asset) != s.usdc:
		return authorization{}, nil, refuse("invalid_payment_requirements")
	}
	a, err := parseAuthorization(p.Payload.Authorization)
	if err != nil {
		return a, nil, err
	}
	now := big.NewInt(s.now().Unix())
	switch {
	case a.to != s.payTo:
		return a, nil, refuse("invalid_exact_evm_payload_recipient_mismatch")
	case a.value.Cmp(s.price) != 0:
		return a, nil, refuse("invalid_exact_evm_payload_authorization_value")
	case a.validAfter.Cmp(now) >= 0: // the token wants block.timestamp > validAfter
		return a, nil, refuse("invalid_exact_evm_payload_authorization_valid_after")
	case a.validBefor.Cmp(new(big.Int).Add(now, big.NewInt(6))) <= 0: // leave a few seconds to mine
		return a, nil, refuse("invalid_exact_evm_payload_authorization_valid_before")
	}
	sig, err := hexutil.Decode(p.Payload.Signature)
	if err != nil || len(sig) != 65 {
		return a, nil, refuse("invalid_exact_evm_payload_signature")
	}
	if sig[64] < 27 {
		sig[64] += 27
	}
	rec := append([]byte(nil), sig...)
	rec[64] -= 27
	pub, err := crypto.SigToPub(s.digest(a), rec)
	if err != nil || crypto.PubkeyToAddress(*pub) != a.from {
		return a, nil, refuse("invalid_exact_evm_payload_signature")
	}
	return a, sig, nil
}

func (s *Service) call(ctx context.Context, method string, args ...any) ([]any, error) {
	data, err := tokenABI.Pack(method, args...)
	if err != nil {
		return nil, fmt.Errorf("x402.call: pack %s: %w", method, err)
	}
	out, err := rpcretry.Do(ctx, s.retryBase, func() ([]byte, error) {
		return s.client.CallContract(ctx, ethereum.CallMsg{To: &s.usdc, Data: data}, nil)
	})
	if err != nil {
		return nil, fmt.Errorf("x402.call: %s: %w", method, err)
	}
	vals, err := tokenABI.Unpack(method, out)
	if err != nil || len(vals) != 1 {
		return nil, fmt.Errorf("x402.call: unpack %s: %w", method, err)
	}
	return vals, nil
}

func (s *Service) verify(ctx context.Context, p Payload) (authorization, []byte, error) {
	a, sig, err := s.check(p)
	if err != nil {
		return a, nil, err
	}
	bal, err := s.call(ctx, "balanceOf", a.from)
	if err != nil {
		return a, nil, fmt.Errorf("x402.Verify: %w", err)
	}
	if bal[0].(*big.Int).Cmp(a.value) < 0 {
		return a, nil, refuse("insufficient_funds")
	}
	used, err := s.call(ctx, "authorizationState", a.from, a.nonce)
	if err != nil {
		return a, nil, fmt.Errorf("x402.Verify: %w", err)
	}
	if used[0].(bool) {
		return a, nil, refuse("nonce_used")
	}
	return a, sig, nil
}

// Verify checks a payment without moving funds and returns the payer.
func (s *Service) Verify(ctx context.Context, p Payload) (common.Address, error) {
	a, _, err := s.verify(ctx, p)
	return a.from, err
}

// Settle verifies again, then sends transferWithAuthorization from the
// relayer and returns once the receipt has status 1.
func (s *Service) Settle(ctx context.Context, p Payload) (common.Hash, common.Address, error) {
	a, sig, err := s.verify(ctx, p)
	if err != nil {
		return common.Hash{}, a.from, err
	}
	var r, sv [32]byte
	copy(r[:], sig[:32])
	copy(sv[:], sig[32:64])
	data, err := tokenABI.Pack("transferWithAuthorization", a.from, a.to, a.value, a.validAfter, a.validBefor, a.nonce, sig[64], r, sv)
	if err != nil {
		return common.Hash{}, a.from, fmt.Errorf("x402.Settle: pack: %w", err)
	}
	tx, _, err := s.sender.Send(ctx, s.usdc, big.NewInt(0), data, settleGas)
	if errors.Is(err, txsend.ErrReverted) {
		return tx.Hash(), a.from, refuse("settle_reverted") // e.g. the same nonce settled concurrently
	}
	if err != nil {
		return common.Hash{}, a.from, fmt.Errorf("x402.Settle: %w", err)
	}
	return tx.Hash(), a.from, nil
}
