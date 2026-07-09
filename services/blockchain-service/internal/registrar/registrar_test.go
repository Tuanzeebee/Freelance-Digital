package registrar

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"

	"github.com/Tuanzeebee/Freelance-Digital/services/blockchain-service/internal/contract"
)

type fakeChain struct {
	calls    int
	failures int  // fail this many calls before succeeding
	revert   bool // failures are deterministic reverts
	lastP    contract.RegisterParams
}

func (f *fakeChain) Register(_ context.Context, p contract.RegisterParams) (string, uint64, [32]byte, error) {
	f.calls++
	f.lastP = p
	if f.calls <= f.failures {
		if f.revert {
			return "0xdead", 7, contract.AssetID(p.ContentHash, p.Owner), errors.New("contract.Register: tx 0xdead reverted")
		}
		return "", 0, contract.AssetID(p.ContentHash, p.Owner), errors.New("connection refused")
	}
	return "0xabc", 42, contract.AssetID(p.ContentHash, p.Owner), nil
}

var custodial = common.HexToAddress("0x1000000000000000000000000000000000000001")

func result(verdict string) DetectionResult {
	return DetectionResult{
		AssetID:     "asset-uuid-1",
		OwnerID:     "owner-uuid-1",
		ContentHash: strings.Repeat("ab", 32),
		CID:         "QmDemo",
		Verdict:     verdict,
	}
}

func newRegistrar(chain Chain) *Registrar {
	r := New(chain, custodial)
	r.backoff = time.Millisecond // keep retry tests fast
	return r
}

func TestHandle_Pass_RegistersAndConfirms(t *testing.T) {
	chain := &fakeChain{}
	conf, registrable, err := newRegistrar(chain).Handle(context.Background(), result("PASS"))
	if err != nil || !registrable {
		t.Fatalf("unexpected: conf=%v registrable=%v err=%v", conf, registrable, err)
	}
	if conf.TxHash != "0xabc" || conf.BlockNumber != 42 || conf.Error != "" {
		t.Fatalf("bad confirmation: %+v", conf)
	}
	if conf.OnChainOwner != custodial.Hex() {
		t.Fatalf("expected custodial owner; got %s", conf.OnChainOwner)
	}
	if chain.lastP.CID != "QmDemo" {
		t.Fatalf("cid not forwarded: %+v", chain.lastP)
	}
}

func TestHandle_RegisterFlagged_AlsoRegisters(t *testing.T) {
	chain := &fakeChain{}
	_, registrable, err := newRegistrar(chain).Handle(context.Background(), result("REGISTER_FLAGGED"))
	if err != nil || !registrable || chain.calls != 1 {
		t.Fatalf("REGISTER_FLAGGED must register: calls=%d err=%v", chain.calls, err)
	}
}

func TestHandle_NonRegistrableVerdicts_Skip(t *testing.T) {
	for _, v := range []string{"PENDING_REVIEW", "NEW_VERSION", "REJECT", "SELF_DUPLICATE", "ERROR"} {
		chain := &fakeChain{}
		conf, registrable, err := newRegistrar(chain).Handle(context.Background(), result(v))
		if conf != nil || registrable || err != nil || chain.calls != 0 {
			t.Fatalf("verdict %s must be skipped: conf=%v calls=%d err=%v", v, conf, chain.calls, err)
		}
	}
}

func TestHandle_TransientFailure_RetriesThenSucceeds(t *testing.T) {
	chain := &fakeChain{failures: 2}
	conf, _, err := newRegistrar(chain).Handle(context.Background(), result("PASS"))
	if err != nil {
		t.Fatalf("expected success after retries: %v", err)
	}
	if chain.calls != 3 || conf.TxHash != "0xabc" {
		t.Fatalf("expected 3 attempts; got %d (%+v)", chain.calls, conf)
	}
}

func TestHandle_Revert_NoRetry_ConfirmationCarriesError(t *testing.T) {
	chain := &fakeChain{failures: 9, revert: true}
	conf, registrable, err := newRegistrar(chain).Handle(context.Background(), result("PASS"))
	if err == nil || !registrable || conf == nil {
		t.Fatalf("expected error confirmation: conf=%v err=%v", conf, err)
	}
	if chain.calls != 1 {
		t.Fatalf("revert must not retry; got %d calls", chain.calls)
	}
	if !strings.Contains(conf.Error, "reverted") {
		t.Fatalf("confirmation must carry the error: %+v", conf)
	}
}

func TestHandle_ExhaustedRetries_ConfirmationCarriesError(t *testing.T) {
	chain := &fakeChain{failures: 9}
	conf, _, err := newRegistrar(chain).Handle(context.Background(), result("PASS"))
	if err == nil || conf == nil || conf.Error == "" {
		t.Fatalf("expected error confirmation after retries: conf=%v err=%v", conf, err)
	}
	if chain.calls != 3 {
		t.Fatalf("expected exactly 3 attempts; got %d", chain.calls)
	}
}

func TestHandle_OwnerWallet_OverridesCustodial(t *testing.T) {
	chain := &fakeChain{}
	res := result("PASS")
	res.OwnerWallet = "0x2000000000000000000000000000000000000002"
	conf, _, err := newRegistrar(chain).Handle(context.Background(), res)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if conf.OnChainOwner != common.HexToAddress(res.OwnerWallet).Hex() {
		t.Fatalf("expected linked wallet as owner; got %s", conf.OnChainOwner)
	}
}

func TestHandle_MalformedContentHash_Errors(t *testing.T) {
	chain := &fakeChain{}
	res := result("PASS")
	res.ContentHash = "zz" + strings.Repeat("ab", 31)
	if _, _, err := newRegistrar(chain).Handle(context.Background(), res); err == nil {
		t.Fatal("expected error for non-hex content hash")
	}
	res.ContentHash = "abcd"
	if _, _, err := newRegistrar(chain).Handle(context.Background(), res); err == nil {
		t.Fatal("expected error for short content hash")
	}
	if chain.calls != 0 {
		t.Fatalf("chain must not be touched on malformed input; got %d calls", chain.calls)
	}
}
