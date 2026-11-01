package usecase

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/makiuchi-d/gozxing"
	"github.com/makiuchi-d/gozxing/qrcode"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

const sampleCardQR = "079203001234|123456789|Nguyễn Văn An|01021999|Nam|12 Lê Lợi, Quận 1|15082021"

// cardPNG is a photo-sized image carrying the given QR.
func cardPNG(t *testing.T, text string) []byte {
	t.Helper()
	matrix, err := qrcode.NewQRCodeWriter().Encode(text, gozxing.BarcodeFormat_QR_CODE, 300, 300, map[gozxing.EncodeHintType]interface{}{gozxing.EncodeHintType_CHARACTER_SET: "UTF-8"})
	if err != nil {
		t.Fatalf("encode: %v", err)
	}
	canvas := image.NewRGBA(image.Rect(0, 0, 900, 570))
	draw.Draw(canvas, canvas.Bounds(), image.NewUniform(color.White), image.Point{}, draw.Src)
	for y := 0; y < matrix.GetHeight(); y++ {
		for x := 0; x < matrix.GetWidth(); x++ {
			if matrix.Get(x, y) {
				canvas.Set(560+x, 40+y, color.Black)
			}
		}
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, canvas); err != nil {
		t.Fatalf("png: %v", err)
	}
	return buf.Bytes()
}

func (fx *kycFixture) otherAccount(t *testing.T, username string) uuid.UUID {
	t.Helper()
	p := &entity.Profile{ID: uuid.New(), Username: username, Visibility: entity.VisibilityPublic}
	if err := fx.profiles.Create(context.Background(), p); err != nil {
		t.Fatalf("seed: %v", err)
	}
	return p.ID
}

func (fx *kycFixture) reject(t *testing.T, id uuid.UUID) {
	t.Helper()
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: id, ReviewedBy: uuid.New(), RejectCode: entity.KYCRejectBlurry}); err != nil {
		t.Fatalf("reject: %v", err)
	}
}

func queueItem(t *testing.T, fx *kycFixture, id uuid.UUID) KYCQueueItem {
	t.Helper()
	items, err := fx.uc.ListPending(context.Background(), 50, 0)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	for _, item := range items {
		if item.SubmissionID == id {
			return item
		}
	}
	t.Fatalf("%s not in the queue", id)
	return KYCQueueItem{}
}

// ---- the selfie challenge ----

func TestStartChallenge_StaleConsent_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	if _, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, "old"); !errors.Is(err, ErrKYCConsentRequired) {
		t.Fatalf("err = %v", err)
	}
}

func TestStartChallenge_IssuesCodeAndPhoneLink(t *testing.T) {
	fx := newKYCFixture(t)
	start, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, entity.KYCConsentVersion)
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	if len(start.Code) != kycCodeLen || strings.ContainsAny(start.Code, "01OI") {
		t.Fatalf("code %q must be easy to read off a photo", start.Code)
	}
	prefix := "https://prova.test/kyc-selfie#"
	if !strings.HasPrefix(start.HandoffURL, prefix) {
		t.Fatalf("link = %q: the token belongs in the fragment", start.HandoffURL)
	}
	token := strings.TrimPrefix(start.HandoffURL, prefix)
	stored := fx.kyc.challenges[start.ChallengeID]
	if stored.HandoffHash == token || strings.Contains(stored.HandoffHash, token) {
		t.Fatal("the phone link token must be stored hashed")
	}
	if _, err := base64.StdEncoding.DecodeString(start.QRPNG); err != nil || start.QRPNG == "" {
		t.Fatalf("qr: %v", err)
	}
}

func TestStartChallenge_WhileUnderReview_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	fx.submit(t)
	if _, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, entity.KYCConsentVersion); !errors.Is(err, ErrKYCAlreadyPending) {
		t.Fatalf("err = %v", err)
	}
}

func TestStartChallenge_TooManyInADay_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	for i := 0; i < kycChallengesPerDay; i++ {
		if _, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, entity.KYCConsentVersion); err != nil {
			t.Fatalf("start %d: %v", i, err)
		}
	}
	if _, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, entity.KYCConsentVersion); !errors.Is(err, ErrKYCChallengeLimit) {
		t.Fatalf("err = %v", err)
	}
}

