package usecase

import (
	"math/big"
	"math/rand"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/escrow-service/internal/entity"
)

func TestSplitAmount_SpecExample_MatchesLedgerTable(t *testing.T) {
	// spec §5.3: 100.000đ, fee 10%, holdback 10% → 10.000 / 9.000 / 81.000
	s, err := SplitAmount(big.NewInt(100000), 1000, 1000)
	if err != nil {
		t.Fatal(err)
	}
	if s.Fee.Int64() != 10000 || s.Holdback.Int64() != 9000 || s.Payout.Int64() != 81000 || s.SellerNet.Int64() != 90000 {
		t.Fatalf("split = %+v", s)
	}
}

// Property: for 10k random amounts (VND-sized and wei-sized) and rates, the
// parts are non-negative and always add back up to the amount.
func TestSplitAmount_RandomAmounts_PartsAlwaysSumToAmount(t *testing.T) {
	r := rand.New(rand.NewSource(5))
	weiMax, _ := new(big.Int).SetString("1000000000000000000000000", 10) // 1M AVAX
	for i := 0; i < 10000; i++ {
		var amount *big.Int
		if i%2 == 0 {
			amount = big.NewInt(r.Int63n(1_000_000_000) + 1) // VND
		} else {
			amount = new(big.Int).Add(new(big.Int).Rand(r, weiMax), big.NewInt(1))
		}
		feeBps, holdBps := r.Int63n(10001), r.Int63n(10001)
		s, err := SplitAmount(amount, feeBps, holdBps)
		if err != nil {
			t.Fatal(err)
		}
		sum := new(big.Int).Add(s.Fee, s.Holdback)
		sum.Add(sum, s.Payout)
		if sum.Cmp(amount) != 0 || s.Fee.Sign() < 0 || s.Holdback.Sign() < 0 || s.Payout.Sign() < 0 {
			t.Fatalf("amount %s fee %d hold %d → %+v", amount, feeBps, holdBps, s)
		}
		if new(big.Int).Sub(amount, s.Fee).Cmp(s.SellerNet) != 0 {
			t.Fatalf("seller_net != amount - fee for %s", amount)
		}
	}
}

func TestSplitAmount_BadInput_Rejected(t *testing.T) {
	for _, tc := range []struct {
		amount    *big.Int
		fee, hold int64
	}{{big.NewInt(0), 800, 1000}, {big.NewInt(-5), 800, 1000}, {nil, 800, 1000},
		{big.NewInt(100), -1, 0}, {big.NewInt(100), 10001, 0}, {big.NewInt(100), 0, 10001}} {
		if _, err := SplitAmount(tc.amount, tc.fee, tc.hold); err == nil {
			t.Errorf("SplitAmount(%v, %d, %d) accepted", tc.amount, tc.fee, tc.hold)
		}
	}
}

func TestParseAmount_Inputs_ValidatesDecimal(t *testing.T) {
	ok := map[string]string{"1": "1", "10000000000000000": "10000000000000000", "007": "7"}
	for in, want := range ok {
		v, err := ParseAmount(in)
		if err != nil || v.String() != want {
			t.Errorf("ParseAmount(%q) = %v, %v", in, v, err)
		}
	}
	for _, in := range []string{"", "0", "-1", "1.5", "1e18", " 1", "0x10", string(make([]byte, 79))} {
		if _, err := ParseAmount(in); err == nil {
			t.Errorf("ParseAmount(%q) accepted", in)
		}
	}
}

func TestLedgerTxn_Balanced_DropsZeroLegsAndSharesGroup(t *testing.T) {
	id := uuid.New()
	entries, err := ledgerTxn(&id, entity.CurrencyVND,
		debit(entity.AccountBankClearing, big.NewInt(100)),
		credit(entity.AccountEscrowLiability, big.NewInt(100)),
		credit(entity.AccountReserveFund, big.NewInt(0)))
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 2 || entries[0].TxnGroup != entries[1].TxnGroup || entries[1].Amount.Int64() != -100 {
		t.Fatalf("entries = %+v", entries)
	}
}

func TestLedgerTxn_Unbalanced_Rejected(t *testing.T) {
	if _, err := ledgerTxn(nil, entity.CurrencyVND,
		debit(entity.AccountBankClearing, big.NewInt(100)),
		credit(entity.AccountEscrowLiability, big.NewInt(99))); err == nil {
		t.Fatal("unbalanced ledger txn accepted")
	}
}
