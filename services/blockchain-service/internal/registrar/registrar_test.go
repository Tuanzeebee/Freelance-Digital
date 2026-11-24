package registrar

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"math/big"
	"os"
	"strings"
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
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/contract"
	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/wallet"
)

// chainFixture deploys the real AssetRegistry bytecode (hardhat artifact) on
// an in-process chain: registrar = deployer (REGISTRAR_ROLE), sellers are
// plain funded accounts, so every register() below goes through the EIP-712
// attestation path exactly as MetaMask would.
type chainFixture struct {
	t         *testing.T
	backend   *simulated.Backend
	client    simulated.Client
	registrar *Registrar
	registry  *contract.Registry
	bound     *bind.BoundContract
	chainID   *big.Int
	sellerA   *ecdsa.PrivateKey
	sellerB   *ecdsa.PrivateKey
}

func newChain(t *testing.T) *chainFixture {
	t.Helper()
	regKey, _ := crypto.GenerateKey()
	a, _ := crypto.GenerateKey()
	b, _ := crypto.GenerateKey()
	fund := new(big.Int).Mul(big.NewInt(100), big.NewInt(params.Ether))
	alloc := types.GenesisAlloc{}
	for _, k := range []*ecdsa.PrivateKey{regKey, a, b} {
		alloc[crypto.PubkeyToAddress(k.PublicKey)] = types.Account{Balance: fund}
	}
	backend := simulated.NewBackend(alloc)
	t.Cleanup(func() { backend.Close() })
	client := backend.Client()
	chainID, err := client.ChainID(context.Background())
	if err != nil {
		t.Fatal(err)
	}

	raw, err := os.ReadFile("../contract/testdata/AssetRegistry.bin")
	if err != nil {
		t.Fatal(err)
	}
	abiRaw, _ := os.ReadFile("../contract/AssetRegistry.abi.json")
	parsed, err := abi.JSON(strings.NewReader(string(abiRaw)))
	if err != nil {
		t.Fatal(err)
	}
	opts, _ := bind.NewKeyedTransactorWithChainID(regKey, chainID)
	// Fixed gas: the simulated backend estimates on the pending block with
	// pre-merge rules and rejects PUSH0 (solc ≥0.8.20 targets Shanghai).
	// v3 (ERC-721) init code is ~24 KB: a 5M limit silently left no code at addr.
	opts.GasLimit = 8_000_000
	addr, _, bound, err := bind.DeployContract(opts, parsed, common.FromHex(strings.TrimSpace(string(raw))), client, opts.From)
	if err != nil {
		t.Fatal(err)
	}
	backend.Commit()

	registry, err := contract.New(client, addr)
	if err != nil {
		t.Fatal(err)
	}
	w, err := wallet.New(hexutil.Encode(crypto.FromECDSA(regKey)))
	if err != nil {
		t.Fatal(err)
	}
	reg := New(registry, w, chainID)
	reg.PollInterval = 10 * time.Millisecond
	reg.TxTimeout = 200 * time.Millisecond
	return &chainFixture{t: t, backend: backend, client: client, registrar: reg, registry: registry,
		bound: bound, chainID: chainID, sellerA: a, sellerB: b}
}

func addr(k *ecdsa.PrivateKey) common.Address { return crypto.PubkeyToAddress(k.PublicKey) }

func contentHash(seed string) string {
	h := crypto.Keccak256([]byte(seed))
	return hexutil.Encode(h)[2:]
}

func (f *chainFixture) issue(owner *ecdsa.PrivateKey, hash string) *AttestationIssued {
	f.t.Helper()
	att, err := f.registrar.Issue(AttestationRequested{AssetID: uuid.NewString(), SellerWallet: addr(owner).Hex(), ContentHash: hash})
	if err != nil {
		f.t.Fatal(err)
	}
	return att
}