func TestHandoff_LinkWorksOnceAndRevealsOnlyTheCode(t *testing.T) {
	fx := newKYCFixture(t)
	start, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, entity.KYCConsentVersion)
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	token := start.HandoffURL[strings.Index(start.HandoffURL, "#")+1:]
	state, err := fx.uc.HandoffState(context.Background(), token)
	if err != nil || state.Code != start.Code || state.Captured {
		t.Fatalf("state = %+v err=%v", state, err)
	}
	if err := fx.uc.UploadHandoffSelfie(context.Background(), token, fx.docPNG); err != nil {
		t.Fatalf("upload: %v", err)
	}
	if err := fx.uc.UploadHandoffSelfie(context.Background(), token, fx.docPNG); !errors.Is(err, ErrKYCChallengeInvalid) {
		t.Fatalf("second upload err = %v", err)
	}
	own, err := fx.uc.ChallengeState(context.Background(), fx.owner.ID, start.ChallengeID)
	if err != nil || !own.Captured {
		t.Fatalf("the desktop must see the capture: %+v err=%v", own, err)
	}
}

func TestHandoff_UnknownOrExpiredToken_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	if _, err := fx.uc.HandoffState(context.Background(), "nope"); !errors.Is(err, ErrKYCChallengeInvalid) {
		t.Fatalf("unknown err = %v", err)
	}
	start, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, entity.KYCConsentVersion)
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	fx.uc.now = func() time.Time { return time.Now().UTC().Add(kycChallengeTTL + time.Minute) }
	token := start.HandoffURL[strings.Index(start.HandoffURL, "#")+1:]
	if err := fx.uc.UploadHandoffSelfie(context.Background(), token, fx.docPNG); !errors.Is(err, ErrKYCChallengeInvalid) {
		t.Fatalf("expired err = %v", err)
	}
}

func TestSubmit_ChallengeMustBeCapturedOwnAndUnused(t *testing.T) {
	fx := newKYCFixture(t)

	notTaken, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, entity.KYCConsentVersion)
	if err != nil {
		t.Fatalf("start: %v", err)
	}
	in := fx.validInput()
	in.ChallengeID = notTaken.ChallengeID
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, in); !errors.Is(err, ErrKYCChallengeInvalid) {
		t.Fatalf("no selfie err = %v", err)
	}

	in = fx.validInput()
	in.ChallengeID = fx.captured(fx.otherAccount(t, "stranger")).ID
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, in); !errors.Is(err, ErrKYCChallengeInvalid) {
		t.Fatalf("someone else's selfie err = %v", err)
	}

	in = fx.validInput()
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	fx.reject(t, sub.ID)
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, in); !errors.Is(err, ErrKYCChallengeInvalid) {
		t.Fatalf("a used code must not work twice: %v", err)
	}
}

func TestSubmit_FailedTransaction_KeepsSelfieForRetry(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.validInput()
	in.Back = []byte("not an image")
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, in); err == nil {
		t.Fatal("a bad image must fail")
	}
	if len(fx.store.objects) != 1 {
		t.Fatalf("objects = %d, want only the selfie", len(fx.store.objects))
	}
	in.Back = fx.docPNG
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, in); err != nil {
		t.Fatalf("retry: %v", err)
	}
}

// ---- automatic checks ----

func TestChecks_QRAgreesWithDeclaration_CleanAndNumberNeverStored(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.validInput()
	in.Front = cardPNG(t, sampleCardQR)
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	item := queueItem(t, fx, sub.ID)
	if len(item.Flags) != 0 {
		t.Fatalf("flags = %v", item.Flags)
	}
	if item.Review == nil || item.Review.ReadName != "Nguyễn Văn An" || item.Review.ReadLast4 != "1234" {
		t.Fatalf("review = %+v", item.Review)
	}
	if item.NameConsistent == nil || !*item.NameConsistent || item.DOBConsistent == nil || !*item.DOBConsistent {
		t.Fatal("name and date of birth must be consistent")
	}
	if item.NeedsDocNumber {
		t.Fatal("the QR gave the number")
	}
	stored := fx.kyc.rows[sub.ID]
	if bytes.Contains(stored.ReviewData, []byte("Nguy")) || strings.Contains(stored.DocNumberHMAC, "079203001234") {
		t.Fatal("review data must be encrypted and the number never stored")
	}
	if strings.Contains(string(item.Review.ReadLast4+item.Review.ReadName), "079203001234") {
		t.Fatal("the reviewer must not get the full number")
	}
}

