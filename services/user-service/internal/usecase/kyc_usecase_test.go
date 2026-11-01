package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	appcrypto "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/imaging"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ---- fakes ----

type fakeKYCRepo struct {
	mu         sync.Mutex
	rows       map[uuid.UUID]*entity.KYCSubmission
	challenges map[uuid.UUID]*entity.KYCChallenge
	docOwners  map[string]uuid.UUID
	identities map[string][]uuid.UUID
}

func newFakeKYCRepo() *fakeKYCRepo {
	return &fakeKYCRepo{
		rows:       map[uuid.UUID]*entity.KYCSubmission{},
		challenges: map[uuid.UUID]*entity.KYCChallenge{},
		docOwners:  map[string]uuid.UUID{},
		identities: map[string][]uuid.UUID{},
	}
}

func (f *fakeKYCRepo) RejectionsSince(_ context.Context, profileID uuid.UUID, since time.Time) (int, *time.Time, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	var last *time.Time
	for _, s := range f.rows {
		if s.ProfileID != profileID || s.Status != entity.KYCSubRejected || s.RejectCode == entity.KYCRejectExpired || s.ReviewedAt == nil || s.ReviewedAt.Before(since) {
			continue
		}
		n++
		if last == nil || s.ReviewedAt.After(*last) {
			last = s.ReviewedAt
		}
	}
	return n, last, nil
}

func (f *fakeKYCRepo) ImageReusedByOther(_ context.Context, profileID uuid.UUID, hash string) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, s := range f.rows {
		var hashes map[string]string
		_ = json.Unmarshal(s.DocHashes, &hashes)
		if s.ProfileID != profileID && (hashes["front"] == hash || hashes["back"] == hash) {
			return true, nil
		}
	}
	return false, nil
}

func (f *fakeKYCRepo) DocNumberOwner(_ context.Context, numberHMAC string) (uuid.UUID, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.docOwners[numberHMAC], nil
}

func (f *fakeKYCRepo) ClaimDocNumber(_ context.Context, numberHMAC string, profileID uuid.UUID) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if owner, ok := f.docOwners[numberHMAC]; ok {
		return owner == profileID, nil
	}
	f.docOwners[numberHMAC] = profileID
	return true, nil
}

func (f *fakeKYCRepo) IdentityOwners(_ context.Context, identityHMAC string) ([]uuid.UUID, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.identities[identityHMAC], nil
}

func (f *fakeKYCRepo) RecordIdentity(_ context.Context, identityHMAC string, profileID uuid.UUID) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if !slices.Contains(f.identities[identityHMAC], profileID) {
		f.identities[identityHMAC] = append(f.identities[identityHMAC], profileID)
	}
	return nil
}

func (f *fakeKYCRepo) ListOverdue(_ context.Context, before time.Time, _ int) ([]entity.KYCSubmission, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.KYCSubmission
	for _, s := range f.rows {
		if s.Status != entity.KYCSubApproved && s.Status != entity.KYCSubRejected && s.SubmittedAt.Before(before) {
			out = append(out, *s)
		}
	}
	return out, nil
}

func (f *fakeKYCRepo) ListUndeleted(_ context.Context, _ int) ([]entity.KYCSubmission, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.KYCSubmission
	for _, s := range f.rows {
		if s.ImagesDeletedAt == nil && (s.Status == entity.KYCSubApproved || s.Status == entity.KYCSubRejected) {
			out = append(out, *s)
		}
	}
	return out, nil
}

func (f *fakeKYCRepo) MarkImagesDeleted(_ context.Context, id uuid.UUID, at time.Time) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.rows[id].ImagesDeletedAt = &at
	return nil
}

func (f *fakeKYCRepo) CreateChallenge(_ context.Context, c *entity.KYCChallenge) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	cp := *c
	f.challenges[c.ID] = &cp
	return nil
}

func (f *fakeKYCRepo) GetChallenge(_ context.Context, id uuid.UUID) (*entity.KYCChallenge, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if c, ok := f.challenges[id]; ok {
		cp := *c
		return &cp, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeKYCRepo) GetChallengeByHandoff(_ context.Context, handoffHash string) (*entity.KYCChallenge, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	for _, c := range f.challenges {
		if c.HandoffHash == handoffHash {
			cp := *c
			return &cp, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeKYCRepo) CountChallengesSince(_ context.Context, profileID uuid.UUID, since time.Time) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for _, c := range f.challenges {
		if c.ProfileID == profileID && !c.CreatedAt.Before(since) {
			n++
		}
	}
	return n, nil
}

func (f *fakeKYCRepo) SetChallengeSelfie(_ context.Context, id uuid.UUID, key, hash string, at time.Time) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	c := f.challenges[id]
	if c == nil || c.CapturedAt != nil || c.UsedAt != nil {
		return false, nil
	}
	c.SelfieKey, c.SelfieHash, c.CapturedAt = key, hash, &at
	return true, nil
}

func (f *fakeKYCRepo) ConsumeChallenge(_ context.Context, id uuid.UUID, at time.Time) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	c := f.challenges[id]
	if c == nil || c.UsedAt != nil || c.CapturedAt == nil {
		return false, nil
	}
	c.UsedAt = &at
	return true, nil
}

