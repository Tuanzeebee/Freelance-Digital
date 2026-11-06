package eip712

import (
	"crypto/sha256"
	"errors"
	"math/big"
	"testing"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/google/uuid"
)

// Vectors produced independently with viem 2 (hashTypedData + signTypedData) and
// Anvil dev account #1 (public test key 0x59c6…690d), outside the repo; the
// script is quoted in docs/escrow/CHECKPOINT_LOG.md (P5).
const (
	anvil1          = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
	decisionDigest  = "0x0749a5a70dbaa874758c1d8058c2afddcab6ee5f365897e9cb0f5cabc08f7230"
	decisionSig     = "0xfa6568a9156e7757b68428f2aeb92cb550f38a23fa068f7eaf788c1f17a9097467fc00791d6210053590bacbcac1b40047dd529b46a59c26752bc757f5a6e9021b"
	registrationDig = "0x0e839df4cf8e189b2bf87fd74b2d6213df6734291ee557923803d6d8908a97bd"
	registrationSig = "0x227714c64e1b8b7cbc34a7b696d19243dbeabb228b271aaf25eb758b840e9516049366b31df33d398f6ac443aaad9c273605f704c6914a4610002758e3e5e1a51c"
)

func vectorDecision() Decision {
	n, _ := new(big.Int).SetString("123456789012345678901234567890", 10)
	return Decision{CaseID: uuid.MustParse("01234567-89ab-cdef-0123-456789abcdef"), Action: ActionDecide, Outcome: OutcomeFavorBuyer,
		Amount: big.NewInt(150000), Currency: "VND", EvidenceHash: sha256.Sum256(nil), Nonce: n, Deadline: big.NewInt(1793851200)}
}

func vectorRegistration() Registration {
	return Registration{AccountID: uuid.MustParse("fedcba98-7654-3210-fedc-ba9876543210"), Wallet: common.HexToAddress(anvil1),
		Nonce: big.NewInt(42), Deadline: big.NewInt(1793851200)}
}

func TestDecision_DigestAndSignature_MatchViem(t *testing.T) {
	d := vectorDecision()
	if got := hexutil.Encode(func() []byte { h := d.Digest(); return h[:] }()); got != decisionDigest {
		t.Fatalf("digest %s, viem %s", got, decisionDigest)
	}
	a, err := Recover(d.Digest(), hexutil.MustDecode(decisionSig))
	if err != nil || a != common.HexToAddress(anvil1) {
		t.Fatalf("recovered %s %v", a.Hex(), err)
	}
}

func TestRegistration_DigestAndSignature_MatchViem(t *testing.T) {
	r := vectorRegistration()
	if got := hexutil.Encode(func() []byte { h := r.Digest(); return h[:] }()); got != registrationDig {
		t.Fatalf("digest %s, viem %s", got, registrationDig)
	}
	a, err := Recover(r.Digest(), hexutil.MustDecode(registrationSig))
	if err != nil || a != common.HexToAddress(anvil1) {
		t.Fatalf("recovered %s %v", a.Hex(), err)
	}
}

// Every signed field changes the digest, and a registration signature never
// recovers to its signer as a decision (separate domains).
func TestDigest_EveryFieldAndDomainCounts(t *testing.T) {
	base := vectorDecision().Digest()
	for name, mut := range map[string]func(*Decision){
		"case": func(d *Decision) { d.CaseID = uuid.New() }, "action": func(d *Decision) { d.Action = ActionApprove },
		"outcome": func(d *Decision) { d.Outcome = OutcomeFavorSeller }, "amount": func(d *Decision) { d.Amount = big.NewInt(1) },
		"currency": func(d *Decision) { d.Currency = "USD" }, "evidence": func(d *Decision) { d.EvidenceHash[0] ^= 1 },
		"nonce": func(d *Decision) { d.Nonce = big.NewInt(1) }, "deadline": func(d *Decision) { d.Deadline = big.NewInt(1) },
	} {
		d := vectorDecision()
		mut(&d)
		if d.Digest() == base {
			t.Fatalf("%s does not change the digest", name)
		}
	}
	// the domain binds chain, name and version: Anvil's 31337 or another app's
	// name gives another digest, so a signature made there never verifies here
	saved := DecisionDomain
	for name, dom := range map[string]Domain{"chain 31337": {saved.Name, saved.Version, 31337},
		"name": {"Prova escrow-service", saved.Version, saved.ChainID}, "version": {saved.Name, "2", saved.ChainID}} {
		DecisionDomain = dom
		if vectorDecision().Digest() == base {
			t.Errorf("domain %s does not change the digest", name)
		}
	}
	DecisionDomain = saved
	a, err := Recover(vectorDecision().Digest(), hexutil.MustDecode(registrationSig))
	if err == nil && a == common.HexToAddress(anvil1) {
		t.Fatal("a registration signature recovered its signer for a decision")
	}
}

func TestRecover_BadOrMalleableSignature_Refused(t *testing.T) {
	d := vectorDecision().Digest()
	sig := hexutil.MustDecode(decisionSig)
	if _, err := Recover(d, sig[:64]); !errors.Is(err, ErrBadSignature) {
		t.Fatalf("64 bytes: %v", err)
	}
	// the same signature with s' = n − s and v flipped is mathematically valid: refuse it
	n := crypto.S256().Params().N
	s := new(big.Int).Sub(n, new(big.Int).SetBytes(sig[32:64]))
	high := append(append(append([]byte(nil), sig[:32]...), common.LeftPadBytes(s.Bytes(), 32)...), sig[64]^1)
	if _, err := Recover(d, high); !errors.Is(err, ErrBadSignature) {
		t.Fatalf("high-s: %v", err)
	}
	v01 := append([]byte(nil), sig...)
	v01[64] -= 27
	if a, err := Recover(d, v01); err != nil || a != common.HexToAddress(anvil1) {
		t.Fatalf("v as 0/1: %s %v", a.Hex(), err)
	}
	if Lower(common.HexToAddress(anvil1)) != "0x70997970c51812dc3a010c7d01b50e0d17dc79c8" {
		t.Fatal("Lower")
	}
	td := DecisionTypedData(vectorDecision())
	if td["primaryType"] != "DisputeDecision" || RegistrationTypedData(uuid.New(), common.Address{})["primaryType"] != "ArbiterRegistration" {
		t.Fatal("typed data")
	}
}