func TestChecks_DeclarationDiffersFromCard_Flagged(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.validInput()
	in.Front = cardPNG(t, sampleCardQR)
	in.DeclaredName = "Trần Thị Bình"
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	item := queueItem(t, fx, sub.ID)
	if len(item.Flags) != 1 || item.Flags[0] != entity.KYCFlagDeclaredMismatch {
		t.Fatalf("flags = %v", item.Flags)
	}
	if item.NameConsistent == nil || *item.NameConsistent {
		t.Fatal("the name must be marked inconsistent")
	}
}

func TestChecks_DeclaredNumberDiffersFromCard_Flagged(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.validInput()
	in.Front = cardPNG(t, sampleCardQR)
	in.DeclaredNumber = "079203009999"
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	item := queueItem(t, fx, sub.ID)
	if len(item.Flags) != 1 || item.Flags[0] != entity.KYCFlagDeclaredMismatch {
		t.Fatalf("flags = %v", item.Flags)
	}
	if fx.kyc.rows[sub.ID].DocNumberHMAC != fx.uc.numberHMAC("079203001234") {
		t.Fatal("the number kept must be the card's, not the declared one")
	}
}

func TestChecks_UnreadCard_DeclaredNumberOfAnotherAccount_Flagged(t *testing.T) {
	fx := newKYCFixture(t)
	fx.kyc.docOwners[fx.uc.numberHMAC("079203001234")] = uuid.New()
	sub := fx.submit(t)
	item := queueItem(t, fx, sub.ID)
	if len(item.Flags) != 2 || item.Flags[0] != entity.KYCFlagQRUnreadable || item.Flags[1] != entity.KYCFlagDocNumberReused {
		t.Fatalf("flags = %v", item.Flags)
	}
	if !item.NeedsDocNumber || fx.kyc.rows[sub.ID].DocNumberHMAC != "" {
		t.Fatal("a typed number must not stand in for one read from the document")
	}
}

func TestChecks_PassportNumberOfAnotherAccount_Flagged(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.passportInput()
	in.DeclaredNumber = "b 1234567"
	fx.kyc.docOwners[fx.uc.numberHMAC("B1234567")] = uuid.New()
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if got := queueItem(t, fx, sub.ID).Flags; len(got) != 1 || got[0] != entity.KYCFlagDocNumberReused {
		t.Fatalf("flags = %v", got)
	}
}

func TestSubmit_DeclaredNumberMalformed_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	for _, number := range []string{"", "12345", "07920300123X"} {
		in := fx.validInput()
		in.DeclaredNumber = number
		if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, in); !errors.Is(err, ErrKYCDeclaredNumber) {
			t.Fatalf("%q err = %v", number, err)
		}
	}
}

func TestSubmit_DeclaredExpiryMissingOrPast_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	for _, expiry := range []string{"", "01/02/2099", "2020-02-01", fx.uc.now().Format(time.DateOnly)} {
		in := fx.validInput()
		in.DeclaredExpiry = expiry
		if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, in); !errors.Is(err, ErrKYCDeclaredExpiry) {
			t.Fatalf("%q err = %v", expiry, err)
		}
	}
}

func TestSubmit_DeclaredValuesReachTheReviewerEncrypted(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.validInput()
	in.DeclaredNumber = "0792 0300 1234"
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	review := queueItem(t, fx, sub.ID).Review
	if review == nil || review.DeclaredNumber != "079203001234" || review.DeclaredExpiry != "2099-02-01" || review.DeclaredNoExpiry {
		t.Fatalf("review = %+v", review)
	}
	if bytes.Contains(fx.kyc.rows[sub.ID].ReviewData, []byte("079203001234")) {
		t.Fatal("the declared number must be encrypted at rest")
	}
}

func TestSubmit_NoExpiryDeclared_NeedsNoDate(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.validInput()
	in.DeclaredExpiry = "2020-02-01"
	in.DeclaredNoExpiry = true
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	review := queueItem(t, fx, sub.ID).Review
	if review == nil || !review.DeclaredNoExpiry || review.DeclaredExpiry != "" {
		t.Fatalf("review = %+v", review)
	}
}

