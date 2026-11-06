// Package eip712 hashes and verifies the two fixed EIP-712 structs of
// dispute-service (ADR-038 D7, docs/escrow/01_DESIGN.md §6): a staff
// DisputeDecision and an ArbiterRegistration. The structs are fixed, so they
// are encoded by hand (no dynamic typed-data parser); only go-ethereum's
// crypto package is used. Test vectors come from viem (eip712_test.go).
package eip712

import (
	"errors"
	"math/big"
	"strings"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/math"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/google/uuid"
)

// Domain is an EIP712Domain(string name,string version,uint256 chainId,bytes32 salt).
// There is no contract, so the name stands in for verifyingContract; each
// struct has its own domain, so a signature of one is never valid as the other.
// The salt is per environment (APP_ENV): a signature made on a local/Anvil
// stack never verifies on staging, even on the same chain id.
type Domain struct {
	Name, Version string
	ChainID       int64
	Salt          [32]byte
}

// Domains are the two signing domains of one deployment.
type Domains struct{ Decision, Registration Domain }

// EnvSalt is the domain salt of an environment: keccak256("prova:" + env).
func EnvSalt(env string) [32]byte {
	var s [32]byte
	copy(s[:], crypto.Keccak256([]byte("prova:"+env)))
	return s
}

// NewDomains builds the domains for chainID (config, ADR-011: Fuji 43113) and env (APP_ENV).
func NewDomains(chainID int64, env string) Domains {
	salt := EnvSalt(env)
	return Domains{
		Decision:     Domain{Name: "Prova dispute-service", Version: "1", ChainID: chainID, Salt: salt},
		Registration: Domain{Name: "Prova arbiter-registration", Version: "1", ChainID: chainID, Salt: salt},
	}
}

var (
	domainType       = crypto.Keccak256([]byte("EIP712Domain(string name,string version,uint256 chainId,bytes32 salt)"))
	decisionType     = crypto.Keccak256([]byte("DisputeDecision(bytes32 caseId,uint8 action,uint8 outcome,uint256 amount,string currency,bytes32 evidenceHash,uint256 nonce,uint256 deadline)"))
	registrationType = crypto.Keccak256([]byte("ArbiterRegistration(bytes32 accountId,address wallet,uint256 nonce,uint256 deadline)"))
)

// Decision actions and outcomes as signed.
const (
	ActionDecide       uint8 = 1
	ActionApprove      uint8 = 2 // four-eyes second approver
	ActionAppealDecide uint8 = 3
	OutcomeFavorBuyer  uint8 = 1
	OutcomeFavorSeller uint8 = 2
)

// Decision is a staff ruling as signed.
type Decision struct {
	CaseID       uuid.UUID
	Action       uint8
	Outcome      uint8
	Amount       *big.Int // smallest unit (VND: đồng); what goes to the buyer
	Currency     string
	EvidenceHash [32]byte
	Nonce        *big.Int
	Deadline     *big.Int // unix seconds
}

// Registration proves a staff member holds the wallet they register.
type Registration struct {
	AccountID uuid.UUID
	Wallet    common.Address
	Nonce     *big.Int
	Deadline  *big.Int
}

func word(b []byte) []byte { return common.LeftPadBytes(b, 32) }

func u256(v *big.Int) []byte { return math.U256Bytes(new(big.Int).Set(v)) }

// UUIDWord is a UUID as bytes32: its 16 bytes left-padded with zeros.
func UUIDWord(id uuid.UUID) []byte { return word(id[:]) }

func (d Domain) separator() []byte {
	return crypto.Keccak256(domainType, crypto.Keccak256([]byte(d.Name)), crypto.Keccak256([]byte(d.Version)),
		word(big.NewInt(d.ChainID).Bytes()), d.Salt[:])
}

func digest(d Domain, structHash []byte) [32]byte {
	var out [32]byte
	copy(out[:], crypto.Keccak256([]byte{0x19, 0x01}, d.separator(), structHash))
	return out
}

