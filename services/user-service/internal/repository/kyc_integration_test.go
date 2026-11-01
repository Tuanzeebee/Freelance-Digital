package repository

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

// kycAccount creates an account with a profile, removed again after the test.
func kycAccount(t *testing.T, pool *pgxpool.Pool) uuid.UUID {
	t.Helper()
	ctx := context.Background()
	id := uuid.New()
	username := "k" + id.String()[:8]
	if err := NewAccountRepository(pool).Create(ctx, &entity.Account{ID: id, Username: username, Email: id.String() + "@example.com"}); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO profiles (id, username, display_name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, id, username, username); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `DELETE FROM kyc_submissions WHERE profile_id=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM kyc_challenges WHERE profile_id=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM kyc_doc_numbers WHERE profile_id=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM profiles WHERE id=$1`, id)
		_, _ = pool.Exec(ctx, `DELETE FROM accounts WHERE id=$1`, id)
	})
	return id
}

func kycSubmission(id uuid.UUID, at time.Time, flags []string) *entity.KYCSubmission {
	return &entity.KYCSubmission{
		ID: uuid.New(), ProfileID: id, DocType: "cccd", FrontKey: "f", BackKey: "b", SelfieKey: "s", SubmittedAt: at,
		DocHashes: []byte(`{"front":"` + id.String() + `"}`), ConsentVersion: entity.KYCConsentVersion, ConsentAt: &at,
		ChallengeCode: "ABC234", ReviewData: []byte{1, 2, 3}, Flags: flags,
	}
}