func TestChecks_NoQR_FlaggedOnlyForCCCD(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	item := queueItem(t, fx, sub.ID)
	if len(item.Flags) != 1 || item.Flags[0] != entity.KYCFlagQRUnreadable || !item.NeedsDocNumber {
		t.Fatalf("item = %+v", item)
	}
	fx.reject(t, sub.ID)
	passport, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.passportInput())
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if got := queueItem(t, fx, passport.ID).Flags; len(got) != 0 {
		t.Fatalf("a passport has no QR to miss: %v", got)
	}
}

func TestChecks_NoQRDeclared_FlaggedForTheReviewer(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.validInput()
	in.NoQR = true
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	item := queueItem(t, fx, sub.ID)
	if len(item.Flags) != 1 || item.Flags[0] != entity.KYCFlagQRNoneDeclared || !item.NeedsDocNumber {
		t.Fatalf("item = %+v", item)
	}
}

func TestChecks_NoQRDeclaredButCardRead_UsesTheCard(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.validInput()
	in.Front = cardPNG(t, sampleCardQR)
	in.NoQR = true
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	item := queueItem(t, fx, sub.ID)
	if len(item.Flags) != 0 || item.NeedsDocNumber {
		t.Fatalf("the claim must not skip the check: %+v", item)
	}
}

func TestChecks_UnknownQR_FlaggedEvenIfDeclaredNone(t *testing.T) {
	fx := newKYCFixture(t)
	in := fx.validInput()
	in.Front = cardPNG(t, "https://example.com/promo")
	in.NoQR = true
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	item := queueItem(t, fx, sub.ID)
	if len(item.Flags) != 1 || item.Flags[0] != entity.KYCFlagQRUnknownFormat || !item.NeedsDocNumber {
		t.Fatalf("item = %+v", item)
	}
}

func TestChecks_SamePhotoFromAnotherAccount_Flagged(t *testing.T) {
	fx := newKYCFixture(t)
	first := fx.submit(t)
	other := fx.otherAccount(t, "other")
	in := fx.validInput()
	in.ChallengeID = fx.captured(other).ID
	second, err := fx.uc.Submit(context.Background(), other, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if !strings.Contains(strings.Join(queueItem(t, fx, second.ID).Flags, ","), entity.KYCFlagImageReused) {
		t.Fatalf("flags = %v", fx.kyc.rows[second.ID].Flags)
	}
	if strings.Contains(strings.Join(queueItem(t, fx, first.ID).Flags, ","), entity.KYCFlagImageReused) {
		t.Fatal("the first submission had nothing to collide with")
	}
}

func TestChecks_NumberOwnedByAnotherAccount_FlaggedAndNotApprovable(t *testing.T) {
	fx := newKYCFixture(t)
	front := cardPNG(t, sampleCardQR)
	in := fx.validInput()
	in.Front = front
	first, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	approve := ReviewInput{SubmissionID: first.ID, ReviewedBy: uuid.New(), Approved: true, ChecksConfirmed: true, FullName: "Nguyễn Văn An"}
	if _, err := fx.uc.Review(context.Background(), approve); err != nil {
		t.Fatalf("approve: %v", err)
	}

	thief := fx.otherAccount(t, "thief")
	in = fx.validInput()
	in.Front = cardPNG(t, sampleCardQR+"|") // a fresh photo of the same card
	in.ChallengeID = fx.captured(thief).ID
	second, err := fx.uc.Submit(context.Background(), thief, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if !strings.Contains(strings.Join(queueItem(t, fx, second.ID).Flags, ","), entity.KYCFlagDocNumberReused) {
		t.Fatal("the reuse must be flagged")
	}
	approve.SubmissionID = second.ID
	if _, err := fx.uc.Review(context.Background(), approve); !errors.Is(err, ErrKYCDocInUse) {
		t.Fatalf("err = %v, want ErrKYCDocInUse", err)
	}
	if got := fx.kyc.rows[second.ID].Status; got != entity.KYCSubPending {
		t.Fatalf("status = %s: the submission must stay open", got)
	}
}

// approved verifies an account with the given document, the way a reviewer would.
func (fx *kycFixture) approved(t *testing.T, account uuid.UUID, in SubmitInput, review ReviewInput) {
	t.Helper()
	in.ChallengeID = fx.captured(account).ID
	sub, err := fx.uc.Submit(context.Background(), account, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	review.SubmissionID, review.ReviewedBy, review.Approved, review.ChecksConfirmed = sub.ID, uuid.New(), true, true
	if review.FullName == "" {
		review.FullName = in.DeclaredName
	}
	if _, err := fx.uc.Review(context.Background(), review); err != nil {
		t.Fatalf("approve: %v", err)
	}
}

func TestChecks_OldNumberHeldByAnotherAccount_FlaggedAndNotApprovable(t *testing.T) {
	fx := newKYCFixture(t)
	cmnd := fx.validInput()
	cmnd.DocType, cmnd.DeclaredNumber = "cmnd", "123456789"
	fx.approved(t, fx.owner.ID, cmnd, ReviewInput{DocNumber: "123456789"})

	second := fx.otherAccount(t, "second")
	in := fx.validInput()
	in.Front = cardPNG(t, sampleCardQR)
	in.ChallengeID = fx.captured(second).ID
	sub, err := fx.uc.Submit(context.Background(), second, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if item := queueItem(t, fx, sub.ID); !slices.Contains(item.Flags, entity.KYCFlagDocNumberReused) {
		t.Fatalf("flags = %v", item.Flags)
	}
	_, err = fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: uuid.New(), Approved: true, ChecksConfirmed: true, FullName: "Nguyễn Văn An"})
	if !errors.Is(err, ErrKYCDocInUse) {
		t.Fatalf("err = %v, want ErrKYCDocInUse", err)
	}
}

func TestReview_OldNumberReadInBrowser_HeldForTheAccount(t *testing.T) {
	fx := newKYCFixture(t)
	fx.approved(t, fx.owner.ID, fx.validInput(), ReviewInput{DocNumber: "079203001234", OldDocNumber: "123 456 789"})
	owner, err := fx.kyc.DocNumberOwner(context.Background(), fx.uc.numberHMAC("123456789"))
	if err != nil || owner != fx.owner.ID {
		t.Fatalf("owner = %s err=%v", owner, err)
	}
}

func TestReview_OldNumberMalformed_Refused(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	_, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: uuid.New(), Approved: true, ChecksConfirmed: true, FullName: "An", DocNumber: "079203001234", OldDocNumber: "12"})
	if !errors.Is(err, ErrKYCInvalidDocNumber) {
		t.Fatalf("err = %v", err)
	}
}