func (f *fakeKYCRepo) ListStaleChallenges(_ context.Context, before time.Time, _ int) ([]entity.KYCChallenge, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.KYCChallenge
	for _, c := range f.challenges {
		if c.ExpiresAt.Before(before) {
			out = append(out, *c)
		}
	}
	return out, nil
}

func (f *fakeKYCRepo) DeleteChallenge(_ context.Context, id uuid.UUID) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	delete(f.challenges, id)
	return nil
}

func (f *fakeKYCRepo) Insert(_ context.Context, s *entity.KYCSubmission) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	s.Status = entity.KYCSubPending
	cp := *s
	f.rows[s.ID] = &cp
	return nil
}

func (f *fakeKYCRepo) GetByID(_ context.Context, id uuid.UUID) (*entity.KYCSubmission, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if s, ok := f.rows[id]; ok {
		cp := *s
		return &cp, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeKYCRepo) LatestByProfile(_ context.Context, profileID uuid.UUID) (*entity.KYCSubmission, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var latest *entity.KYCSubmission
	for _, s := range f.rows {
		if s.ProfileID != profileID {
			continue
		}
		if latest == nil || s.SubmittedAt.After(latest.SubmittedAt) {
			latest = s
		}
	}
	if latest == nil {
		return nil, repository.ErrNotFound
	}
	cp := *latest
	return &cp, nil
}

func (f *fakeKYCRepo) CountSince(_ context.Context, profileID uuid.UUID, since time.Time) (int, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	n := 0
	for _, s := range f.rows {
		if s.ProfileID == profileID && !s.SubmittedAt.Before(since) {
			n++
		}
	}
	return n, nil
}

func (f *fakeKYCRepo) SetOCRResult(_ context.Context, id uuid.UUID, result []byte, confidence float64, status string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if s, ok := f.rows[id]; ok && s.Status == entity.KYCSubPending {
		s.OCRResult = result
		s.OCRConfidence = &confidence
		s.Status = status
	}
	return nil
}

func (f *fakeKYCRepo) SetReviewed(_ context.Context, id uuid.UUID, d entity.KYCDecision) (*entity.KYCSubmission, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	s, ok := f.rows[id]
	if !ok || (s.Status == entity.KYCSubApproved || s.Status == entity.KYCSubRejected) {
		return nil, repository.ErrNotFound
	}
	s.Status = d.Status
	s.ReviewedBy = &d.ReviewedBy
	s.RejectCode = d.RejectCode
	s.RejectReason = d.Reason
	s.ReviewedAt = &d.At
	s.VerifiedName = d.VerifiedName
	s.DocExpiresOn = d.DocExpiresOn
	if d.DocNumberHMAC != "" {
		s.DocNumberHMAC = d.DocNumberHMAC
	}
	s.ReviewData = nil
	cp := *s
	return &cp, nil
}

func (f *fakeKYCRepo) ListPending(_ context.Context, limit, offset int) ([]entity.KYCSubmission, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []entity.KYCSubmission
	for _, s := range f.rows {
		switch s.Status {
		case entity.KYCSubPending, entity.KYCSubAIPassed, entity.KYCSubAIFlagged:
			out = append(out, *s)
		}
	}
	return out, nil
}

type fakePrivateStore struct {
	mu         sync.Mutex
	objects    map[string][]byte
	failDelete bool
}

func newFakePrivateStore() *fakePrivateStore { return &fakePrivateStore{objects: map[string][]byte{}} }

func (f *fakePrivateStore) Put(_ context.Context, key, _ string, data []byte) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	cp := make([]byte, len(data))
	copy(cp, data)
	f.objects[key] = cp
	return nil
}