func TestKYCRepository_SubmissionLifecycle_AgainstPostgres(t *testing.T) {
	pool, _ := onboardingPool(t)
	ctx := context.Background()
	repo := NewKYCRepository(pool)
	owner := kycAccount(t, pool)
	now := time.Now().UTC().Truncate(time.Microsecond)

	sub := kycSubmission(owner, now, []string{entity.KYCFlagQRUnreadable})
	if err := repo.Insert(ctx, sub); err != nil {
		t.Fatalf("insert: %v", err)
	}
	if err := repo.Insert(ctx, kycSubmission(owner, now, nil)); err == nil {
		t.Fatal("a second live submission must hit idx_kyc_one_live")
	}
	got, err := repo.GetByID(ctx, sub.ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if got.ChallengeCode != "ABC234" || len(got.Flags) != 1 || len(got.ReviewData) != 3 {
		t.Fatalf("row = %+v", got)
	}

	other := kycAccount(t, pool)
	if reused, err := repo.ImageReusedByOther(ctx, other, owner.String()); err != nil || !reused {
		t.Fatalf("reused by other = %v err=%v", reused, err)
	}
	if reused, err := repo.ImageReusedByOther(ctx, owner, owner.String()); err != nil || reused {
		t.Fatalf("own photo = %v err=%v", reused, err)
	}

	overdue, err := repo.ListOverdue(ctx, now.Add(time.Minute), 500)
	if err != nil || !hasKYC(overdue, sub.ID) {
		t.Fatalf("overdue = %d err=%v", len(overdue), err)
	}

	// The sweep decides without a reviewer.
	reviewed, err := repo.SetReviewed(ctx, sub.ID, entity.KYCDecision{Status: entity.KYCSubRejected, RejectCode: entity.KYCRejectExpired, At: now})
	if err != nil {
		t.Fatalf("expire: %v", err)
	}
	if reviewed.ReviewedBy != nil || reviewed.ReviewData != nil || reviewed.RejectCode != entity.KYCRejectExpired {
		t.Fatalf("reviewed = %+v", reviewed)
	}
	if n, _, err := repo.RejectionsSince(ctx, owner, now.Add(-time.Hour)); err != nil || n != 0 {
		t.Fatalf("an overdue submission must not count: n=%d err=%v", n, err)
	}
	undeleted, err := repo.ListUndeleted(ctx, 500)
	if err != nil || !hasKYC(undeleted, sub.ID) {
		t.Fatalf("undeleted = %d err=%v", len(undeleted), err)
	}
	if err := repo.MarkImagesDeleted(ctx, sub.ID, now); err != nil {
		t.Fatalf("mark: %v", err)
	}
	if undeleted, _ = repo.ListUndeleted(ctx, 500); hasKYC(undeleted, sub.ID) {
		t.Fatal("marked rows must leave the list")
	}

	reviewer := kycAccount(t, pool)
	next := kycSubmission(owner, now.Add(time.Second), []string{})
	if err := repo.Insert(ctx, next); err != nil {
		t.Fatalf("insert after rejection: %v", err)
	}
	approved, err := repo.SetReviewed(ctx, next.ID, entity.KYCDecision{
		Status: entity.KYCSubApproved, ReviewedBy: reviewer, VerifiedName: "Nguyen Van A", DocNumberHMAC: "hmac-" + owner.String(), At: now,
	})
	if err != nil {
		t.Fatalf("approve: %v", err)
	}
	if approved.DocNumberHMAC == "" || approved.VerifiedName != "Nguyen Van A" || approved.ReviewedBy == nil {
		t.Fatalf("approved = %+v", approved)
	}
	if _, err := repo.SetReviewed(ctx, next.ID, entity.KYCDecision{Status: entity.KYCSubRejected, RejectCode: entity.KYCRejectBlurry, At: now}); err == nil {
		t.Fatal("a decided submission must not change")
	}
}

func TestKYCRepository_Queue_CleanFirstThenFlagged(t *testing.T) {
	pool, _ := onboardingPool(t)
	ctx := context.Background()
	repo := NewKYCRepository(pool)
	now := time.Now().UTC()
	flagged := kycSubmission(kycAccount(t, pool), now.Add(-time.Hour), []string{entity.KYCFlagImageReused})
	clean := kycSubmission(kycAccount(t, pool), now, []string{})
	for _, s := range []*entity.KYCSubmission{flagged, clean} {
		if err := repo.Insert(ctx, s); err != nil {
			t.Fatalf("insert: %v", err)
		}
	}
	rows, err := repo.ListPending(ctx, 500, 0)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	cleanAt, flaggedAt := -1, -1
	for i, s := range rows {
		switch s.ID {
		case clean.ID:
			cleanAt = i
		case flagged.ID:
			flaggedAt = i
		}
	}
	if cleanAt < 0 || flaggedAt < 0 || cleanAt > flaggedAt {
		t.Fatalf("clean at %d, flagged at %d", cleanAt, flaggedAt)
	}
}

func TestKYCRepository_DocNumber_BelongsToOneAccount(t *testing.T) {
	pool, _ := onboardingPool(t)
	ctx := context.Background()
	repo := NewKYCRepository(pool)
	first, second := kycAccount(t, pool), kycAccount(t, pool)
	number := "hmac-" + uuid.NewString()

	if owner, err := repo.DocNumberOwner(ctx, number); err != nil || owner != uuid.Nil {
		t.Fatalf("owner = %s err=%v", owner, err)
	}
	if ok, err := repo.ClaimDocNumber(ctx, number, first); err != nil || !ok {
		t.Fatalf("claim: %v %v", ok, err)
	}
	if ok, err := repo.ClaimDocNumber(ctx, number, first); err != nil || !ok {
		t.Fatalf("the same account may claim it again: %v %v", ok, err)
	}
	if ok, err := repo.ClaimDocNumber(ctx, number, second); err != nil || ok {
		t.Fatalf("another account must not get it: %v %v", ok, err)
	}
	if owner, err := repo.DocNumberOwner(ctx, number); err != nil || owner != first {
		t.Fatalf("owner = %s err=%v", owner, err)
	}
}

func TestKYCRepository_Identity_SharedByNamesakes(t *testing.T) {
	pool, _ := onboardingPool(t)
	ctx := context.Background()
	repo := NewKYCRepository(pool)
	first, second := kycAccount(t, pool), kycAccount(t, pool)
	key := "hmac-" + uuid.NewString()

	for _, account := range []uuid.UUID{first, first, second} {
		if err := repo.RecordIdentity(ctx, key, account); err != nil {
			t.Fatalf("record: %v", err)
		}
	}
	owners, err := repo.IdentityOwners(ctx, key)
	if err != nil || len(owners) != 2 {
		t.Fatalf("owners = %v err=%v", owners, err)
	}
}

func TestKYCRepository_ChallengeLifecycle_AgainstPostgres(t *testing.T) {
	pool, _ := onboardingPool(t)
	ctx := context.Background()
	repo := NewKYCRepository(pool)
	owner := kycAccount(t, pool)
	now := time.Now().UTC()
	ch := &entity.KYCChallenge{
		ID: uuid.New(), ProfileID: owner, Code: "ABC234", HandoffHash: uuid.NewString(),
		ConsentVersion: entity.KYCConsentVersion, ExpiresAt: now.Add(-time.Minute), CreatedAt: now,
	}
	if err := repo.CreateChallenge(ctx, ch); err != nil {
		t.Fatalf("create: %v", err)
	}
	if got, err := repo.GetChallengeByHandoff(ctx, ch.HandoffHash); err != nil || got.ID != ch.ID {
		t.Fatalf("by handoff: %+v err=%v", got, err)
	}
	if n, err := repo.CountChallengesSince(ctx, owner, now.Add(-time.Hour)); err != nil || n != 1 {
		t.Fatalf("count = %d err=%v", n, err)
	}
	if ok, err := repo.ConsumeChallenge(ctx, ch.ID, now); err != nil || ok {
		t.Fatalf("a challenge without a selfie must not be consumed: %v %v", ok, err)
	}
	if ok, err := repo.SetChallengeSelfie(ctx, ch.ID, "key", "hash", now); err != nil || !ok {
		t.Fatalf("selfie: %v %v", ok, err)
	}
	if ok, err := repo.SetChallengeSelfie(ctx, ch.ID, "other", "hash", now); err != nil || ok {
		t.Fatalf("a second selfie must lose: %v %v", ok, err)
	}
	if ok, err := repo.ConsumeChallenge(ctx, ch.ID, now); err != nil || !ok {
		t.Fatalf("consume: %v %v", ok, err)
	}
	if ok, err := repo.ConsumeChallenge(ctx, ch.ID, now); err != nil || ok {
		t.Fatalf("a used challenge must not work twice: %v %v", ok, err)
	}
	stale, err := repo.ListStaleChallenges(ctx, now, 500)
	if err != nil {
		t.Fatalf("stale: %v", err)
	}
	found := false
	for _, c := range stale {
		found = found || (c.ID == ch.ID && c.SelfieKey == "key" && c.UsedAt != nil)
	}
	if !found {
		t.Fatal("the expired challenge must be listed")
	}
	if err := repo.DeleteChallenge(ctx, ch.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := repo.GetChallenge(ctx, ch.ID); err != ErrNotFound {
		t.Fatalf("err = %v", err)
	}
}

func hasKYC(rows []entity.KYCSubmission, id uuid.UUID) bool {
	for _, s := range rows {
		if s.ID == id {
			return true
		}
	}
	return false
}