func TestChecks_SameNameAndBirthOnAnotherDocument_WarnsButApprovable(t *testing.T) {
	fx := newKYCFixture(t)
	fx.approved(t, fx.owner.ID, fx.validInput(), ReviewInput{DocNumber: "079203001234"})

	second := fx.otherAccount(t, "second")
	passport := fx.validInput()
	passport.DocType, passport.DeclaredNumber, passport.DeclaredName = "passport", "B1234567", "NGUYEN VAN AN"
	passport.ChallengeID = fx.captured(second).ID
	sub, err := fx.uc.Submit(context.Background(), second, passport)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	item := queueItem(t, fx, sub.ID)
	if !slices.Contains(item.Flags, entity.KYCFlagSamePerson) || slices.Contains(item.Flags, entity.KYCFlagDocNumberReused) {
		t.Fatalf("flags = %v", item.Flags)
	}
	if len(item.Related) != 1 || item.Related[0].AccountID != fx.owner.ID || item.Related[0].Flag != entity.KYCFlagSamePerson || item.Related[0].Username != fx.owner.Username {
		t.Fatalf("related = %+v", item.Related)
	}
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: uuid.New(), Approved: true, ChecksConfirmed: true, FullName: "NGUYEN VAN AN", DocNumber: "B1234567"}); err != nil {
		t.Fatalf("a namesake must stay approvable: %v", err)
	}
}