func (f *fakePrivateStore) Get(_ context.Context, key string) ([]byte, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if d, ok := f.objects[key]; ok {
		return d, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakePrivateStore) Delete(_ context.Context, key string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.failDelete {
		return errors.New("store down")
	}
	delete(f.objects, key)
	return nil
}

// ---- fixture ----

type kycFixture struct {
	uc       *KYCUsecase
	kyc      *fakeKYCRepo
	profiles *fakeProfileRepo
	store    *fakePrivateStore
	outbox   *fakeOutboxRepo
	owner    *entity.Profile
	docPNG   []byte
}

func newKYCFixture(t *testing.T) *kycFixture {
	t.Helper()
	kyc := newFakeKYCRepo()
	profiles := newFakeProfileRepo()
	store := newFakePrivateStore()
	outbox := &fakeOutboxRepo{}
	keyB64, err := appcrypto.GenerateAEADKey()
	if err != nil {
		t.Fatalf("key: %v", err)
	}
	cipher, err := appcrypto.NewAEAD(keyB64)
	if err != nil {
		t.Fatalf("cipher: %v", err)
	}
	fx := &kycFixture{kyc: kyc, profiles: profiles, store: store, outbox: outbox}
	fx.uc = NewKYCUsecase(KYCDeps{
		KYC: kyc, Profiles: profiles, Store: store, Cipher: cipher,
		ConfThreshold: 0.85, MaxPerDay: 3, NumberKey: []byte("test-number-key"), AppURL: "https://prova.test",
		Tx: fakeTx{repos: repository.Repos{KYC: kyc, Profiles: profiles, Outbox: outbox}},
	})

	id, _ := uuid.NewV7()
	fx.owner = &entity.Profile{ID: id, Username: "kyc-user", Visibility: entity.VisibilityPublic}
	if err := profiles.Create(context.Background(), fx.owner); err != nil {
		t.Fatalf("seed: %v", err)
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 400, 250))); err != nil {
		t.Fatalf("png: %v", err)
	}
	fx.docPNG = buf.Bytes()
	return fx
}

// captured stores a challenge with its selfie taken, for the given account.
func (fx *kycFixture) captured(accountID uuid.UUID) *entity.KYCChallenge {
	now := time.Now().UTC()
	ch := &entity.KYCChallenge{
		ID: uuid.New(), ProfileID: accountID, Code: "ABC234", HandoffHash: uuid.NewString(),
		ConsentVersion: entity.KYCConsentVersion, ExpiresAt: now.Add(kycChallengeTTL), CreatedAt: now,
	}
	if err := fx.kyc.CreateChallenge(context.Background(), ch); err != nil {
		panic(err)
	}
	if err := fx.uc.storeSelfie(context.Background(), ch, fx.docPNG); err != nil {
		panic(err)
	}
	return ch
}

// validInput is a complete CCCD submission with a captured selfie.
func (fx *kycFixture) validInput() SubmitInput {
	return SubmitInput{
		DocType: "cccd", Front: fx.docPNG, Back: fx.docPNG, ChallengeID: fx.captured(fx.owner.ID).ID,
		DeclaredName: "Nguyễn Văn An", DeclaredDOB: "1999-02-01",
		DeclaredNumber: "079203001234", DeclaredExpiry: "2099-02-01",
	}
}

// ---- spec test 18: submit → pending, images in the private store, event ----

func TestKYCSubmit_PendingEncryptedAndPublished(t *testing.T) {
	fx := newKYCFixture(t)

	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput())
	if err != nil {
		t.Fatalf("Submit: %v", err)
	}
	if sub.Status != entity.KYCSubPending {
		t.Errorf("status = %s, want pending", sub.Status)
	}
	if len(fx.store.objects) != 3 {
		t.Fatalf("stored objects = %d, want 3 (front, back, selfie)", len(fx.store.objects))
	}
	// encrypted at rest: stored blob must NOT contain a JPEG magic prefix
	for key, blob := range fx.store.objects {
		if bytes.Contains(blob[:min(64, len(blob))], []byte{0xFF, 0xD8, 0xFF}) {
			t.Errorf("blob %s looks like plaintext JPEG — not encrypted", key)
		}
	}
	if !fx.outbox.has("profile.kyc_submitted") {
		t.Error("profile.kyc_submitted must be published")
	}
	p, _ := fx.profiles.GetByAccountID(context.Background(), fx.owner.ID)
	if p.KYCStatus != entity.KYCPending {
		t.Errorf("profiles.kyc_status = %s, want pending", p.KYCStatus)
	}
	var hashes map[string]string
	if err := json.Unmarshal(sub.DocHashes, &hashes); err != nil || len(hashes["front"]) != 64 {
		t.Errorf("doc_hashes malformed: %s", sub.DocHashes)
	}
}

