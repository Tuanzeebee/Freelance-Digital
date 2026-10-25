package usecase

import (
	"context"
	"errors"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/google/uuid"
	"strings"
	"testing"
	"time"
)

type overviewFake struct {
	out   entity.ProfileOverview
	err   error
	after *repository.OverviewCursor
}

func (f *overviewFake) Get(_ context.Context, _ uuid.UUID, c *repository.OverviewCursor) (*entity.ProfileOverview, error) {
	f.after = c
	v := f.out
	return &v, f.err
}
func TestOverview_ReputationVerifiedOnly_ExpectedScore(t *testing.T) {
	for _, tc := range []struct {
		average string
		n       int
		score   int
	}{{"5", 1, 100}, {"4.25", 4, 85}, {"1", 10, 20}, {"0", 0, -1}, {"NaN", 2, -1}, {"6", 3, -1}, {"-1", 3, -1}} {
		got := reputationScore(tc.average, tc.n)
		if tc.score < 0 {
			if got != nil {
				t.Fatal("expected unknown score")
			}
		} else if got == nil || *got != tc.score {
			t.Fatalf("%s: %v", tc.average, got)
		}
	}
}
func TestOverview_CursorAndStoreErrors_ExpectedResult(t *testing.T) {
	f := &overviewFake{}
	uc := NewOverviewUsecase(f)
	if _, err := uc.Get(context.Background(), uuid.New(), "bad"); !errors.Is(err, ErrValidation) {
		t.Fatal(err)
	}
	f.err = repository.ErrNotFound
	if _, err := uc.Get(context.Background(), uuid.New(), ""); !errors.Is(err, ErrProfileNotFound) {
		t.Fatal(err)
	}
	f.err = errors.New("database down")
	if _, err := uc.Get(context.Background(), uuid.New(), ""); err == nil {
		t.Fatal("lost store error")
	}
	f.err = nil
	f.out = entity.ProfileOverview{RatingAverage: "4.5", ReviewCount: 2, Activities: make([]entity.ProfileActivity, 21)}
	for i := range f.out.Activities {
		f.out.Activities[i] = entity.ProfileActivity{ID: uuid.NewString(), At: time.Now().UTC()}
	}
	page, err := uc.Get(context.Background(), uuid.New(), "")
	if err != nil || len(page.Activities) != 20 || page.NextCursor == "" || page.ReputationScore == nil {
		t.Fatal("pagination failed", err)
	}
	if _, err = uc.Get(context.Background(), uuid.New(), page.NextCursor); err != nil || f.after == nil {
		t.Fatal("issued cursor rejected", err)
	}
}
func TestProfileContacts_ValidateAndNormalize_ExpectedResult(t *testing.T) {
	ptr := func(s string) *string { return &s }
	for _, in := range []UpdateProfileInput{{PortfolioURL: ptr("javascript:alert(1)")}, {Timezone: ptr("not-a-timezone")}, {ContactEmail: ptr("bad")}, {Location: ptr(strings.Repeat("a", 121))}, {Github: ptr("bad\nname")}} {
		if err := validateProfileContacts(&in); !errors.Is(err, ErrValidation) {
			t.Fatal("invalid contacts accepted", err)
		}
	}
	in := UpdateProfileInput{Timezone: ptr(" Asia/Ho_Chi_Minh "), ContactEmail: ptr("hello@example.com"), PortfolioURL: ptr("https://example.com/me")}
	if err := validateProfileContacts(&in); err != nil || *in.Timezone != "Asia/Ho_Chi_Minh" {
		t.Fatal(err)
	}
}
func TestEscrowAmounts_RejectInvalidAndAcceptLegacy_ExpectedResult(t *testing.T) {
	if err := validateEscrowAmounts(EscrowCompletedEvent{}); err != nil {
		t.Fatal(err)
	}
	for _, e := range []EscrowCompletedEvent{{Currency: "USD"}, {Currency: "VND", Amount: "-1"}, {Currency: "VND", Amount: "100", SellerNet: "101"}, {Currency: "VND", Amount: "NaN"}} {
		if err := validateEscrowAmounts(e); err == nil {
			t.Fatal("invalid money accepted")
		}
	}
	if err := validateEscrowAmounts(EscrowCompletedEvent{Currency: "AVAX_WEI", Amount: "100000000000000000000000", SellerNet: "90000000000000000000000"}); err != nil {
		t.Fatal(err)
	}
}