func TestChecks_SameNameOtherBirthDate_NotFlagged(t *testing.T) {
	fx := newKYCFixture(t)
	fx.approved(t, fx.owner.ID, fx.validInput(), ReviewInput{DocNumber: "079203001234"})
	second := fx.otherAccount(t, "second")
	in := fx.validInput()
	in.DocType, in.DeclaredNumber, in.DeclaredDOB = "passport", "B1234567", "2000-02-01"
	in.ChallengeID = fx.captured(second).ID
	sub, err := fx.uc.Submit(context.Background(), second, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if item := queueItem(t, fx, sub.ID); len(item.Related) != 0 {
		t.Fatalf("related = %+v", item.Related)
	}
}

func TestQueue_AccountApprovedAfterSubmission_StillShown(t *testing.T) {
	fx := newKYCFixture(t)
	second := fx.otherAccount(t, "second")
	in := fx.validInput()
	in.ChallengeID = fx.captured(second).ID
	waiting, err := fx.uc.Submit(context.Background(), second, in)
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if flags := queueItem(t, fx, waiting.ID).Flags; slices.Contains(flags, entity.KYCFlagDocNumberReused) {
		t.Fatalf("nothing to collide with yet: %v", flags)
	}
	fx.approved(t, fx.owner.ID, fx.validInput(), ReviewInput{DocNumber: "079203001234"})

	item := queueItem(t, fx, waiting.ID)
	if !slices.Contains(item.Flags, entity.KYCFlagDocNumberReused) || len(item.Related) != 1 || item.Related[0].Flag != entity.KYCFlagDocNumberReused {
		t.Fatalf("item = %+v", item)
	}
}

func TestChecks_OwnEarlierVerification_NotRelated(t *testing.T) {
	fx := newKYCFixture(t)
	first := fx.submit(t)
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: first.ID, ReviewedBy: uuid.New(), Approved: true, ChecksConfirmed: true, FullName: "Nguyễn Văn An", DocNumber: "079203001234", DocExpiresOn: "2099-01-01"}); err != nil {
		t.Fatalf("approve: %v", err)
	}
	related, err := fx.uc.relatedAccounts(context.Background(), &entity.KYCSubmission{ProfileID: fx.owner.ID}, entity.KYCReviewData{DeclaredName: "Nguyễn Văn An", DeclaredDOB: "1999-02-01", DeclaredNumber: "079203001234"})
	if err != nil || len(related) != 0 {
		t.Fatalf("related = %+v err=%v", related, err)
	}
}

func TestReview_RejectDocInUse_Accepted(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	reviewed, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: uuid.New(), RejectCode: entity.KYCRejectDocInUse})
	if err != nil || reviewed.RejectCode != entity.KYCRejectDocInUse {
		t.Fatalf("reviewed = %+v err=%v", reviewed, err)
	}
}

func TestReview_Approve_NeedsChecksAndNumber(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	admin := uuid.New()
	base := ReviewInput{SubmissionID: sub.ID, ReviewedBy: admin, Approved: true, FullName: "Nguyễn Văn An"}
	if _, err := fx.uc.Review(context.Background(), base); !errors.Is(err, ErrKYCChecksRequired) {
		t.Fatalf("no checks err = %v", err)
	}
	base.ChecksConfirmed = true
	if _, err := fx.uc.Review(context.Background(), base); !errors.Is(err, ErrKYCInvalidDocNumber) {
		t.Fatalf("no number err = %v", err)
	}
	base.DocNumber = "12345"
	if _, err := fx.uc.Review(context.Background(), base); !errors.Is(err, ErrKYCInvalidDocNumber) {
		t.Fatalf("short number err = %v", err)
	}
	base.DocNumber = "0792 0300 1234"
	reviewed, err := fx.uc.Review(context.Background(), base)
	if err != nil {
		t.Fatalf("approve: %v", err)
	}
	if reviewed.DocNumberHMAC == "" || reviewed.ReviewData != nil {
		t.Fatalf("number hash must be kept and review data cleared: %+v", reviewed)
	}
}

func TestReview_SameAccountReverifies_KeepsItsNumber(t *testing.T) {
	fx := newKYCFixture(t)
	admin := uuid.New()
	first := fx.submit(t)
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: first.ID, ReviewedBy: admin, Approved: true, ChecksConfirmed: true, DocNumber: "079203001234", FullName: "A An", DocExpiresOn: "2099-01-01"}); err != nil {
		t.Fatalf("approve: %v", err)
	}
	past := time.Now().Add(-48 * time.Hour)
	fx.kyc.rows[first.ID].DocExpiresOn = &past
	second := fx.submit(t)
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: second.ID, ReviewedBy: admin, Approved: true, ChecksConfirmed: true, DocNumber: "079203001234", FullName: "A An"}); err != nil {
		t.Fatalf("a renewed card keeps its number: %v", err)
	}
}

// ---- spam ----

