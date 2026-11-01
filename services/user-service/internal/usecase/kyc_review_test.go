package usecase

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func (fx *kycFixture) passportInput() SubmitInput {
	in := fx.validInput()
	in.DocType, in.Back = "passport", nil
	return in
}

func (fx *kycFixture) submit(t *testing.T) *entity.KYCSubmission {
	t.Helper()
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput())
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	return sub
}

func TestKYCSubmit_RequiresEveryImageAndRealDeclaration(t *testing.T) {
	fx := newKYCFixture(t)
	noBack := fx.validInput()
	noBack.Back = nil
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, noBack); !errors.Is(err, ErrKYCMissingImage) {
		t.Fatalf("cccd without back err = %v", err)
	}
	badName := fx.validInput()
	badName.DeclaredName = " "
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, badName); !errors.Is(err, ErrKYCDeclaredName) {
		t.Fatalf("empty name err = %v", err)
	}
	badDOB := fx.validInput()
	badDOB.DeclaredDOB = "2999-01-01"
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, badDOB); !errors.Is(err, ErrKYCDeclaredDOB) {
		t.Fatalf("future birth date err = %v", err)
	}
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.passportInput())
	if err != nil {
		t.Fatalf("a passport has no back side: %v", err)
	}
	if sub.ConsentVersion != entity.KYCConsentVersion || sub.ConsentAt == nil || sub.ChallengeCode != "ABC234" {
		t.Fatalf("consent or code not carried over: %+v", sub)
	}
}

func TestKYCSubmit_WhileUnderReview_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	fx.submit(t)
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput()); !errors.Is(err, ErrKYCAlreadyPending) {
		t.Fatalf("err = %v, want ErrKYCAlreadyPending", err)
	}
}

func TestKYCSubmit_VerifiedAccount_KeepsBadgeUntilDocumentExpires(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	admin := uuid.New()
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: admin, Approved: true, ChecksConfirmed: true, DocNumber: "079203001234", FullName: "Nguyen Van A", DocExpiresOn: "2099-01-31"}); err != nil {
		t.Fatalf("review: %v", err)
	}
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput()); !errors.Is(err, ErrKYCAlreadyApproved) {
		t.Fatalf("err = %v, want ErrKYCAlreadyApproved", err)
	}
	p, _ := fx.profiles.GetByAccountID(context.Background(), fx.owner.ID)
	if p.KYCStatus != entity.KYCApproved {
		t.Fatalf("the refused submit must not touch the badge: %s", p.KYCStatus)
	}

	past := time.Now().Add(-48 * time.Hour)
	fx.kyc.rows[sub.ID].DocExpiresOn = &past
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput()); err != nil {
		t.Fatalf("an expired document may be replaced: %v", err)
	}
}

func TestKYCSubmit_AfterRejection_Allowed(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: uuid.New(), RejectCode: entity.KYCRejectBlurry}); err != nil {
		t.Fatalf("reject: %v", err)
	}
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput()); err != nil {
		t.Fatalf("resubmit: %v", err)
	}
}

func TestKYCReview_OwnSubmission_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	_, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: fx.owner.ID, Approved: true, ChecksConfirmed: true, DocNumber: "079203001234", FullName: "Nguyen Van A"})
	if !errors.Is(err, ErrKYCSelfReview) {
		t.Fatalf("err = %v, want ErrKYCSelfReview", err)
	}
	if len(fx.store.objects) != 3 {
		t.Fatal("a refused review must keep the images")
	}
}

func TestKYCReview_InvalidDecision_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	admin := uuid.New()
	cases := map[string]struct {
		in   ReviewInput
		want error
	}{
		"approve without a name":  {ReviewInput{Approved: true, ChecksConfirmed: true, FullName: " "}, ErrKYCInvalidName},
		"control char in name":    {ReviewInput{Approved: true, ChecksConfirmed: true, FullName: "Nguyen\x00Van"}, ErrKYCInvalidName},
		"bad expiry format":       {ReviewInput{Approved: true, ChecksConfirmed: true, FullName: "Nguyen Van A", DocExpiresOn: "31/01/2099"}, ErrKYCInvalidExpiry},
		"expired document":        {ReviewInput{Approved: true, ChecksConfirmed: true, FullName: "Nguyen Van A", DocExpiresOn: "2001-01-01"}, ErrKYCInvalidExpiry},
		"reject without a code":   {ReviewInput{}, ErrKYCInvalidRejectCode},
		"other without a reason":  {ReviewInput{RejectCode: entity.KYCRejectOther, Reason: " "}, ErrKYCInvalidReason},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			tc.in.SubmissionID, tc.in.ReviewedBy = sub.ID, admin
			if _, err := fx.uc.Review(context.Background(), tc.in); !errors.Is(err, tc.want) {
				t.Fatalf("err = %v, want %v", err, tc.want)
			}
		})
	}
}

func TestKYCReview_Reject_ClearsImagesAndShowsCode(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: uuid.New(), RejectCode: entity.KYCRejectOther, Reason: "Sai loại giấy tờ"}); err != nil {
		t.Fatalf("reject: %v", err)
	}
	if len(fx.store.objects) != 0 {
		t.Fatal("rejected originals must be deleted")
	}
	view, err := fx.uc.GetOwn(context.Background(), fx.owner.ID)
	if err != nil {
		t.Fatalf("own: %v", err)
	}
	if view.RejectCode != entity.KYCRejectOther || view.RejectReason != "Sai loại giấy tờ" {
		t.Fatalf("view = %+v", view)
	}
}

func TestKYCReview_UnknownSubmission_NotFound(t *testing.T) {
	fx := newKYCFixture(t)
	_, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: uuid.New(), ReviewedBy: uuid.New(), RejectCode: entity.KYCRejectBlurry})
	if !errors.Is(err, ErrKYCNotFound) {
		t.Fatalf("err = %v, want ErrKYCNotFound", err)
	}
}

func TestKYCListPending_NamesTheApplicantAndSides(t *testing.T) {
	fx := newKYCFixture(t)
	fx.submit(t)
	items, err := fx.uc.ListPending(context.Background(), 20, 0)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(items) != 1 || items[0].Username != "kyc-user" || items[0].AccountID != fx.owner.ID {
		t.Fatalf("items = %+v", items)
	}
	if got := items[0].Sides; len(got) != 3 || got[0] != "back" || got[1] != "front" || got[2] != "selfie" {
		t.Fatalf("sides = %v", got)
	}
}
