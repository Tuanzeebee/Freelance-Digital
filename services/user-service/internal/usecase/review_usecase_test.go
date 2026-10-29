package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ---- fakes ----

type fakeReviewRepo struct {
	mu          sync.Mutex
	eligibility map[uuid.UUID]*entity.ReviewEligibility
	reviews     map[uuid.UUID]*entity.Review
	profiles    *fakeProfileRepo // rollup target
}

func newFakeReviewRepo(profiles *fakeProfileRepo) *fakeReviewRepo {
	return &fakeReviewRepo{
		eligibility: map[uuid.UUID]*entity.ReviewEligibility{},
		reviews:     map[uuid.UUID]*entity.Review{},
		profiles:    profiles,
	}
}

func (f *fakeReviewRepo) InsertEligibility(_ context.Context, e *entity.ReviewEligibility) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if _, ok := f.eligibility[e.EscrowID]; ok {
		return nil // ON CONFLICT DO NOTHING
	}
	cp := *e
	f.eligibility[e.EscrowID] = &cp
	return nil
}

func (f *fakeReviewRepo) GetEligibilityForUpdate(_ context.Context, escrowID uuid.UUID) (*entity.ReviewEligibility, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if e, ok := f.eligibility[escrowID]; ok {
		cp := *e
		return &cp, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeReviewRepo) SetReviewedFlag(_ context.Context, escrowID uuid.UUID, side string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	e, ok := f.eligibility[escrowID]
	if !ok {
		return repository.ErrNotFound
	}
	if side == entity.ReviewSideSeller {
		e.SellerReviewed = true
	} else {
		e.BuyerReviewed = true
	}
	return nil
}

func (f *fakeReviewRepo) ListOpenEligibilityFor(_ context.Context, accountID uuid.UUID, now time.Time) ([]entity.ReviewEligibility, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.ReviewEligibility
	for _, e := range f.eligibility {
		if e.ReviewDeadline.Before(now) {
			continue
		}
		if (e.BuyerID == accountID && !e.BuyerReviewed) || (e.SellerID == accountID && !e.SellerReviewed) {
			out = append(out, *e)
		}
	}
	return out, nil
}

func (f *fakeReviewRepo) InsertReview(_ context.Context, r *entity.Review) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, ex := range f.reviews {
		if ex.EscrowID == r.EscrowID && ex.ReviewerID == r.ReviewerID {
			return repository.ErrDuplicate
		}
	}
	cp := *r
	f.reviews[r.ID] = &cp
	return nil
}

func (f *fakeReviewRepo) ListByReviewee(_ context.Context, revieweeID uuid.UUID, limit, offset int) ([]entity.Review, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.Review
	for _, r := range f.reviews {
		if r.RevieweeID == revieweeID && !r.IsHidden {
			out = append(out, *r)
		}
	}
	return out, nil
}

func (f *fakeReviewRepo) SetHidden(_ context.Context, reviewID uuid.UUID, hidden bool) (uuid.UUID, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	r, ok := f.reviews[reviewID]
	if !ok {
		return uuid.Nil, repository.ErrNotFound
	}
	r.IsHidden = hidden
	return r.RevieweeID, nil
}

func (f *fakeReviewRepo) RecomputeRating(_ context.Context, revieweeID uuid.UUID) error {
	f.mu.Lock()
	var sum, cnt int
	for _, r := range f.reviews {
		if r.RevieweeID == revieweeID && !r.IsHidden {
			sum += int(r.Rating)
			cnt++
		}
	}
	f.mu.Unlock()

	f.profiles.mu.Lock()
	defer f.profiles.mu.Unlock()
	p, ok := f.profiles.byID[revieweeID]
	if !ok {
		return repository.ErrNotFound
	}
	if cnt == 0 {
		p.RatingAvg, p.RatingCount = "0.00", 0
		return nil
	}
	p.RatingAvg = strconv.FormatFloat(float64(sum)/float64(cnt), 'f', 2, 64)
	p.RatingCount = cnt
	return nil
}

func (f *fakeReviewRepo) RatingSummaries(_ context.Context, ids []uuid.UUID) ([]repository.RatingSummary, error) {
	f.profiles.mu.Lock()
	defer f.profiles.mu.Unlock()
	var out []repository.RatingSummary
	for _, id := range ids {
		if p, ok := f.profiles.byID[id]; ok {
			out = append(out, repository.RatingSummary{AccountID: id, RatingAvg: p.RatingAvg, RatingCount: p.RatingCount})
		}
	}
	return out, nil
}

type fakePortfolioRepo struct {
	mu    sync.Mutex
	items []entity.PortfolioItem
}