// Digest is the EIP-712 hash a wallet signs for a decision in domain d.
func (x Decision) Digest(d Domain) [32]byte {
	return digest(d, crypto.Keccak256(decisionType, UUIDWord(x.CaseID), word([]byte{x.Action}),
		word([]byte{x.Outcome}), u256(x.Amount), crypto.Keccak256([]byte(x.Currency)), x.EvidenceHash[:],
		u256(x.Nonce), u256(x.Deadline)))
}

// Digest is the EIP-712 hash a wallet signs to register as an arbiter in domain d.
func (x Registration) Digest(d Domain) [32]byte {
	return digest(d, crypto.Keccak256(registrationType, UUIDWord(x.AccountID), word(x.Wallet.Bytes()),
		u256(x.Nonce), u256(x.Deadline)))
}

// ErrBadSignature: not a 65-byte secp256k1 signature with a low s, or no key recovers.
var ErrBadSignature = errors.New("eip712: bad signature")

// Recover returns the address that signed digest. v may be 27/28 or 0/1;
// high-s signatures are refused (no second valid signature for one message).
func Recover(d [32]byte, sig []byte) (common.Address, error) {
	if len(sig) != 65 {
		return common.Address{}, ErrBadSignature
	}
	s := append([]byte(nil), sig...)
	if s[64] >= 27 {
		s[64] -= 27
	}
	r, sv := new(big.Int).SetBytes(s[:32]), new(big.Int).SetBytes(s[32:64])
	if !crypto.ValidateSignatureValues(s[64], r, sv, true) {
		return common.Address{}, ErrBadSignature
	}
	pub, err := crypto.SigToPub(d[:], s)
	if err != nil {
		return common.Address{}, ErrBadSignature
	}
	return crypto.PubkeyToAddress(*pub), nil
}

// Lower is an address in the form the DB stores (0x + 40 lowercase hex).
func Lower(a common.Address) string { return strings.ToLower(a.Hex()) }

// --- typed data for clients (wagmi useSignTypedData)

func domainJSON(d Domain) map[string]any {
	return map[string]any{"name": d.Name, "version": d.Version, "chainId": d.ChainID, "salt": "0x" + common.Bytes2Hex(d.Salt[:])}
}

// DecisionTypedData is what a staff wallet signs, minus nonce and deadline
// (the client picks a random 128-bit nonce and a deadline ≤ 15 minutes away).
func DecisionTypedData(d Domain, x Decision) map[string]any {
	return map[string]any{
		"domain": domainJSON(d),
		"types": map[string]any{"DisputeDecision": []map[string]string{
			{"name": "caseId", "type": "bytes32"}, {"name": "action", "type": "uint8"}, {"name": "outcome", "type": "uint8"},
			{"name": "amount", "type": "uint256"}, {"name": "currency", "type": "string"}, {"name": "evidenceHash", "type": "bytes32"},
			{"name": "nonce", "type": "uint256"}, {"name": "deadline", "type": "uint256"}}},
		"primaryType": "DisputeDecision",
		"message": map[string]any{"caseId": "0x" + common.Bytes2Hex(UUIDWord(x.CaseID)), "action": x.Action, "outcome": x.Outcome,
			"amount": x.Amount.String(), "currency": x.Currency, "evidenceHash": "0x" + common.Bytes2Hex(x.EvidenceHash[:])},
	}
}

// RegistrationTypedData is what a staff wallet signs to register, minus nonce and deadline.
func RegistrationTypedData(d Domain, account uuid.UUID, wallet common.Address) map[string]any {
	return map[string]any{
		"domain": domainJSON(d),
		"types": map[string]any{"ArbiterRegistration": []map[string]string{
			{"name": "accountId", "type": "bytes32"}, {"name": "wallet", "type": "address"},
			{"name": "nonce", "type": "uint256"}, {"name": "deadline", "type": "uint256"}}},
		"primaryType": "ArbiterRegistration",
		"message":     map[string]any{"accountId": "0x" + common.Bytes2Hex(UUIDWord(account)), "wallet": wallet.Hex()},
	}
}
