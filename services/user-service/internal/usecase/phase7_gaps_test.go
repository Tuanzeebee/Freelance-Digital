package usecase

// Phase 7 hardening: targeted tests for branches the feature-phase tests
// didn't reach (DoD §10: usecase coverage ≥ 80%).

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func TestListCatalog_ReturnsActiveOnly(t *testing.T) {
	fx := newProfileFixture(t)
	fx.skills.addSkill("live", true)
	fx.skills.addSkill("dead", false)

	skills, err := fx.uc.ListCatalog(context.Background())
	if err != nil {
		t.Fatalf("ListCatalog: %v", err)
	}
	if len(skills) != 1 || skills[0].Slug != "live" {
		t.Errorf("catalog = %+v, want only the active skill", skills)
	}
}

func TestGetPublicProfiles_SkipsUnknownIDs(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "known-ref", entity.VisibilityPrivate) // visibility ignored internally
	p.KYCStatus = entity.KYCApproved
	if err := fx.profiles.Update(context.Background(), p); err != nil {
		t.Fatalf("update: %v", err)
	}
	ghost, _ := uuid.NewV7()

	refs, err := fx.uc.GetPublicProfiles(context.Background(), []uuid.UUID{p.ID, ghost})
	if err != nil {
		t.Fatalf("GetPublicProfiles: %v", err)
	}
	if len(refs) != 1 || refs[0].Username != "known-ref" || !refs[0].KYCVerified {
		t.Errorf("refs = %+v, want one verified known-ref", refs)
	}
}

func TestListSkillsByProfiles_Passthrough(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "batch-skill", entity.VisibilityPublic)
	id := fx.skills.addSkill("golang", true)
	if _, err := fx.uc.SetSkills(context.Background(), p.ID, []string{"FREELANCER"}, []SkillInput{{SkillID: id}}); err != nil {
		t.Fatalf("seed: %v", err)
	}
	byID, err := fx.uc.ListSkillsByProfiles(context.Background(), []uuid.UUID{p.ID})
	if err != nil || len(byID[p.ID]) != 1 {
		t.Fatalf("byID = %+v err = %v", byID, err)
	}
}

func TestValidateProfileInput_EdgeBranches(t *testing.T) {
	long := strings.Repeat("x", 1001)
	longHead := strings.Repeat("h", 161)
	longName := strings.Repeat("n", 101)
	badLang := []string{strings.Repeat("l", 36)}
	manyLangs := make([]string, 11)
	for i := range manyLangs {
		manyLangs[i] = "vi"
	}
	cases := []struct {
		name string
		in   UpdateProfileInput
	}{
		{"bio too long", UpdateProfileInput{Bio: &long}},
		{"headline too long", UpdateProfileInput{Headline: &longHead}},
		{"display_name too long", UpdateProfileInput{DisplayName: &longName}},
		{"bad country", UpdateProfileInput{Country: strp("Việt Nam")}},
		{"too many languages", UpdateProfileInput{Languages: &manyLangs}},
		{"bad language entry", UpdateProfileInput{Languages: &badLang}},
		{"negative rate", UpdateProfileInput{HourlyRate: strp("-5")}},
		{"non-numeric rate", UpdateProfileInput{HourlyRate: strp("abc")}},
		{"bad availability", UpdateProfileInput{Availability: strp("sleeping")}},
		{"bad visibility", UpdateProfileInput{Visibility: strp("stealth")}},
	}
	for _, tc := range cases {
		err := validateProfileInput(&tc.in, []string{"FREELANCER"})
		if !errors.Is(err, ErrValidation) {
			t.Errorf("%s: err = %v, want ErrValidation", tc.name, err)
		}
	}
	// clearing a rate is allowed for any role
	if err := validateProfileInput(&UpdateProfileInput{HourlyRate: strp("")}, []string{"CLIENT"}); err != nil {
		t.Errorf("clearing rate: %v", err)
	}
}

func TestMaskID_ShortValues(t *testing.T) {
	if got := maskID("123"); got != "***" {
		t.Errorf("maskID(123) = %q", got)
	}
	if got := maskID("079203001234"); got != "********1234" {
		t.Errorf("maskID = %q", got)
	}
}

func TestKYCListPending_RedactsAndPages(t *testing.T) {
	fx := newKYCFixture(t)
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: fx.docPNG})
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	body, _ := json.Marshal(OCRCompletedEvent{SubmissionID: sub.ID, Confidence: 0.9,
		Fields: json.RawMessage(`{"id_number":"079203009999"}`)})
	if err := fx.uc.HandleOCRCompleted(context.Background(), body); err != nil {
		t.Fatalf("ocr: %v", err)
	}

	pending, err := fx.uc.ListPending(context.Background(), 0, -1) // defaults kick in
	if err != nil {
		t.Fatalf("ListPending: %v", err)
	}
	if len(pending) != 1 || pending[0].Status != entity.KYCSubAIPassed {
		t.Fatalf("pending = %+v", pending)
	}
	if strings.Contains(string(pending[0].OCRResult), "079203009999") {
		t.Error("admin queue view must be redacted too")
	}
}

func TestKYCGetOwn_NoSubmission_NotFound(t *testing.T) {
	fx := newKYCFixture(t)
	if _, err := fx.uc.GetOwn(context.Background(), fx.owner.ID); !errors.Is(err, ErrKYCNotFound) {
		t.Fatalf("err = %v, want ErrKYCNotFound", err)
	}
}