// ---- spec test 19: low OCR confidence → ai_flagged ----

func TestKYCOCRCompleted_ConfidenceSplitsStatus(t *testing.T) {
	fx := newKYCFixture(t)
	low, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput())
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	body, _ := json.Marshal(OCRCompletedEvent{SubmissionID: low.ID, Confidence: 0.42,
		Fields: json.RawMessage(`{"name":"Nguyen Van A","id_number":"079203001234"}`)})
	if err := fx.uc.HandleOCRCompleted(context.Background(), body); err != nil {
		t.Fatalf("ocr low: %v", err)
	}
	s, _ := fx.kyc.GetByID(context.Background(), low.ID)
	if s.Status != entity.KYCSubAIFlagged {
		t.Errorf("low conf status = %s, want ai_flagged (spec test 19)", s.Status)
	}
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: low.ID, ReviewedBy: uuid.New(), RejectCode: entity.KYCRejectBlurry}); err != nil {
		t.Fatalf("reject low: %v", err)
	}

	high, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput())
	if err != nil {
		t.Fatalf("submit 2: %v", err)
	}
	body, _ = json.Marshal(OCRCompletedEvent{SubmissionID: high.ID, Confidence: 0.97})
	if err := fx.uc.HandleOCRCompleted(context.Background(), body); err != nil {
		t.Fatalf("ocr high: %v", err)
	}
	s, _ = fx.kyc.GetByID(context.Background(), high.ID)
	if s.Status != entity.KYCSubAIPassed {
		t.Errorf("high conf status = %s, want ai_passed", s.Status)
	}
}

// ---- spec test 20: approved → kyc_status=approved + originals deleted ----

func TestKYCAdminApproved_BadgeSetAndImagesDeleted(t *testing.T) {
	fx := newKYCFixture(t)
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput())
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if len(fx.store.objects) != 3 {
		t.Fatalf("precondition: 3 stored objects")
	}

	admin, _ := uuid.NewV7()
	in := ReviewInput{SubmissionID: sub.ID, ReviewedBy: admin, Approved: true, ChecksConfirmed: true, DocNumber: "079203001234", FullName: "  Nguyễn   Văn A ", DocExpiresOn: "2099-01-31"}
	if _, err := fx.uc.Review(context.Background(), in); err != nil {
		t.Fatalf("reviewed: %v", err)
	}

	p, _ := fx.profiles.GetByAccountID(context.Background(), fx.owner.ID)
	if p.KYCStatus != entity.KYCApproved {
		t.Errorf("profiles.kyc_status = %s, want approved (spec test 20)", p.KYCStatus)
	}
	if len(fx.store.objects) != 0 {
		t.Errorf("stored objects = %d, want 0 — originals must be deleted after review", len(fx.store.objects))
	}
	s, _ := fx.kyc.GetByID(context.Background(), sub.ID)
	if s.Status != entity.KYCSubApproved {
		t.Errorf("submission status = %s, want approved", s.Status)
	}
	if s.VerifiedName != "Nguyễn Văn A" || s.DocExpiresOn == nil {
		t.Errorf("verified facts = %q %v, must outlive the images", s.VerifiedName, s.DocExpiresOn)
	}
	var reviewed []map[string]any
	for _, e := range fx.outbox.events {
		if e.RoutingKey == "profile.kyc_reviewed" {
			var m map[string]any
			_ = json.Unmarshal(e.Payload, &m)
			reviewed = append(reviewed, m)
		}
	}
	if len(reviewed) != 1 || reviewed[0]["account_id"] != fx.owner.ID.String() || reviewed[0]["kyc_status"] != "approved" {
		t.Errorf("profile.kyc_reviewed = %v, want one approved event for the owner (dispute-service, ADR-006)", reviewed)
	}
	// a second decision is refused and publishes nothing
	if _, err := fx.uc.Review(context.Background(), in); !errors.Is(err, ErrKYCAlreadyReviewed) {
		t.Errorf("second review err = %v, want ErrKYCAlreadyReviewed", err)
	}
	if n := len(fx.outbox.events); n != 2 {
		t.Errorf("a second decision must not publish again: %d events", n)
	}
}

// ---- spec test 21: client view masks the document number ----