func (f *fakePortfolioRepo) Insert(_ context.Context, it *entity.PortfolioItem) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, ex := range f.items {
		if ex.ProfileID == it.ProfileID && ex.Kind == it.Kind {
			if it.AssetID != nil && ex.AssetID != nil && *ex.AssetID == *it.AssetID {
				return nil // partial unique index: no-op
			}
			if it.NFTContract != "" && ex.NFTContract == it.NFTContract && ex.TokenID == it.TokenID {
				return nil
			}
		}
	}
	f.items = append(f.items, *it)
	return nil
}

func (f *fakePortfolioRepo) DeleteAsset(_ context.Context, profileID, assetID uuid.UUID, kind string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	kept := f.items[:0]
	for _, it := range f.items {
		if it.ProfileID == profileID && it.Kind == kind && it.AssetID != nil && *it.AssetID == assetID {
			continue
		}
		kept = append(kept, it)
	}
	f.items = kept
	return nil
}

func (f *fakePortfolioRepo) DeleteNFT(_ context.Context, profileID uuid.UUID, contract, tokenID string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	kept := f.items[:0]
	for _, it := range f.items {
		if it.ProfileID == profileID && it.Kind == entity.PortfolioNFTOwned &&
			it.NFTContract == contract && it.TokenID == tokenID {
			continue
		}
		kept = append(kept, it)
	}
	f.items = kept
	return nil
}

func (f *fakePortfolioRepo) ListByProfile(_ context.Context, profileID uuid.UUID, _, _ int) ([]entity.PortfolioItem, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.PortfolioItem
	for _, it := range f.items {
		if it.ProfileID == profileID {
			out = append(out, it)
		}
	}
	return out, nil
}

func (f *fakePortfolioRepo) List(_ context.Context, profileID uuid.UUID, kind string, limit, offset int) ([]entity.PortfolioItem, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.PortfolioItem
	for _, it := range f.items {
		if it.ProfileID == profileID && (kind == "" || it.Kind == kind) {
			out = append(out, it)
		}
	}
	if offset >= len(out) {
		return nil, nil
	}
	out = out[offset:]
	if len(out) > limit {
		out = out[:limit]
	}
	return out, nil
}

func (f *fakePortfolioRepo) CountByKind(_ context.Context, profileID uuid.UUID) (map[string]int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := map[string]int{}
	for _, it := range f.items {
		if it.ProfileID == profileID {
			out[it.Kind]++
		}
	}
	return out, nil
}

// ---- fixture ----

type reviewFixture struct {
	uc        *ReviewUsecase
	profiles  *fakeProfileRepo
	reviews   *fakeReviewRepo
	portfolio *fakePortfolioRepo
	outbox    *fakeOutboxRepo
	buyer     *entity.Profile
	seller    *entity.Profile
	nowValue  time.Time
}

func newReviewFixture(t *testing.T) *reviewFixture {
	t.Helper()
	profiles := newFakeProfileRepo()
	reviews := newFakeReviewRepo(profiles)
	portfolio := &fakePortfolioRepo{}
	outbox := &fakeOutboxRepo{}
	fx := &reviewFixture{
		profiles: profiles, reviews: reviews, portfolio: portfolio, outbox: outbox,
		nowValue: time.Now().UTC(),
	}
	fx.uc = NewReviewUsecase(ReviewDeps{
		Reviews: reviews, Profiles: profiles, Window: 14 * 24 * time.Hour,
		Tx: fakeTx{repos: repository.Repos{
			Reviews: reviews, Portfolio: portfolio, Profiles: profiles, Outbox: outbox,
		}},
	})
	fx.uc.now = func() time.Time { return fx.nowValue }

	fx.buyer = fx.seedProfile(t, "buyer-user")
	fx.seller = fx.seedProfile(t, "seller-user")
	return fx
}

func (fx *reviewFixture) seedProfile(t *testing.T, username string) *entity.Profile {
	t.Helper()
	id, _ := uuid.NewV7()
	p := &entity.Profile{ID: id, Username: username, Visibility: entity.VisibilityPublic, RatingAvg: "0.00"}
	if err := fx.profiles.Create(context.Background(), p); err != nil {
		t.Fatalf("seed profile: %v", err)
	}
	return p
}

// completeEscrow simulates a consumed escrow.completed event.
func (fx *reviewFixture) completeEscrow(t *testing.T, completedAt time.Time) uuid.UUID {
	t.Helper()
	escrowID, _ := uuid.NewV7()
	assetID, _ := uuid.NewV7()
	body, _ := json.Marshal(EscrowCompletedEvent{
		EscrowID: escrowID, BuyerID: fx.buyer.ID, SellerID: fx.seller.ID,
		AssetID: assetID, CompletedAt: completedAt,
	})
	if err := fx.uc.HandleEscrowCompleted(context.Background(), body); err != nil {
		t.Fatalf("HandleEscrowCompleted: %v", err)
	}
	return escrowID
}

// ---- spec test 9: escrow not completed (no eligibility) → 403 ----

