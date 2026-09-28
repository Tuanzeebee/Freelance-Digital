package payment

import (
	"context"
	"crypto/ecdsa"
	"errors"
	"math/big"
	"strings"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient/simulated"
	"github.com/ethereum/go-ethereum/params"
)

// fixture: an in-process chain with a funded buyer and a treasury address.
// Plain value transfers need no contract, exactly like the Fuji wallet rail.
type fixture struct {
	t        *testing.T
	backend  *simulated.Backend
	client   simulated.Client
	chainID  *big.Int
	buyer    *ecdsa.PrivateKey
	treasury common.Address
	v        *Verifier
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	buyer, _ := crypto.GenerateKey()
	tk, _ := crypto.GenerateKey()
	alloc := types.GenesisAlloc{crypto.PubkeyToAddress(buyer.PublicKey): {
		Balance: new(big.Int).Mul(big.NewInt(100), big.NewInt(params.Ether))}}
	backend := simulated.NewBackend(alloc)
	t.Cleanup(func() { backend.Close() })
	client := backend.Client()
	chainID, err := client.ChainID(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	treasury := crypto.PubkeyToAddress(tk.PublicKey)
	v := New(client, chainID, treasury, 3)
	v.PollInterval, v.TxTimeout, v.RetryBase = 5*time.Millisecond, 300*time.Millisecond, time.Millisecond
	return &fixture{t: t, backend: backend, client: client, chainID: chainID, buyer: buyer, treasury: treasury, v: v}
}

var ref = "0x" + strings.Repeat("ab", 32)

// send signs and submits a native transfer from the buyer; mined=false leaves
// it in the pool.
func (f *fixture) send(to common.Address, value *big.Int, data string, mined bool) common.Hash {
	f.t.Helper()
	ctx := context.Background()
	from := crypto.PubkeyToAddress(f.buyer.PublicKey)
	nonce, err := f.client.PendingNonceAt(ctx, from)
	if err != nil {
		f.t.Fatal(err)
	}
	tip := big.NewInt(params.GWei)
	head, _ := f.client.HeaderByNumber(ctx, nil)
	feeCap := new(big.Int).Add(new(big.Int).Mul(head.BaseFee, big.NewInt(2)), tip)
	tx := types.NewTx(&types.DynamicFeeTx{ChainID: f.chainID, Nonce: nonce, GasTipCap: tip, GasFeeCap: feeCap,
		Gas: 100_000, To: &to, Value: value, Data: common.FromHex(data)})
	signed, err := types.SignTx(tx, types.LatestSignerForChainID(f.chainID), f.buyer)
	if err != nil {
		f.t.Fatal(err)
	}
	if err := f.client.SendTransaction(ctx, signed); err != nil {
		f.t.Fatal(err)
	}
	if mined {
		f.backend.Commit()
	}
	return signed.Hash()
}

func (f *fixture) confirmBlocks(n int) {
	for i := 0; i < n; i++ {
		f.backend.Commit()
	}
}

func (f *fixture) submitted(hash common.Hash) Submitted {
	return Submitted{EventID: "e1", OrderID: "o1", ChainID: f.chainID.Int64(), TxHash: hash.Hex(),
		ExpectedTo: f.treasury.Hex(), ExpectedData: ref}
}

func TestVerify_ValidTransfer_ConfirmedWithFacts(t *testing.T) {
	f := newFixture(t)
	value := big.NewInt(10_000_000_000_000_000) // 0.01 AVAX
	h := f.send(f.treasury, value, ref, true)
	f.confirmBlocks(2) // tx block + 2 = 3 confirmations

	out, ok, err := f.v.Verify(context.Background(), f.submitted(h))
	if err != nil || !ok {
		t.Fatalf("Verify = %+v, %v, %v", out, ok, err)
	}
	if out.AmountWei != value.String() || out.From != crypto.PubkeyToAddress(f.buyer.PublicKey).Hex() ||
		out.To != f.treasury.Hex() || out.Data != ref || out.Confirmations < 3 || out.Reason != "" {
		t.Fatalf("outcome = %+v", out)
	}
}

// The verifier reports value and sender as found; escrow-service decides if
// they match the order. A wrong amount is still a confirmed chain fact.
func TestVerify_WrongAmount_ConfirmedWithActualValue(t *testing.T) {
	f := newFixture(t)
	h := f.send(f.treasury, big.NewInt(1), ref, true)
	f.confirmBlocks(2)
	out, ok, err := f.v.Verify(context.Background(), f.submitted(h))
	if err != nil || !ok || out.AmountWei != "1" {
		t.Fatalf("Verify = %+v, %v, %v", out, ok, err)
	}
}

func TestVerify_WrongDestinationOrReference_Rejected(t *testing.T) {
	f := newFixture(t)
	other := common.HexToAddress("0x000000000000000000000000000000000000dEaD")
	cases := map[string]struct {
		to   common.Address
		data string
		want string
	}{
		"to":        {other, ref, ReasonWrongDestination},
		"reference": {f.treasury, "0x" + strings.Repeat("cd", 32), ReasonWrongReference},
		"no data":   {f.treasury, "0x", ReasonWrongReference},
	}
	for name, tc := range cases {
		h := f.send(tc.to, big.NewInt(1000), tc.data, true)
		f.confirmBlocks(2)
		out, ok, err := f.v.Verify(context.Background(), f.submitted(h))
		if err != nil || ok || out.Reason != tc.want {
			t.Errorf("%s: Verify = %+v, %v, %v; want %s", name, out, ok, err, tc.want)
		}
	}
}

func TestVerify_SubmissionMismatch_RejectedWithoutWaiting(t *testing.T) {
	f := newFixture(t)
	s := f.submitted(common.HexToHash("0x01"))
	s.ChainID = 1
	if out, ok, err := f.v.Verify(context.Background(), s); err != nil || ok || out.Reason != ReasonWrongChain {
		t.Fatalf("wrong chain: %+v %v %v", out, ok, err)
	}
	s = f.submitted(common.HexToHash("0x01"))
	s.ExpectedTo = "0x000000000000000000000000000000000000dEaD"
	if out, ok, err := f.v.Verify(context.Background(), s); err != nil || ok || out.Reason != ReasonWrongDestination {
		t.Fatalf("expected_to not treasury: %+v %v %v", out, ok, err)
	}
}

func TestVerify_NotEnoughConfirmations_NotConfirmed(t *testing.T) {
	f := newFixture(t)
	h := f.send(f.treasury, big.NewInt(1000), ref, true) // 1 confirmation, needs 3
	out, ok, err := f.v.Verify(context.Background(), f.submitted(h))
	if err != nil || ok || out.Reason != ReasonTimeout {
		t.Fatalf("Verify = %+v, %v, %v; want timeout, not confirmed", out, ok, err)
	}
}

func TestVerify_ConfirmationsArriveWhileWaiting_Confirmed(t *testing.T) {
	f := newFixture(t)
	f.v.TxTimeout = 5 * time.Second
	h := f.send(f.treasury, big.NewInt(1000), ref, true)
	go func() {
		for i := 0; i < 2; i++ {
			time.Sleep(20 * time.Millisecond)
			f.backend.Commit()
		}
	}()
	if out, ok, err := f.v.Verify(context.Background(), f.submitted(h)); err != nil || !ok {
		t.Fatalf("Verify = %+v, %v, %v", out, ok, err)
	}
}

func TestVerify_UnknownTx_TimesOutAsRejected(t *testing.T) {
	f := newFixture(t)
	out, ok, err := f.v.Verify(context.Background(), f.submitted(common.HexToHash("0x1234")))
	if err != nil || ok || out.Reason != ReasonTimeout {
		t.Fatalf("Verify = %+v, %v, %v", out, ok, err)
	}
}

func TestVerify_Shutdown_ReturnsErrorNotRejection(t *testing.T) {
	f := newFixture(t)
	ctx, cancel := context.WithCancel(context.Background())
	time.AfterFunc(20*time.Millisecond, cancel)
	if _, _, err := f.v.Verify(ctx, f.submitted(common.HexToHash("0x1234"))); !errors.Is(err, context.Canceled) {
		t.Fatalf("err = %v, want context.Canceled (redeliver, never reject)", err)
	}
}

func TestVerify_MalformedMessage_Invalid(t *testing.T) {
	f := newFixture(t)
	for _, s := range []Submitted{{TxHash: "0x12", ExpectedData: ref}, {TxHash: common.HexToHash("0x1").Hex(), ExpectedData: "0x12"}} {
		if _, _, err := f.v.Verify(context.Background(), s); !errors.Is(err, ErrInvalidRequest) {
			t.Errorf("Verify(%+v) err = %v, want ErrInvalidRequest", s, err)
		}
	}
}

// flakyRPC fails the first n calls to prove the 3× retry absorbs blips.
type flakyRPC struct {
	RPC
	fails int
}

func (f *flakyRPC) TransactionReceipt(ctx context.Context, h common.Hash) (*types.Receipt, error) {
	if f.fails > 0 {
		f.fails--
		return nil, errors.New("rpc: connection reset")
	}
	return f.RPC.TransactionReceipt(ctx, h)
}

func TestVerify_TransientRPCErrors_Retried(t *testing.T) {
	f := newFixture(t)
	h := f.send(f.treasury, big.NewInt(1000), ref, true)
	f.confirmBlocks(2)
	f.v.client = &flakyRPC{RPC: f.client, fails: 2}
	if out, ok, err := f.v.Verify(context.Background(), f.submitted(h)); err != nil || !ok {
		t.Fatalf("Verify = %+v, %v, %v", out, ok, err)
	}
}

func TestVerify_RevertedTx_Rejected(t *testing.T) {
	f := newFixture(t)
	// A plain value transfer to an EOA cannot revert on its own: fake the receipt status.
	h := f.send(f.treasury, big.NewInt(1000), ref, true)
	f.confirmBlocks(2)
	f.v.client = revertedRPC{f.client}
	out, ok, err := f.v.Verify(context.Background(), f.submitted(h))
	if err != nil || ok || out.Reason != ReasonReverted {
		t.Fatalf("Verify = %+v, %v, %v", out, ok, err)
	}
	if out.From == "" || out.Data != hexutil.Encode(common.FromHex(ref)) {
		t.Fatalf("rejected outcome should still carry chain facts: %+v", out)
	}
}

type revertedRPC struct{ RPC }

func (r revertedRPC) TransactionReceipt(ctx context.Context, h common.Hash) (*types.Receipt, error) {
	rc, err := r.RPC.TransactionReceipt(ctx, h)
	if rc != nil {
		cp := *rc
		cp.Status = types.ReceiptStatusFailed
		return &cp, err
	}
	return rc, err
}