func TestCooldown_ThreeRejections_PauseSubmissionsForAWeek(t *testing.T) {
	fx := newKYCFixture(t)
	fx.uc.maxPerDay = 100
	for i := 0; i < kycRejectionLimit; i++ {
		fx.reject(t, fx.submit(t).ID)
	}
	if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput()); !errors.Is(err, ErrKYCCooldown) {
		t.Fatalf("submit err = %v", err)
	}
	if _, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, entity.KYCConsentVersion); !errors.Is(err, ErrKYCCooldown) {
		t.Fatalf("challenge err = %v", err)
	}
	view, err := fx.uc.GetOwn(context.Background(), fx.owner.ID)
	if err != nil || view.CooldownUntil == nil {
		t.Fatalf("the user must see when they can retry: %+v err=%v", view, err)
	}
	fx.uc.now = func() time.Time { return time.Now().UTC().Add(kycCooldown + time.Hour) }
	if _, err := fx.uc.StartChallenge(context.Background(), fx.owner.ID, entity.KYCConsentVersion); err != nil {
		t.Fatalf("after the pause: %v", err)
	}
}

// ---- sweep ----

func TestSweep_OverdueSubmission_RejectedWithoutBlame(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	fx.uc.now = func() time.Time { return time.Now().UTC().Add(kycReviewWindow + time.Hour) }
	if err := fx.uc.Sweep(context.Background()); err != nil {
		t.Fatalf("sweep: %v", err)
	}
	row := fx.kyc.rows[sub.ID]
	if row.Status != entity.KYCSubRejected || row.RejectCode != entity.KYCRejectExpired || row.ReviewedBy != nil && *row.ReviewedBy != uuid.Nil {
		t.Fatalf("row = %+v", row)
	}
	if len(fx.store.objects) != 0 || row.ImagesDeletedAt == nil {
		t.Fatalf("objects = %d deletedAt = %v", len(fx.store.objects), row.ImagesDeletedAt)
	}
	p, _ := fx.profiles.GetByAccountID(context.Background(), fx.owner.ID)
	if p.KYCStatus != entity.KYCRejected {
		t.Fatalf("status = %s", p.KYCStatus)
	}
	if n, _, _ := fx.kyc.RejectionsSince(context.Background(), fx.owner.ID, time.Time{}); n != 0 {
		t.Fatalf("an overdue submission must not count as a rejection: %d", n)
	}
}

func TestSweep_RetriesFailedDeletion(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	fx.store.failDelete = true
	fx.reject(t, sub.ID)
	if fx.kyc.rows[sub.ID].ImagesDeletedAt != nil {
		t.Fatal("a failed deletion must stay unmarked")
	}
	fx.store.failDelete = false
	if err := fx.uc.Sweep(context.Background()); err != nil {
		t.Fatalf("sweep: %v", err)
	}
	if len(fx.store.objects) != 0 || fx.kyc.rows[sub.ID].ImagesDeletedAt == nil {
		t.Fatalf("objects = %d", len(fx.store.objects))
	}
}

func TestSweep_AbandonedChallenge_LosesItsSelfie(t *testing.T) {
	fx := newKYCFixture(t)
	abandoned := fx.captured(fx.owner.ID)
	fx.uc.now = func() time.Time { return time.Now().UTC().Add(kycChallengeTTL + time.Minute) }
	if err := fx.uc.Sweep(context.Background()); err != nil {
		t.Fatalf("sweep: %v", err)
	}
	if len(fx.store.objects) != 0 {
		t.Fatalf("objects = %d", len(fx.store.objects))
	}
	if _, ok := fx.kyc.challenges[abandoned.ID]; ok {
		t.Fatal("the challenge must be gone")
	}
}

func TestSweep_UsedChallenge_KeepsSelfieForTheReviewer(t *testing.T) {
	fx := newKYCFixture(t)
	sub := fx.submit(t)
	fx.uc.now = func() time.Time { return time.Now().UTC().Add(kycChallengeTTL + time.Minute) }
	if err := fx.uc.Sweep(context.Background()); err != nil {
		t.Fatalf("sweep: %v", err)
	}
	if _, err := fx.uc.AdminImage(context.Background(), sub.ID, "selfie", "admin"); err != nil {
		t.Fatalf("the submission still needs its selfie: %v", err)
	}
}