// send submits register() from sender with att's args (owner overridable to
// simulate tampering) and mines it. Gas is fixed so reverting txs still land.
func (f *chainFixture) send(sender *ecdsa.PrivateKey, att *AttestationIssued, owner common.Address) string {
	f.t.Helper()
	opts, _ := bind.NewKeyedTransactorWithChainID(sender, f.chainID)
	// register v3 mints too: ~195k gas on Cancun (hardhat), ~724k on this
	// simulated backend's older gas schedule.
	opts.GasLimit = 1_000_000
	nonce, _ := new(big.Int).SetString(att.Nonce, 10)
	ch := common.HexToHash(att.ContentHash)
	tx, err := f.bound.Transact(opts, "register",
		contract.AssetID(ch, owner), owner, ch, common.HexToHash(att.FingerprintRoot), att.CID,
		common.HexToHash(att.Salt), nonce, big.NewInt(att.Deadline), common.FromHex(att.Signature))
	if err != nil {
		f.t.Fatal(err)
	}
	f.backend.Commit()
	return tx.Hash().Hex()
}

func (f *chainFixture) verify(seller *ecdsa.PrivateKey, hash, tx string) *Confirmation {
	f.t.Helper()
	conf, err := f.registrar.Verify(context.Background(), TxSubmitted{
		AssetID: uuid.NewString(), SellerWallet: addr(seller).Hex(), ContentHash: hash, TxHash: tx})
	if err != nil {
		f.t.Fatal(err)
	}
	return conf
}

func TestIssueAndVerify_SellerSubmitsOwnTx_Registered(t *testing.T) {
	f := newChain(t)
	h := contentHash("bundle-1")
	att := f.issue(f.sellerA, h)
	if att.Contract != f.registry.Address().Hex() || att.ChainID != f.chainID.Int64() || att.CID != "" {
		t.Fatalf("unexpected attestation %+v", att)
	}
	tx := f.send(f.sellerA, att, addr(f.sellerA))

	conf := f.verify(f.sellerA, h, tx)
	if conf.Error != "" || conf.OnChainOwner != addr(f.sellerA).Hex() || conf.OnChainAssetID != att.AssetIDOnchain || conf.BlockNumber == 0 {
		t.Fatalf("want verified registration, got %+v", conf)
	}
	// Idempotent: verifying the same tx again gives the same verdict.
	if again := f.verify(f.sellerA, h, tx); again.Error != "" {
		t.Fatalf("re-verify: %+v", again)
	}
}

func TestVerify_RelayerSubmits_OwnerStillSeller(t *testing.T) {
	f := newChain(t)
	h := contentHash("bundle-relay")
	tx := f.send(f.sellerB, f.issue(f.sellerA, h), addr(f.sellerA)) // B pays gas for A
	if conf := f.verify(f.sellerA, h, tx); conf.Error != "" {
		t.Fatalf("relayed registration must still belong to A: %+v", conf)
	}
}

func TestVerify_StolenAttestation_RevertsAndRejected(t *testing.T) {
	f := newChain(t)
	h := contentHash("bundle-steal")
	// B replays A's attestation claiming ownership for itself.
	tx := f.send(f.sellerB, f.issue(f.sellerA, h), addr(f.sellerB))
	if conf := f.verify(f.sellerB, h, tx); conf.Error != "TX_REVERTED" {
		t.Fatalf("want TX_REVERTED, got %+v", conf)
	}
}

func TestVerify_TxOfAnotherAsset_Rejected(t *testing.T) {
	f := newChain(t)
	other := contentHash("bundle-other")
	tx := f.send(f.sellerA, f.issue(f.sellerA, other), addr(f.sellerA))
	conf := f.verify(f.sellerA, contentHash("bundle-mine"), tx)
	if !strings.HasPrefix(conf.Error, "NOT_THIS_ASSET") {
		t.Fatalf("want NOT_THIS_ASSET, got %+v", conf)
	}
	// Same tx reported by another wallet for the same content: not theirs.
	if conf := f.verify(f.sellerB, other, tx); !strings.HasPrefix(conf.Error, "NOT_THIS_ASSET") {
		t.Fatalf("other wallet: want NOT_THIS_ASSET, got %+v", conf)
	}
}

