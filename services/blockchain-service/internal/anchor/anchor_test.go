package anchor

import (
	"context"
	"errors"
	"fmt"
	"math/big"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/ethereum/go-ethereum/core/types"
	"github.com/ethereum/go-ethereum/crypto"
	"github.com/ethereum/go-ethereum/ethclient/simulated"
	"github.com/ethereum/go-ethereum/params"
)

// newAnchorer returns an anchorer on a fresh in-process chain with a funded key.
func newAnchorer(t *testing.T) (*Anchorer, *simulated.Backend) {
	t.Helper()
	key, _ := crypto.GenerateKey()
	backend := simulated.NewBackend(types.GenesisAlloc{crypto.PubkeyToAddress(key.PublicKey): {
		Balance: new(big.Int).Mul(big.NewInt(10), big.NewInt(params.Ether))}})
	t.Cleanup(func() { backend.Close() })
	client := backend.Client()
	chainID, err := client.ChainID(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	a, err := New(client, hexutil.Encode(crypto.FromECDSA(key)), chainID, 3)
	if err != nil {
		t.Fatal(err)
	}
	a.PollInterval, a.TxTimeout, a.RetryBase = 5*time.Millisecond, 300*time.Millisecond, time.Millisecond
	return a, backend
}

// mine commits a block every few milliseconds until the test ends.
func mine(t *testing.T, b *simulated.Backend) {
	stop := make(chan struct{})
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			select {
			case <-stop:
				return
			case <-time.After(3 * time.Millisecond):
				b.Commit()
			}
		}
	}()
	t.Cleanup(func() { close(stop); <-done })
}

func root(i int) string { return "0x" + strings.Repeat(fmt.Sprintf("%02x", i+1), 32) }

func TestAnchor_SelfTransferCarriesRoot(t *testing.T) {
	a, b := newAnchorer(t)
	mine(t, b)
	res, err := a.Anchor(context.Background(), Requested{EventID: "e1", BatchID: "b1", MerkleRoot: root(0), LeafCount: 4})
	if err != nil || res.Reason != "" || res.Confirmations < 3 {
		t.Fatalf("anchor: %+v %v", res, err)
	}
	tx, _, err := b.Client().TransactionByHash(context.Background(), common.HexToHash(res.TxHash))
	if err != nil {
		t.Fatal(err)
	}
	from, _ := types.Sender(types.LatestSignerForChainID(tx.ChainId()), tx)
	if from != a.Address() || *tx.To() != a.Address() || tx.Value().Sign() != 0 ||
		hexutil.Encode(tx.Data()) != root(0) || res.From != a.Address().Hex() {
		t.Fatalf("tx must be a 0-value self-transfer with data = root: from %s to %s data %x", from, tx.To(), tx.Data())
	}
}

func TestAnchor_ConcurrentBatches_DistinctNonces(t *testing.T) {
	a, b := newAnchorer(t)
	mine(t, b)
	a.TxTimeout = 5 * time.Second
	var wg sync.WaitGroup
	results := make([]Result, 5)
	for i := range results {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			r, err := a.Anchor(context.Background(), Requested{BatchID: fmt.Sprint(i), MerkleRoot: root(i), LeafCount: 1})
			if err != nil {
				t.Error(err)
			}
			results[i] = r
		}(i)
	}
	wg.Wait()
	seen := map[string]bool{}
	for i, r := range results {
		if r.Reason != "" || seen[r.TxHash] {
			t.Fatalf("batch %d: %+v", i, r)
		}
		seen[r.TxHash] = true
	}
}

func TestAnchor_NotMined_TimesOutAsFailure(t *testing.T) {
	a, _ := newAnchorer(t) // nobody commits blocks
	res, err := a.Anchor(context.Background(), Requested{BatchID: "b", MerkleRoot: root(1), LeafCount: 1})
	if err != nil || res.Reason != "TX_TIMEOUT" || res.TxHash == "" {
		t.Fatalf("want TX_TIMEOUT result (escrow retries), got %+v %v", res, err)
	}
}

func TestAnchor_BadRequestOrShutdown(t *testing.T) {
	a, _ := newAnchorer(t)
	for _, req := range []Requested{
		{BatchID: "b", MerkleRoot: "0x1234", LeafCount: 1},
		{BatchID: "", MerkleRoot: root(0), LeafCount: 1},
		{BatchID: "b", MerkleRoot: root(0), LeafCount: 0},
	} {
		if _, err := a.Anchor(context.Background(), req); !errors.Is(err, ErrInvalidRequest) {
			t.Fatalf("%+v: %v", req, err)
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := a.Anchor(ctx, Requested{BatchID: "b", MerkleRoot: root(0), LeafCount: 1}); !errors.Is(err, context.Canceled) {
		t.Fatalf("shutdown must redeliver, got %v", err)
	}
}
