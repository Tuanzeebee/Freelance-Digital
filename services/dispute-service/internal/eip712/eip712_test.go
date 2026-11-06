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
// Anvil dev account #1 (public test key 0x59c6…690d), outside the repo, for
// chain 43113 and the "test" environment salt; the script is quoted in
// docs/escrow/CHECKPOINT_LOG.md (P5 script; P6 adds the salt).
const (
	anvil1          = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
	testSalt        = "0x1b2d0b1e1e1f92535058c26c3a6dd7a699ab7341a7e919be2e81711d0760722a" // keccak256("prova:test")
	decisionDigest  = "0x196d95c50f1f382b472a40bfff7c018a34172641d7b8ab7eab22421511510aa8"
	decisionSig     = "0x55ecb6be60bdafc27a867b0ea1454bc38f0a525a4741ac8b528c441cc23dd9b9096ebdb71e7002faba441c2c13581737afa4c006c8431b9a95761dfbcf3bbfbd1b"
	registrationDig = "0x29a2bfa1f92992d4219c2b4fc001cfb46ac71da8e6b0fc8b6e5599f5882535d6"
	registrationSig = "0xe8e29754ee36d5c47209c737239703b43bd4a60248dc748cd42c4f3a37ee99dc6fecda91b1cae2ad1f2a530136a8834d54c437d619fa355abd04854e249e28031b"
)

var doms = NewDomains(43113, "test")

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
	if got := hexutil.Encode(func() []byte { h := d.Digest(doms.Decision); return h[:] }()); got != decisionDigest {
		t.Fatalf("digest %s, viem %s", got, decisionDigest)
	}
	a, err := Recover(d.Digest(doms.Decision), hexutil.MustDecode(decisionSig))
	if err != nil || a != common.HexToAddress(anvil1) {
		t.Fatalf("recovered %s %v", a.Hex(), err)
	}
}

func TestRegistration_DigestAndSignature_MatchViem(t *testing.T) {
	r := vectorRegistration()
	if got := hexutil.Encode(func() []byte { h := r.Digest(doms.Registration); return h[:] }()); got != registrationDig {
		t.Fatalf("digest %s, viem %s", got, registrationDig)
	}
	a, err := Recover(r.Digest(doms.Registration), hexutil.MustDecode(registrationSig))
	if err != nil || a != common.HexToAddress(anvil1) {
		t.Fatalf("recovered %s %v", a.Hex(), err)
	}
}

// Every signed field changes the digest, and a registration signature never
// recovers to its signer as a decision (separate domains).
func TestDigest_EveryFieldAndDomainCounts(t *testing.T) {
	base := vectorDecision().Digest(doms.Decision)
	for name, mut := range map[string]func(*Decision){
		"case": func(d *Decision) { d.CaseID = uuid.New() }, "action": func(d *Decision) { d.Action = ActionApprove },
		"outcome": func(d *Decision) { d.Outcome = OutcomeFavorSeller }, "amount": func(d *Decision) { d.Amount = big.NewInt(1) },
		"currency": func(d *Decision) { d.Currency = "USD" }, "evidence": func(d *Decision) { d.EvidenceHash[0] ^= 1 },
		"nonce": func(d *Decision) { d.Nonce = big.NewInt(1) }, "deadline": func(d *Decision) { d.Deadline = big.NewInt(1) },
	} {
		d := vectorDecision()
		mut(&d)
		if d.Digest(doms.Decision) == base {
			t.Fatalf("%s does not change the digest", name)
		}
	}
	// the domain binds chain, name, version and the environment salt: Anvil's
	// 31337, another app's name or another APP_ENV gives another digest, so a
	// signature made there never verifies here
	d := doms.Decision
	for name, dom := range map[string]Domain{"chain 31337": {d.Name, d.Version, 31337, d.Salt},
		"name": {"Prova escrow-service", d.Version, d.ChainID, d.Salt}, "version": {d.Name, "2", d.ChainID, d.Salt},
		"salt of staging": NewDomains(43113, "staging").Decision, "salt of development": NewDomains(43113, "development").Decision} {
		if vectorDecision().Digest(dom) == base {
			t.Errorf("domain %s does not change the digest", name)
		}
	}
	if hexutil.Encode(doms.Decision.Salt[:]) != testSalt || doms.Registration.Salt != doms.Decision.Salt {
		t.Fatal("salt is keccak256(\"prova:\" + env), shared by both domains of an environment")
	}
	a, err := Recover(vectorDecision().Digest(doms.Decision), hexutil.MustDecode(registrationSig))
	if err == nil && a == common.HexToAddress(anvil1) {
		t.Fatal("a registration signature recovered its signer for a decision")
	}
}

func TestRecover_BadOrMalleableSignature_Refused(t *testing.T) {
	d := vectorDecision().Digest(doms.Decision)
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
	td := DecisionTypedData(doms.Decision, vectorDecision())
	if td["primaryType"] != "DisputeDecision" || RegistrationTypedData(doms.Registration, uuid.New(), common.Address{})["primaryType"] != "ArbiterRegistration" {
		t.Fatal("typed data")
	}
	if dj := td["domain"].(map[string]any); dj["chainId"] != int64(43113) || dj["salt"] != testSalt {
		t.Fatalf("typed data domain carries chain id and salt: %v", dj)
	}
}