func TestKYCAdminImage_MissingSide_NotFound(t *testing.T) {
	fx := newKYCFixture(t)
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: fx.docPNG})
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if _, err := fx.uc.AdminImage(context.Background(), sub.ID, "back", "admin"); !errors.Is(err, ErrKYCNotFound) {
		t.Fatalf("missing side err = %v, want ErrKYCNotFound", err)
	}
	ghost, _ := uuid.NewV7()
	if _, err := fx.uc.AdminImage(context.Background(), ghost, "front", "admin"); !errors.Is(err, ErrKYCNotFound) {
		t.Fatalf("unknown submission err = %v, want ErrKYCNotFound", err)
	}
}

func TestKYCSubmit_BadDocTypeAndMissingFront(t *testing.T) {
	fx := newKYCFixture(t)
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "drivers-license", Front: fx.docPNG}); !errors.Is(err, ErrKYCBadDocType) {
		t.Fatalf("doc type err = %v", err)
	}
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("missing front err = %v", err)
	}
}

func TestHandleEvents_BadPayloads(t *testing.T) {
	rfx := newReviewFixture(t)
	if err := rfx.uc.HandleEscrowCompleted(context.Background(), []byte("{not json")); err == nil {
		t.Error("escrow.completed: bad json must error (→ redelivery once, then drop)")
	}
	if err := rfx.uc.HandleEscrowCompleted(context.Background(), []byte(`{"escrow_id":"00000000-0000-0000-0000-000000000000"}`)); err == nil {
		t.Error("escrow.completed: missing ids must error (M05 contract)")
	}
	if err := rfx.uc.HandleReviewHidden(context.Background(), []byte("{not json")); err == nil {
		t.Error("review_hidden: bad json must error")
	}
	// unknown review id is an ack, not an error (replay-safe)
	ghost, _ := uuid.NewV7()
	body, _ := json.Marshal(ReviewHiddenEvent{ReviewID: ghost})
	if err := rfx.uc.HandleReviewHidden(context.Background(), body); err != nil {
		t.Errorf("unknown review must ack: %v", err)
	}

	pfx := newPortfolioFixture(t)
	if err := pfx.uc.HandleAssetListed(context.Background(), []byte("{bad")); err == nil {
		t.Error("asset.listed: bad json must error")
	}
	if err := pfx.uc.HandleAssetDelisted(context.Background(), []byte(`{"asset_id":"00000000-0000-0000-0000-000000000000"}`)); err == nil {
		t.Error("asset.delisted: missing ids must error")
	}
	if err := pfx.uc.HandleNFTTransferred(context.Background(), []byte(`{"nft_contract":""}`)); err == nil {
		t.Error("nft.transferred: missing contract must error")
	}

	kfx := newKYCFixture(t)
	if err := kfx.uc.HandleOCRCompleted(context.Background(), []byte("{bad")); err == nil {
		t.Error("ocr_completed: bad json must error")
	}
	if err := kfx.uc.HandleAdminReviewed(context.Background(), []byte("{bad")); err == nil {
		t.Error("admin_reviewed: bad json must error")
	}
}

func TestListReviews_LimitsAndVisibility(t *testing.T) {
	fx := newReviewFixture(t)
	// private reviewee: stranger 404, owner ok
	fx.seller.Visibility = entity.VisibilityPrivate
	if err := fx.profiles.Update(context.Background(), fx.seller); err != nil {
		t.Fatalf("set private: %v", err)
	}
	if _, err := fx.uc.ListReviews(context.Background(), "seller-user", uuid.Nil, 0, -1); !errors.Is(err, ErrProfileNotFound) {
		t.Fatalf("stranger err = %v, want ErrProfileNotFound", err)
	}
	if _, err := fx.uc.ListReviews(context.Background(), "seller-user", fx.seller.ID, 1000, -3); err != nil {
		t.Fatalf("owner with wild paging: %v", err)
	}
	if _, err := fx.uc.ListReviews(context.Background(), "nobody-here", uuid.Nil, 20, 0); !errors.Is(err, ErrProfileNotFound) {
		t.Fatalf("unknown username err = %v", err)
	}
}

func TestGetOwn_UnknownProfile_NotFound(t *testing.T) {
	fx := newProfileFixture(t)
	ghost, _ := uuid.NewV7()
	if _, err := fx.uc.GetOwn(context.Background(), ghost); !errors.Is(err, ErrProfileNotFound) {
		t.Fatalf("err = %v, want ErrProfileNotFound", err)
	}
}

func TestAvatarURLs_WithStoredKey(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "with-avatar", entity.VisibilityPublic)
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 100, 100))); err != nil {
		t.Fatalf("png: %v", err)
	}
	if _, err := fx.uc.UploadAvatar(context.Background(), p.ID, []string{"FREELANCER"}, buf.Bytes()); err != nil {
		t.Fatalf("upload: %v", err)
	}
	pub, err := fx.uc.GetPublic(context.Background(), "with-avatar", uuid.Nil)
	if err != nil {
		t.Fatalf("GetPublic: %v", err)
	}
	if len(pub.AvatarURLs) != 3 || !strings.HasPrefix(pub.AvatarURLs["md"], "mem://avatars/") {
		t.Errorf("avatar urls = %+v", pub.AvatarURLs)
	}
}