func TestCreateReview_NoEligibility_Forbidden(t *testing.T) {
	fx := newReviewFixture(t)
	ghost, _ := uuid.NewV7()

	_, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, ghost, 5, "great")
	if !errors.Is(err, ErrReviewNotEligible) {
		t.Fatalf("err = %v, want ErrReviewNotEligible (403)", err)
	}
}

// ---- spec test 10: escrow.completed → eligibility + asset_sold portfolio ----

func TestHandleEscrowCompleted_CreatesEligibilityAndPortfolio(t *testing.T) {
	fx := newReviewFixture(t)
	escrowID := fx.completeEscrow(t, fx.nowValue)

	e, err := fx.reviews.GetEligibilityForUpdate(context.Background(), escrowID)
	if err != nil {
		t.Fatalf("eligibility missing: %v", err)
	}
	wantDeadline := fx.nowValue.Add(14 * 24 * time.Hour)
	if !e.ReviewDeadline.Equal(wantDeadline) {
		t.Errorf("deadline = %v, want completed_at + 14d (D3)", e.ReviewDeadline)
	}
	items, _ := fx.portfolio.ListByProfile(context.Background(), fx.seller.ID, 10, 0)
	if len(items) != 1 || items[0].Kind != entity.PortfolioAssetSold {
		t.Errorf("seller portfolio = %+v, want one asset_sold row", items)
	}
}

func TestHandleEscrowCompleted_Redelivery_Idempotent(t *testing.T) {
	fx := newReviewFixture(t)
	escrowID, _ := uuid.NewV7()
	assetID, _ := uuid.NewV7()
	body, _ := json.Marshal(EscrowCompletedEvent{
		EscrowID: escrowID, BuyerID: fx.buyer.ID, SellerID: fx.seller.ID,
		AssetID: assetID, CompletedAt: fx.nowValue,
	})
	for i := 0; i < 2; i++ {
		if err := fx.uc.HandleEscrowCompleted(context.Background(), body); err != nil {
			t.Fatalf("delivery %d: %v", i+1, err)
		}
	}
	items, _ := fx.portfolio.ListByProfile(context.Background(), fx.seller.ID, 10, 0)
	if len(items) != 1 {
		t.Fatalf("portfolio rows = %d, want 1 (idempotent)", len(items))
	}
}

// ---- spec test 11: valid review → created, rollup in the same tx ----

func TestCreateReview_Valid_RatingRollsUp(t *testing.T) {
	fx := newReviewFixture(t)
	escrowID := fx.completeEscrow(t, fx.nowValue)

	rv, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, escrowID, 4, "solid work")
	if err != nil {
		t.Fatalf("CreateReview: %v", err)
	}
	if rv.RevieweeID != fx.seller.ID || rv.RoleOfReviewer != entity.ReviewSideBuyer {
		t.Errorf("review misdirected: %+v", rv)
	}
	p, _ := fx.profiles.GetByAccountID(context.Background(), fx.seller.ID)
	if p.RatingAvg != "4.00" || p.RatingCount != 1 {
		t.Errorf("rollup = %s/%d, want 4.00/1 (same tx)", p.RatingAvg, p.RatingCount)
	}
	if !fx.outbox.has("profile.review_created") {
		t.Error("profile.review_created must be published")
	}

	// seller reviews back on the same escrow — allowed (two sides)
	if _, err := fx.uc.CreateReview(context.Background(), fx.seller.ID, escrowID, 5, ""); err != nil {
		t.Fatalf("seller side review: %v", err)
	}
	pb, _ := fx.profiles.GetByAccountID(context.Background(), fx.buyer.ID)
	if pb.RatingAvg != "5.00" || pb.RatingCount != 1 {
		t.Errorf("buyer rollup = %s/%d, want 5.00/1", pb.RatingAvg, pb.RatingCount)
	}
}

// ---- spec test 12: same person, same escrow, twice → 409 ----

func TestCreateReview_Twice_Conflict(t *testing.T) {
	fx := newReviewFixture(t)
	escrowID := fx.completeEscrow(t, fx.nowValue)

	if _, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, escrowID, 5, ""); err != nil {
		t.Fatalf("first: %v", err)
	}
	_, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, escrowID, 1, "changed my mind")
	if !errors.Is(err, ErrReviewAlreadySubmitted) {
		t.Fatalf("err = %v, want ErrReviewAlreadySubmitted (409)", err)
	}
}

// ---- spec test 13: after the deadline → 410 ----

func TestCreateReview_AfterDeadline_Gone(t *testing.T) {
	fx := newReviewFixture(t)
	escrowID := fx.completeEscrow(t, fx.nowValue.Add(-15*24*time.Hour)) // completed 15d ago

	_, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, escrowID, 5, "")
	if !errors.Is(err, ErrReviewWindowClosed) {
		t.Fatalf("err = %v, want ErrReviewWindowClosed (410)", err)
	}
}

