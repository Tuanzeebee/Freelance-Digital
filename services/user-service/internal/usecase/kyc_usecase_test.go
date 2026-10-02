package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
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
	mu   sync.Mutex
	rows map[uuid.UUID]*entity.KYCSubmission
}

func newFakeKYCRepo() *fakeKYCRepo { return &fakeKYCRepo{rows: map[uuid.UUID]*entity.KYCSubmission{}} }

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

func (f *fakeKYCRepo) SetReviewed(_ context.Context, id uuid.UUID, status string, reviewedBy uuid.UUID, reason string, at time.Time) (*entity.KYCSubmission, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	s, ok := f.rows[id]
	if !ok || (s.Status == entity.KYCSubApproved || s.Status == entity.KYCSubRejected) {
		return nil, repository.ErrNotFound
	}
	s.Status = status
	s.ReviewedBy = &reviewedBy
	s.RejectReason = reason
	s.ReviewedAt = &at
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
	mu      sync.Mutex
	objects map[string][]byte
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
		ConfThreshold: 0.85, MaxPerDay: 3,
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

// ---- spec test 18: submit → pending, images in the private store, event ----

func TestKYCSubmit_PendingEncryptedAndPublished(t *testing.T) {
	fx := newKYCFixture(t)

	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{
		DocType: "cccd", Front: fx.docPNG, Selfie: fx.docPNG,
	})
	if err != nil {
		t.Fatalf("Submit: %v", err)
	}
	if sub.Status != entity.KYCSubPending {
		t.Errorf("status = %s, want pending", sub.Status)
	}
	if len(fx.store.objects) != 2 {
		t.Fatalf("stored objects = %d, want 2 (front + selfie)", len(fx.store.objects))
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
	low, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: fx.docPNG})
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

	high, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: fx.docPNG})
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
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: fx.docPNG, Back: fx.docPNG})
	if err != nil {
		t.Fatalf("submit: %v", err)
	}
	if len(fx.store.objects) != 2 {
		t.Fatalf("precondition: 2 stored objects")
	}

	admin, _ := uuid.NewV7()
	body, _ := json.Marshal(AdminReviewedEvent{SubmissionID: sub.ID, Approved: true, ReviewedBy: admin})
	if err := fx.uc.HandleAdminReviewed(context.Background(), body); err != nil {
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
	// replayed decision is a no-op, not an error
	if err := fx.uc.HandleAdminReviewed(context.Background(), body); err != nil {
		t.Errorf("replay must be idempotent: %v", err)
	}
	if n := len(fx.outbox.events); n != 2 {
		t.Errorf("a replayed decision must not publish again: %d events", n)
	}
}

// ---- spec test 21: client view masks the document number ----

func TestKYCGetOwn_MasksIDNumber(t *testing.T) {
	fx := newKYCFixture(t)
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: fx.docPNG})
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
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: fx.docPNG})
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
	for i := 0; i < 3; i++ {
		if _, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: fx.docPNG}); err != nil {
			t.Fatalf("submit %d: %v", i+1, err)
		}
	}
	_, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: fx.docPNG})
	if !errors.Is(err, ErrKYCRateLimited) {
		t.Fatalf("err = %v, want ErrKYCRateLimited (429)", err)
	}
}

// ---- magic bytes still apply to KYC documents ----

func TestKYCSubmit_ExeRenamed_Rejected(t *testing.T) {
	fx := newKYCFixture(t)
	exe := append([]byte("MZ\x90\x00"), bytes.Repeat([]byte{0}, 700)...)
	_, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "cccd", Front: exe})
	if !errors.Is(err, imaging.ErrUnsupportedImage) {
		t.Fatalf("err = %v, want imaging.ErrUnsupportedImage", err)
	}
	if len(fx.store.objects) != 0 {
		t.Error("nothing may reach the private store for a rejected upload")
	}
}

// ---- admin image read: decrypts and audits ----

func TestKYCAdminImage_DecryptsOriginal(t *testing.T) {
	fx := newKYCFixture(t)
	sub, err := fx.uc.Submit(context.Background(), fx.owner.ID, SubmitInput{DocType: "passport", Front: fx.docPNG})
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
	if _, err := fx.uc.Review(context.Background(), sub.ID, true, admin, ""); err != nil {
		t.Fatalf("review: %v", err)
	}
	if _, err := fx.uc.AdminImage(context.Background(), sub.ID, "front", "admin-1"); !errors.Is(err, ErrKYCNotFound) {
		t.Fatalf("post-review read err = %v, want ErrKYCNotFound", err)
	}
}
