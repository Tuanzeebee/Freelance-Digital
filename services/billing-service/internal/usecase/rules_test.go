package usecase

import (
	"errors"
	"strings"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/billing-service/internal/entity"
)

var briefAction = entity.AIAction{Code: "job_brief_optimize", ShortCost: 10, LongCost: 15,
	LongThresholdChars: 1000, MaxInputChars: 8000, Enabled: true}

// The preview length comes from the query string: a huge value must price as too long without
// allocating anything (it used to build strings.Repeat("x", chars) and could OOM the service).
func TestCreditCostForChars_MatchesCreditCostAndNeverAllocates(t *testing.T) {
	for _, c := range []struct {
		chars int
		cost  int
		err   error
	}{{1000, 10, nil}, {1001, 15, nil}, {8001, 0, ErrInputTooLong}, {1 << 62, 0, ErrInputTooLong}, {0, 0, ErrInputEmpty}, {-5, 0, ErrInputEmpty}} {
		cost, err := CreditCostForChars(briefAction, c.chars)
		if cost != c.cost || !errors.Is(err, c.err) {
			t.Fatalf("chars %d: cost=%d err=%v", c.chars, cost, err)
		}
	}
	if a := testing.AllocsPerRun(10, func() { _, _ = CreditCostForChars(briefAction, 1<<40) }); a != 0 {
		t.Fatalf("allocs %v", a)
	}
}

func TestCreditCost_1000Runes_Short(t *testing.T) {
	cost, err := CreditCost(briefAction, strings.Repeat("ệ", 1000)) // 3 bytes each: runes, not bytes, are counted
	if err != nil || cost != 10 {
		t.Fatalf("cost=%d err=%v, want 10", cost, err)
	}
}

func TestCreditCost_1001Runes_Long(t *testing.T) {
	cost, err := CreditCost(briefAction, strings.Repeat("ệ", 1001))
	if err != nil || cost != 15 {
		t.Fatalf("cost=%d err=%v, want 15", cost, err)
	}
}

func TestCreditCost_OverMax_ErrInputTooLong(t *testing.T) {
	if _, err := CreditCost(briefAction, strings.Repeat("a", 8001)); !errors.Is(err, ErrInputTooLong) {
		t.Fatalf("err=%v, want ErrInputTooLong", err)
	}
}

func TestCreditCost_Blank_ErrInputEmpty(t *testing.T) {
	if _, err := CreditCost(briefAction, " \n\t "); !errors.Is(err, ErrInputEmpty) {
		t.Fatalf("err=%v, want ErrInputEmpty", err)
	}
}

func TestCreditCost_Disabled_Err(t *testing.T) {
	a := briefAction
	a.Enabled = false
	if _, err := CreditCost(a, "hello"); !errors.Is(err, ErrActionDisabled) {
		t.Fatalf("err=%v, want ErrActionDisabled", err)
	}
}

func intp(n int) *int { return &n }

var (
	freePlan = entity.Plan{Code: "free", ProjectLimit: intp(3), KYCBonusSlots: 2, ProfileBonusSlots: 2}
	plusPlan = entity.Plan{Code: "plus", ProjectLimit: intp(10)}
	proPlan  = entity.Plan{Code: "pro"}
)

func TestEffectiveLimit_FreeKYCAndProfile_7(t *testing.T) {
	got := EffectiveLimit(freePlan, entity.Account{KYCVerified: true, ProfileComplete: true})
	if got == nil || *got != 7 {
		t.Fatalf("got %v, want 7", got)
	}
}

func TestEffectiveLimit_FreeProfileOnly_5(t *testing.T) {
	got := EffectiveLimit(freePlan, entity.Account{ProfileComplete: true})
	if got == nil || *got != 5 {
		t.Fatalf("got %v, want 5", got)
	}
}

func TestEffectiveLimit_FreeKYCOnly_5(t *testing.T) {
	got := EffectiveLimit(freePlan, entity.Account{KYCVerified: true})
	if got == nil || *got != 5 {
		t.Fatalf("got %v, want 5", got)
	}
}

func TestEffectiveLimit_FreeNothing_3(t *testing.T) {
	got := EffectiveLimit(freePlan, entity.Account{})
	if got == nil || *got != 3 {
		t.Fatalf("got %v, want 3", got)
	}
}

func TestEffectiveLimit_PlusIgnoresBonus_10(t *testing.T) {
	got := EffectiveLimit(plusPlan, entity.Account{KYCVerified: true, ProfileComplete: true})
	if got == nil || *got != 10 {
		t.Fatalf("got %v, want 10", got)
	}
}

func TestEffectiveLimit_Pro_Nil(t *testing.T) {
	if got := EffectiveLimit(proPlan, entity.Account{KYCVerified: true}); got != nil {
		t.Fatalf("got %d, want nil (unlimited)", *got)
	}
}

func TestPaymentCode_RoundTrip_Valid(t *testing.T) {
	for i := 0; i < 200; i++ {
		code, err := NewPaymentCode()
		if err != nil {
			t.Fatal(err)
		}
		if len(code) != 10 || !strings.HasPrefix(code, "PVS") || !ValidPaymentCode(code) {
			t.Fatalf("code %q not valid", code)
		}
	}
}

func TestPaymentCode_FDACode_Invalid(t *testing.T) {
	// A well-formed escrow order code (FDA + body + same Luhn check) is not a payment code.
	body := "7K2Q9M"
	if ValidPaymentCode("FDA" + body + string(luhnCheck(body))) {
		t.Fatal("an escrow order code must not validate as a payment code")
	}
}

func TestPaymentCode_OneCharChanged_Invalid(t *testing.T) {
	code, _ := NewPaymentCode()
	b := []byte(code)
	if b[5] == '2' {
		b[5] = '3'
	} else {
		b[5] = '2'
	}
	if ValidPaymentCode(string(b)) {
		t.Fatalf("%q -> %q still valid", code, b)
	}
}

func TestPaymentCode_Lowercase_Invalid(t *testing.T) {
	code, _ := NewPaymentCode()
	if ValidPaymentCode(strings.ToLower(code)) {
		t.Fatal("lowercase must not validate; callers normalise bank content first")
	}
}