func TestVerify_SecondRegistration_Reverts(t *testing.T) {
	f := newChain(t)
	h := contentHash("bundle-twice")
	first := f.send(f.sellerA, f.issue(f.sellerA, h), addr(f.sellerA))
	second := f.send(f.sellerA, f.issue(f.sellerA, h), addr(f.sellerA))
	if c := f.verify(f.sellerA, h, first); c.Error != "" {
		t.Fatalf("first: %+v", c)
	}
	if c := f.verify(f.sellerA, h, second); c.Error != "TX_REVERTED" {
		t.Fatalf("second: want TX_REVERTED, got %+v", c)
	}
}

func TestVerify_ExpiredAttestation_Reverts(t *testing.T) {
	f := newChain(t)
	f.registrar.AttestationTTL = -time.Hour
	h := contentHash("bundle-expired")
	tx := f.send(f.sellerA, f.issue(f.sellerA, h), addr(f.sellerA))
	if c := f.verify(f.sellerA, h, tx); c.Error != "TX_REVERTED" {
		t.Fatalf("want TX_REVERTED, got %+v", c)
	}
}

func TestVerify_WrongContract_Rejected(t *testing.T) {
	f := newChain(t)
	nonce, _ := f.client.PendingNonceAt(context.Background(), addr(f.sellerA))
	gp, _ := f.client.SuggestGasPrice(context.Background())
	tx, _ := types.SignTx(types.NewTransaction(nonce, addr(f.sellerB), big.NewInt(1), 21000, gp, nil),
		types.LatestSignerForChainID(f.chainID), f.sellerA)
	if err := f.client.SendTransaction(context.Background(), tx); err != nil {
		t.Fatal(err)
	}
	f.backend.Commit()
	if c := f.verify(f.sellerA, contentHash("x"), tx.Hash().Hex()); c.Error != "WRONG_CONTRACT" {
		t.Fatalf("want WRONG_CONTRACT, got %+v", c)
	}
}

func TestVerify_NeverMined_TimesOut(t *testing.T) {
	f := newChain(t)
	c := f.verify(f.sellerA, contentHash("x"), hexutil.Encode(crypto.Keccak256([]byte("nope"))))
	if !strings.HasPrefix(c.Error, "TX_TIMEOUT") {
		t.Fatalf("want TX_TIMEOUT, got %+v", c)
	}
}

func TestVerify_ShutdownDuringWait_NotReportedAsFailure(t *testing.T) {
	f := newChain(t)
	f.registrar.TxTimeout = time.Hour
	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	conf, err := f.registrar.Verify(ctx, TxSubmitted{AssetID: uuid.NewString(), SellerWallet: addr(f.sellerA).Hex(),
		ContentHash: contentHash("x"), TxHash: hexutil.Encode(crypto.Keccak256([]byte("pending")))})
	if err == nil || conf != nil {
		t.Fatalf("want error and no confirmation, got %+v %v", conf, err)
	}
}

func TestIssueVerify_MalformedRequests_Invalid(t *testing.T) {
	f := newChain(t)
	good := addr(f.sellerA).Hex()
	for name, req := range map[string]AttestationRequested{
		"bad asset id": {AssetID: "x", SellerWallet: good, ContentHash: contentHash("a")},
		"no wallet":    {AssetID: uuid.NewString(), ContentHash: contentHash("a")},
		"zero wallet":  {AssetID: uuid.NewString(), SellerWallet: common.Address{}.Hex(), ContentHash: contentHash("a")},
		"bad hash":     {AssetID: uuid.NewString(), SellerWallet: good, ContentHash: "abc"},
	} {
		if _, err := f.registrar.Issue(req); !errors.Is(err, ErrInvalidRequest) {
			t.Fatalf("%s: want ErrInvalidRequest, got %v", name, err)
		}
	}
	_, err := f.registrar.Verify(context.Background(), TxSubmitted{SellerWallet: good, ContentHash: contentHash("a"), TxHash: "0x12"})
	if !errors.Is(err, ErrInvalidRequest) {
		t.Fatalf("bad tx hash: want ErrInvalidRequest, got %v", err)
	}
}