// ---- spec test 14: not buyer/seller of the escrow → 403 ----

func TestCreateReview_ThirdParty_Forbidden(t *testing.T) {
	fx := newReviewFixture(t)
	escrowID := fx.completeEscrow(t, fx.nowValue)
	intruder := fx.seedProfile(t, "intruder")

	_, err := fx.uc.CreateReview(context.Background(), intruder.ID, escrowID, 5, "fake praise")
	if !errors.Is(err, ErrReviewNotEligible) {
		t.Fatalf("err = %v, want ErrReviewNotEligible (403)", err)
	}
}

// ---- spec test 15: moderation.review_hidden → hidden + rollup shrinks ----

func TestHandleReviewHidden_RecomputesRating(t *testing.T) {
	fx := newReviewFixture(t)
	e1 := fx.completeEscrow(t, fx.nowValue)
	e2 := fx.completeEscrow(t, fx.nowValue)

	rv1, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, e1, 1, "toxic spam")
	if err != nil {
		t.Fatalf("review 1: %v", err)
	}
	if _, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, e2, 5, "legit"); err != nil {
		t.Fatalf("review 2: %v", err)
	}
	p, _ := fx.profiles.GetByAccountID(context.Background(), fx.seller.ID)
	if p.RatingAvg != "3.00" || p.RatingCount != 2 {
		t.Fatalf("pre-hide rollup = %s/%d, want 3.00/2", p.RatingAvg, p.RatingCount)
	}

	body, _ := json.Marshal(ReviewHiddenEvent{ReviewID: rv1.ID})
	if err := fx.uc.HandleReviewHidden(context.Background(), body); err != nil {
		t.Fatalf("HandleReviewHidden: %v", err)
	}
	p, _ = fx.profiles.GetByAccountID(context.Background(), fx.seller.ID)
	if p.RatingAvg != "5.00" || p.RatingCount != 1 {
		t.Errorf("post-hide rollup = %s/%d, want 5.00/1", p.RatingAvg, p.RatingCount)
	}
	visible, _ := fx.uc.ListReviews(context.Background(), "seller-user", uuid.Nil, 20, 0)
	if len(visible) != 1 {
		t.Errorf("visible reviews = %d, want 1 (hidden one excluded)", len(visible))
	}
}

// ---- spec test 22: rating summary returns correct avg/count ----

func TestRatingSummary_ReturnsRollup(t *testing.T) {
	fx := newReviewFixture(t)
	escrowID := fx.completeEscrow(t, fx.nowValue)
	if _, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, escrowID, 4, ""); err != nil {
		t.Fatalf("review: %v", err)
	}

	sums, err := fx.uc.RatingSummary(context.Background(), []uuid.UUID{fx.seller.ID, fx.buyer.ID})
	if err != nil {
		t.Fatalf("RatingSummary: %v", err)
	}
	byID := map[uuid.UUID]repository.RatingSummary{}
	for _, s := range sums {
		byID[s.AccountID] = s
	}
	if s := byID[fx.seller.ID]; s.RatingAvg != "4.00" || s.RatingCount != 1 {
		t.Errorf("seller summary = %+v, want 4.00/1", s)
	}
	if s := byID[fx.buyer.ID]; s.RatingCount != 0 {
		t.Errorf("buyer summary = %+v, want zero reviews", s)
	}
}

// ---- extras: validation + eligibility listing ----

func TestCreateReview_BadRating_Rejected(t *testing.T) {
	fx := newReviewFixture(t)
	escrowID := fx.completeEscrow(t, fx.nowValue)
	for _, bad := range []int16{0, 6, -1} {
		if _, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, escrowID, bad, ""); !errors.Is(err, ErrValidation) {
			t.Errorf("rating %d: err = %v, want ErrValidation", bad, err)
		}
	}
}

func TestListMyEligibility_OnlyOpenOnes(t *testing.T) {
	fx := newReviewFixture(t)
	open := fx.completeEscrow(t, fx.nowValue)
	done := fx.completeEscrow(t, fx.nowValue)
	fx.completeEscrow(t, fx.nowValue.Add(-20*24*time.Hour)) // expired

	if _, err := fx.uc.CreateReview(context.Background(), fx.buyer.ID, done, 5, ""); err != nil {
		t.Fatalf("review: %v", err)
	}
	items, err := fx.uc.ListMyEligibility(context.Background(), fx.buyer.ID)
	if err != nil {
		t.Fatalf("ListMyEligibility: %v", err)
	}
	if len(items) != 1 || items[0].EscrowID != open {
		ids := make([]string, len(items))
		for i, it := range items {
			ids[i] = fmt.Sprint(it.EscrowID)
		}
		t.Errorf("eligibility = %v, want only %s", ids, open)
	}
}