func TestKYCGetOwn_MasksIDNumber(t *testing.T) {
	fx := newKYCFixture(t)
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput())
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	body, _ := json.Marshal(OCRCompletedEvent{SubmissionID: sub.ID, Confidence: 0.95,
		Fields: json.RawMessage(`{"name":"Nguyen Van A","id_number":"079203001234","dob":"2001-02-03"}`)})
	if err := fx.uc.HandleOCRCompleted(context.Background(), body); err != nil {
		t.Fatalf("ocr: %v", err)
	}

	view, err := fx.uc.GetOwn(context.Background(), fx.owner.ID)
	if err != nil {
		t.Fatalf("GetOwn: %v", err)
	}
	out := string(view.OCRResult)
	if strings.Contains(out, "079203001234") {
		t.Fatalf("full id number leaked to client: %s", out)
	}
	if !strings.Contains(out, "1234") || !strings.Contains(out, "****") {
		t.Errorf("masked form missing (want ****...1234): %s", out)
	}
	if !strings.Contains(out, "Nguyen Van A") {
		t.Errorf("non-sensitive fields must survive redaction: %s", out)
	}
}

// ---- redaction must fail closed on unexpected OCR field shapes ----

func TestKYCGetOwn_NonStringIDNumber_RedactedNotLeaked(t *testing.T) {
	fx := newKYCFixture(t)
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput())
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	// M04 sends id_number as a JSON NUMBER instead of a string.
	body, _ := json.Marshal(map[string]any{
		"submission_id": sub.ID, "confidence": 0.95,
		"fields": map[string]any{"id_number": 79203001234, "name": "Nguyen Van A"},
	})
	if err := fx.uc.HandleOCRCompleted(context.Background(), body); err != nil {
		t.Fatalf("ocr: %v", err)
	}

	view, err := fx.uc.GetOwn(context.Background(), fx.owner.ID)
	if err != nil {
		t.Fatalf("GetOwn: %v", err)
	}
	out := string(view.OCRResult)
	if strings.Contains(out, "79203001234") {
		t.Fatalf("non-string id_number leaked unmasked: %s", out)
	}
	if !strings.Contains(out, "****") {
		t.Errorf("expected a redacted placeholder, got: %s", out)
	}
}

// ---- §6.4: 3 submissions / 24h ----

func TestKYCSubmit_FourthWithin24h_RateLimited(t *testing.T) {
	fx := newKYCFixture(t)
	fx.uc.maxPerDay = 2 // below the rejection cooldown, which would answer first
	admin, _ := uuid.NewV7()
	for i := 0; i < 2; i++ {
		sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput())
		if err != nil {
			t.Fatalf("submit %d: %v", i+1, err)
		}
		if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: admin, RejectCode: entity.KYCRejectBlurry}); err != nil {
			t.Fatalf("reject %d: %v", i+1, err)
		}
	}
	_, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.validInput())
	if !errors.Is(err, ErrKYCRateLimited) {
		t.Fatalf("err = %v, want ErrKYCRateLimited (429)", err)
	}
}

// ---- magic bytes still apply to KYC documents ----

func TestKYCSubmit_ExeRenamed_Rejected(t *testing.T) {
	fx := newKYCFixture(t)
	exe := append([]byte("MZ\x90\x00"), bytes.Repeat([]byte{0}, 700)...)
	in := fx.validInput()
	in.Front = exe
	_, err := fx.uc.Submit(context.Background(), fx.owner.ID, in)
	if !errors.Is(err, imaging.ErrUnsupportedImage) {
		t.Fatalf("err = %v, want imaging.ErrUnsupportedImage", err)
	}
	if len(fx.store.objects) != 1 {
		t.Errorf("only the challenge selfie may remain, got %d objects", len(fx.store.objects))
	}
}

// ---- admin image read: decrypts and audits ----

func TestKYCAdminImage_DecryptsOriginal(t *testing.T) {
	fx := newKYCFixture(t)
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, fx.passportInput())
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	img, err := fx.uc.AdminImage(context.Background(), sub.ID, "front", "admin-1")
	if err != nil {
		t.Fatalf("AdminImage: %v", err)
	}
	if _, _, err := image.Decode(bytes.NewReader(img)); err != nil {
		t.Fatalf("decrypted blob is not a decodable image: %v", err)
	}
	// after review the image is gone
	admin, _ := uuid.NewV7()
	if _, err := fx.uc.Review(context.Background(), ReviewInput{SubmissionID: sub.ID, ReviewedBy: admin, Approved: true, ChecksConfirmed: true, DocNumber: "079203001234", FullName: "Nguyen Van A"}); err != nil {
		t.Fatalf("review: %v", err)
	}
	if _, err := fx.uc.AdminImage(context.Background(), sub.ID, "front", "admin-1"); !errors.Is(err, ErrKYCNotFound) {
		t.Fatalf("post-review read err = %v, want ErrKYCNotFound", err)
	}
}
