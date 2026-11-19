package usecase

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"

	appcrypto "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/imaging"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/kycdoc"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/storage"
)

// profile-6 errors.
var (
	ErrKYCRateLimited = errors.New("kyc submission limit reached") // 429: 3 / 24h (§6.4)
	ErrKYCNotFound    = errors.New("no kyc submission")
	ErrKYCBadDocType  = errors.New("doc_type must be cccd, cmnd or passport")
	// Submit: the account must not already be under review or verified.
	ErrKYCAlreadyPending  = errors.New("a kyc submission is already under review")
	ErrKYCAlreadyApproved = errors.New("identity already verified")
	ErrKYCConsentRequired = errors.New("consent to the current kyc terms is required")
	ErrKYCMissingImage    = errors.New("required document image missing")
	ErrKYCCooldown        = errors.New("too many rejected submissions, try again later")
	ErrKYCDeclaredName    = &FieldError{"KYC_INVALID_DECLARED_NAME", "declared_name"}
	ErrKYCDeclaredDOB     = &FieldError{"KYC_INVALID_DECLARED_DOB", "declared_dob"}
	ErrKYCDeclaredNumber  = &FieldError{"KYC_INVALID_DECLARED_NUMBER", "declared_number"}
	ErrKYCDeclaredExpiry  = &FieldError{"KYC_INVALID_DECLARED_EXPIRY", "declared_expiry"}
	// Review.
	ErrKYCSelfReview        = errors.New("a reviewer cannot decide their own submission")
	ErrKYCAlreadyReviewed   = errors.New("kyc submission already reviewed")
	ErrKYCInvalidName       = &FieldError{"KYC_INVALID_NAME", "full_name"}
	ErrKYCInvalidExpiry     = &FieldError{"KYC_INVALID_EXPIRY", "doc_expires_on"}
	ErrKYCInvalidRejectCode = &FieldError{"KYC_INVALID_REJECT_CODE", "reject_code"}
	ErrKYCInvalidReason     = &FieldError{"KYC_INVALID_REASON", "reason"}
	ErrKYCInvalidDocNumber  = &FieldError{"KYC_INVALID_DOC_NUMBER", "doc_number"}
	ErrKYCChecksRequired    = &FieldError{"KYC_CHECKS_REQUIRED", "checks_confirmed"}
	ErrKYCDocInUse          = errors.New("this document already belongs to another account")
)

const (
	kycNonceSize    = 12 // AES-GCM standard nonce
	kycMaxNameLen   = 150
	kycMaxReasonLen = 300
	// Three rejections in a month pause submissions for a week: enough for a
	// genuine user to fix a photo, costly for someone trying documents out.
	kycRejectionLimit  = 3
	kycRejectionWindow = 30 * 24 * time.Hour
	kycCooldown        = 7 * 24 * time.Hour
)

// KYCDeps wires KYCUsecase.
type KYCDeps struct {
	KYC      repository.KYCRepository
	Profiles repository.ProfileRepository
	Tx       repository.Tx
	// Store is the PRIVATE bucket — never the public media store.
	Store storage.Private
	// Cipher encrypts every document at rest (AES-256-GCM).
	Cipher *appcrypto.AEAD
	// Audit records every admin read of a document image.
	Audit AuditSink
	// ConfThreshold splits ai_passed / ai_flagged (default 0.85).
	ConfThreshold float64
	// MaxPerDay caps submissions per account per 24h (default 3, §6.4).
	MaxPerDay int
	// NumberKey keys the HMAC of document numbers, so equal numbers can be found
	// without storing any.
	NumberKey []byte
	// AppURL is the web app base, for the phone link of the selfie step.
	AppURL string
}

// KYCUsecase implements profile-6 (§6.4) — the most sensitive PII flow in
// the system. Nothing here may ever log document contents or OCR fields.
type KYCUsecase struct {
	kyc           repository.KYCRepository
	profiles      repository.ProfileRepository
	tx            repository.Tx
	store         storage.Private
	cipher        *appcrypto.AEAD
	audit         AuditSink
	confThreshold float64
	maxPerDay     int
	numberKey     []byte
	appURL        string
	now           func() time.Time
}

// NewKYCUsecase builds a KYCUsecase.
func NewKYCUsecase(d KYCDeps) *KYCUsecase {
	if d.ConfThreshold <= 0 {
		d.ConfThreshold = 0.85
	}
	if d.MaxPerDay <= 0 {
		d.MaxPerDay = 3
	}
	return &KYCUsecase{
		kyc: d.KYC, profiles: d.Profiles, tx: d.Tx, store: d.Store,
		cipher: d.Cipher, audit: d.Audit,
		confThreshold: d.ConfThreshold, maxPerDay: d.MaxPerDay,
		numberKey: d.NumberKey, appURL: d.AppURL,
		now: func() time.Time { return time.Now().UTC() },
	}
}

// SubmitInput carries the multipart parts of POST /profiles/me/kyc.
type SubmitInput struct {
	DocType string
	Front   []byte
	Back    []byte // required for cccd and cmnd
	// ChallengeID names the captured selfie and the consent given for it.
	ChallengeID uuid.UUID
	// Declared by the user, compared with the document. Never public.
	DeclaredName string
	DeclaredDOB  string // YYYY-MM-DD
	// The number only warns about a duplicate. The one kept after approval comes
	// from the document or from the reviewer, never from this field.
	DeclaredNumber string
	// DeclaredExpiry is YYYY-MM-DD, ignored when DeclaredNoExpiry is set.
	DeclaredExpiry   string
	DeclaredNoExpiry bool
	// NoQR: the user says their card has none, as on older barcode cards.
	NoQR bool
}

// Submit validates the images (magic bytes; EXIF stripped by re-encode),
// encrypts them into the private bucket, records the submission with sha256
// digests, flips profiles.kyc_status to pending and publishes
// profile.kyc_submitted (keys only — never image bytes) for the async OCR.
func (u *KYCUsecase) Submit(ctx context.Context, accountID uuid.UUID, in SubmitInput) (*entity.KYCSubmission, error) {
	switch in.DocType {
	case "cccd", "cmnd", "passport":
	default:
		return nil, ErrKYCBadDocType
	}
	declaredName, err := validDeclaredName(in.DeclaredName)
	if err != nil {
		return nil, err
	}
	dob, err := time.Parse(time.DateOnly, in.DeclaredDOB)
	if err != nil || !dob.Before(u.now()) {
		return nil, ErrKYCDeclaredDOB
	}
	declaredNumber, ok := normalizeDocNumber(in.DocType, in.DeclaredNumber)
	if !ok {
		return nil, ErrKYCDeclaredNumber
	}
	declared := entity.KYCReviewData{DeclaredName: declaredName, DeclaredDOB: in.DeclaredDOB, DeclaredNumber: declaredNumber, DeclaredNoExpiry: in.DeclaredNoExpiry}
	if !in.DeclaredNoExpiry {
		expires, err := time.Parse(time.DateOnly, in.DeclaredExpiry)
		if err != nil || !expires.After(u.now()) {
			return nil, ErrKYCDeclaredExpiry // same rule as a reviewer's approval
		}
		declared.DeclaredExpiry = in.DeclaredExpiry
	}
	if len(in.Front) == 0 || (in.DocType != "passport" && len(in.Back) == 0) {
		return nil, ErrKYCMissingImage
	}
	if err := u.ensureCanSubmit(ctx, accountID); err != nil {
		return nil, err
	}
	challenge, err := u.ownChallenge(ctx, accountID, in.ChallengeID)
	if err != nil {
		return nil, err
	}
	if challenge.CapturedAt == nil || challenge.UsedAt != nil || !challenge.ExpiresAt.After(u.now()) {
		return nil, ErrKYCChallengeInvalid
	}

	// §6.4: 3 submissions / 24h / account — DB-counted, cache-proof.
	n, err := u.kyc.CountSince(ctx, accountID, u.now().Add(-24*time.Hour))
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.Submit: %w", err)
	}
	if n >= u.maxPerDay {
		return nil, ErrKYCRateLimited
	}

	id, err := uuid.NewV7()
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.Submit: id: %w", err)
	}
	now := u.now()
	sub := &entity.KYCSubmission{
		ID: id, ProfileID: accountID, DocType: in.DocType, SubmittedAt: now,
		ConsentVersion: challenge.ConsentVersion, ConsentAt: &challenge.CreatedAt, ChallengeCode: challenge.Code,
	}
	dropDocuments := func() { // the selfie stays with its challenge for a retry
		u.deleteKeys(context.WithoutCancel(ctx), sub.FrontKey, sub.BackKey)
	}

	hashes := map[string]string{"selfie": challenge.SelfieHash}
	base := fmt.Sprintf("kyc/%s/%s", accountID, id)
	normalized := map[string][]byte{}
	for _, p := range []struct {
		name string
		data []byte
		key  *string
	}{{"front", in.Front, &sub.FrontKey}, {"back", in.Back, &sub.BackKey}} {
		if len(p.data) == 0 {
			continue
		}
		clean, err := imaging.ProcessDocument(p.data) // magic bytes + EXIF strip
		if err != nil {
			dropDocuments()
			return nil, err
		}
		key := base + "/" + p.name + ".jpg.enc"
		hash, err := u.putNormalized(ctx, key, clean)
		if err != nil {
			dropDocuments()
			return nil, fmt.Errorf("KYCUsecase.Submit: %w", err)
		}
		*p.key = key
		hashes[p.name] = hash
		normalized[p.name] = clean
	}
	sub.SelfieKey = challenge.SelfieKey
	sub.DocHashes, _ = json.Marshal(hashes)
	if err := u.runChecks(ctx, sub, declared, normalized, hashes, in.NoQR); err != nil {
		dropDocuments()
		return nil, fmt.Errorf("KYCUsecase.Submit: %w", err)
	}

	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		ok, err := r.KYC.ConsumeChallenge(ctx, challenge.ID, now)
		if err != nil {
			return err
		}
		if !ok {
			return ErrKYCChallengeInvalid
		}
		if err := r.KYC.Insert(ctx, sub); err != nil {
			return err
		}
		if err := r.Profiles.SetKYCStatus(ctx, accountID, entity.KYCPending); err != nil {
			return err
		}
		// §6.4: keys only in the payload — never image bytes.
		return r.Outbox.Insert(ctx, "profile.kyc_submitted", map[string]any{
			"account_id": accountID, "submission_id": sub.ID,
			"doc_type": sub.DocType,
			"keys":     map[string]string{"front": sub.FrontKey, "back": sub.BackKey, "selfie": sub.SelfieKey},
			"at":       u.now(),
		})
	})
	if err != nil {
		// best effort: don't strand encrypted blobs for a failed submission
		dropDocuments()
		if errors.Is(err, repository.ErrDuplicate) {
			return nil, ErrKYCAlreadyPending
		}
		return nil, fmt.Errorf("KYCUsecase.Submit: %w", err)
	}
	return sub, nil
}

// qrFlag says why no card data was read. A QR that decoded outranks the user
// saying the card has none.
func qrFlag(unknown, declaredNone bool) string {
	switch {
	case unknown:
		return entity.KYCFlagQRUnknownFormat
	case declaredNone:
		return entity.KYCFlagQRNoneDeclared
	}
	return entity.KYCFlagQRUnreadable
}

// runChecks compares the documents with what was declared and with other
// accounts. It records findings for the reviewer and refuses nothing: every
// result can have an innocent cause, and only a person decides.
func (u *KYCUsecase) runChecks(ctx context.Context, sub *entity.KYCSubmission, data entity.KYCReviewData, photos map[string][]byte, hashes map[string]string, noQR bool) error {
	sub.Flags = []string{}
	if sub.DocType == "cccd" {
		read, unknown := kycdoc.ReadQR(photos["front"], photos["back"])
		if read != nil {
			data.ReadName, data.ReadDOB, data.ReadLast4 = read.Name, read.DOB, read.Number[len(read.Number)-4:]
			if !kycdoc.SameName(data.DeclaredName, read.Name) || data.DeclaredDOB != read.DOB || data.DeclaredNumber != read.Number {
				sub.Flags = append(sub.Flags, entity.KYCFlagDeclaredMismatch)
			}
			sub.DocNumberHMAC = u.numberHMAC(read.Number)
			if read.OldNumber != "" {
				data.OldNumberHMAC = u.numberHMAC(read.OldNumber)
			}
		} else {
			sub.Flags = append(sub.Flags, qrFlag(unknown, noQR))
		}
	}
	related, err := u.relatedAccounts(ctx, sub, data)
	if err != nil {
		return fmt.Errorf("runChecks: %w", err)
	}
	sub.Flags = withRelatedFlags(sub.Flags, related)
	for _, side := range []string{"front", "back"} {
		hash := hashes[side]
		if hash == "" {
			continue
		}
		reused, err := u.kyc.ImageReusedByOther(ctx, sub.ProfileID, hash)
		if err != nil {
			return fmt.Errorf("runChecks: %w", err)
		}
		if reused {
			sub.Flags = append(sub.Flags, entity.KYCFlagImageReused)
			break
		}
	}
	plain, err := json.Marshal(data)
	if err != nil {
		return fmt.Errorf("runChecks: %w", err)
	}
	ciphertext, nonce, err := u.cipher.Encrypt(plain)
	if err != nil {
		return fmt.Errorf("runChecks: encrypt: %w", err)
	}
	sub.ReviewData = append(nonce, ciphertext...)
	return nil
}

// relatedAccounts finds the verified accounts a submission collides with. The
// queue asks again, so a submission also shows an account approved after it.
func (u *KYCUsecase) relatedAccounts(ctx context.Context, sub *entity.KYCSubmission, data entity.KYCReviewData) ([]KYCRelatedAccount, error) {
	var related []KYCRelatedAccount
	add := func(owner uuid.UUID, flag string) {
		known := slices.ContainsFunc(related, func(a KYCRelatedAccount) bool { return a.AccountID == owner })
		if owner != uuid.Nil && owner != sub.ProfileID && !known {
			related = append(related, KYCRelatedAccount{AccountID: owner, Flag: flag})
		}
	}
	number := sub.DocNumberHMAC
	if number == "" && data.DeclaredNumber != "" {
		number = u.numberHMAC(data.DeclaredNumber)
	}
	for _, key := range []string{number, data.OldNumberHMAC} {
		if key == "" {
			continue
		}
		owner, err := u.kyc.DocNumberOwner(ctx, key)
		if err != nil {
			return nil, fmt.Errorf("relatedAccounts: %w", err)
		}
		add(owner, entity.KYCFlagDocNumberReused)
	}
	name := data.ReadName
	if name == "" {
		name = data.DeclaredName
	}
	owners, err := u.kyc.IdentityOwners(ctx, u.identityHMAC(name, birthDate(data)))
	if err != nil {
		return nil, fmt.Errorf("relatedAccounts: %w", err)
	}
	for _, owner := range owners {
		add(owner, entity.KYCFlagSamePerson)
	}
	return related, nil
}

func withRelatedFlags(flags []string, related []KYCRelatedAccount) []string {
	for _, account := range related {
		if !slices.Contains(flags, account.Flag) {
			flags = append(flags, account.Flag)
		}
	}
	return flags
}

// birthDate prefers what the document gave over what was typed.
func birthDate(data entity.KYCReviewData) string {
	if data.ReadDOB != "" {
		return data.ReadDOB
	}
	return data.DeclaredDOB
}

func (u *KYCUsecase) openReviewData(blob []byte) *entity.KYCReviewData {
	if len(blob) <= kycNonceSize {
		return nil
	}
	plain, err := u.cipher.Decrypt(blob[kycNonceSize:], blob[:kycNonceSize])
	if err != nil {
		return nil
	}
	var data entity.KYCReviewData
	if json.Unmarshal(plain, &data) != nil {
		return nil
	}
	return &data
}

func (u *KYCUsecase) numberHMAC(number string) string {
	mac := hmac.New(sha256.New, u.numberKey)
	mac.Write([]byte(number))
	return hex.EncodeToString(mac.Sum(nil))
}

// identityHMAC shares the number key: the prefix keeps its values apart from any number.
func (u *KYCUsecase) identityHMAC(name, dob string) string {
	return u.numberHMAC("identity|" + kycdoc.FoldName(name) + "|" + dob)
}

func validDeclaredName(name string) (string, error) {
	clean := strings.Join(strings.Fields(name), " ")
	if n := utf8.RuneCountInString(clean); n < 2 || n > kycMaxNameLen || strings.IndexFunc(clean, unicode.IsControl) >= 0 {
		return "", ErrKYCDeclaredName
	}
	return clean, nil
}

// cooldownUntil is when a user who kept being rejected may submit again; zero when they may now.
func (u *KYCUsecase) cooldownUntil(ctx context.Context, accountID uuid.UUID) (time.Time, error) {
	n, last, err := u.kyc.RejectionsSince(ctx, accountID, u.now().Add(-kycRejectionWindow))
	if err != nil {
		return time.Time{}, fmt.Errorf("cooldownUntil: %w", err)
	}
	if n < kycRejectionLimit || last == nil {
		return time.Time{}, nil
	}
	if until := last.Add(kycCooldown); until.After(u.now()) {
		return until, nil
	}
	return time.Time{}, nil
}

// ensureCanSubmit refuses a second submission while one is under review, and
// any submission from a verified account: it would drop their badge to pending.
// A verified document that has since expired may be replaced.
func (u *KYCUsecase) ensureCanSubmit(ctx context.Context, accountID uuid.UUID) error {
	latest, err := u.kyc.LatestByProfile(ctx, accountID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("KYCUsecase.ensureCanSubmit: %w", err)
	}
	switch latest.Status {
	case entity.KYCSubRejected:
		until, err := u.cooldownUntil(ctx, accountID)
		if err != nil {
			return fmt.Errorf("KYCUsecase.ensureCanSubmit: %w", err)
		}
		if !until.IsZero() {
			return ErrKYCCooldown
		}
		return nil
	case entity.KYCSubApproved:
		if latest.DocExpiresOn != nil && latest.DocExpiresOn.Before(u.now()) {
			return nil
		}
		return ErrKYCAlreadyApproved
	default:
		return ErrKYCAlreadyPending
	}
}

// KYCView is the client-facing state — the document number is masked and
// storage keys never leave the service.
type KYCView struct {
	SubmissionID  uuid.UUID       `json:"submission_id"`
	DocType       string          `json:"doc_type"`
	Status        string          `json:"status"`
	OCRResult     json.RawMessage `json:"ocr_result,omitempty"` // redacted
	OCRConfidence *float64        `json:"ocr_confidence,omitempty"`
	RejectCode    string          `json:"reject_code,omitempty"`
	RejectReason  string          `json:"reject_reason,omitempty"`
	SubmittedAt   time.Time       `json:"submitted_at"`
	ReviewedAt    *time.Time      `json:"reviewed_at,omitempty"`
	VerifiedName  string          `json:"verified_name,omitempty"`
	DocExpiresOn  *time.Time      `json:"doc_expires_on,omitempty"`
	// CooldownUntil is set while repeated rejections pause new submissions.
	CooldownUntil *time.Time `json:"cooldown_until,omitempty"`
}

// KYCRelatedAccount is a verified account a submission collides with. Flag says
// how: doc_number_reused, or same_person when only the name and birth date agree.
type KYCRelatedAccount struct {
	AccountID   uuid.UUID `json:"account_id"`
	Username    string    `json:"username,omitempty"`
	DisplayName string    `json:"display_name,omitempty"`
	Flag        string    `json:"flag"`
}

// KYCQueueItem is one line of the reviewer queue.
type KYCQueueItem struct {
	KYCView
	AccountID   uuid.UUID `json:"account_id"`
	Username    string    `json:"username,omitempty"`
	DisplayName string    `json:"display_name,omitempty"`
	// Sides lists the document images this submission has.
	Sides []string `json:"sides"`
	// ChallengeCode is what the selfie must show.
	ChallengeCode string `json:"challenge_code,omitempty"`
	// Flags are the automatic checks that found something.
	Flags []string `json:"flags"`
	// Related lists the verified accounts behind those flags, for this reviewer only.
	Related []KYCRelatedAccount `json:"related,omitempty"`
	// Review is what was declared and what the document gave, when readable.
	Review *entity.KYCReviewData `json:"review,omitempty"`
	// NameConsistent and DOBConsistent compare the two. nil: nothing was read.
	// They say the data agrees, not that the person is the holder.
	NameConsistent *bool `json:"name_consistent,omitempty"`
	DOBConsistent  *bool `json:"dob_consistent,omitempty"`
	// NeedsDocNumber: the reviewer must type the number, nothing read it.
	NeedsDocNumber bool `json:"needs_doc_number"`
}

// GetOwn returns the caller's latest submission with the id number masked
// (§6.4: only the last 4 digits ever reach a client).
func (u *KYCUsecase) GetOwn(ctx context.Context, accountID uuid.UUID) (*KYCView, error) {
	s, err := u.kyc.LatestByProfile(ctx, accountID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrKYCNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.GetOwn: %w", err)
	}
	view := &KYCView{
		SubmissionID: s.ID, DocType: s.DocType, Status: s.Status,
		OCRResult: redactOCR(s.OCRResult), OCRConfidence: s.OCRConfidence,
		RejectCode: s.RejectCode, RejectReason: s.RejectReason, SubmittedAt: s.SubmittedAt, ReviewedAt: s.ReviewedAt,
		VerifiedName: s.VerifiedName, DocExpiresOn: s.DocExpiresOn,
	}
	if s.Status == entity.KYCSubRejected {
		until, err := u.cooldownUntil(ctx, accountID)
		if err != nil {
			return nil, fmt.Errorf("KYCUsecase.GetOwn: %w", err)
		}
		if !until.IsZero() {
			view.CooldownUntil = &until
		}
	}
	return view, nil
}

// redactOCR masks fields.id_number down to its last 4 digits. Unknown shapes
// pass through untouched except id_number-like keys.
func redactOCR(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return nil
	}
	var doc map[string]any
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil // never return something we couldn't inspect
	}
	if fields, ok := doc["fields"].(map[string]any); ok {
		if raw, exists := fields["id_number"]; exists {
			// Fail closed: only a string is masked in place. Any other shape
			// (number, null, nested object — an OCR client sending id_number
			// as a JSON number would otherwise skip the type assertion below
			// and leak the full digits) is redacted outright rather than
			// passed through unmasked.
			if num, ok := raw.(string); ok {
				fields["id_number"] = maskID(num)
			} else {
				fields["id_number"] = "****"
			}
		}
	}
	out, err := json.Marshal(doc)
	if err != nil {
		return nil
	}
	return out
}

func maskID(num string) string {
	if len(num) <= 4 {
		return strings.Repeat("*", len(num))
	}
	return strings.Repeat("*", len(num)-4) + num[len(num)-4:]
}

// ---- consumers ----

// OCRCompletedEvent is the M04 contract (02 spec §12).
type OCRCompletedEvent struct {
	SubmissionID uuid.UUID       `json:"submission_id"`
	Confidence   float64         `json:"confidence"`
	Fields       json.RawMessage `json:"fields"`
}

// HandleOCRCompleted stores the raw OCR outcome and moves pending →
// ai_passed/ai_flagged by confidence. Contents are never logged.
func (u *KYCUsecase) HandleOCRCompleted(ctx context.Context, body []byte) error {
	var evt OCRCompletedEvent
	if err := json.Unmarshal(body, &evt); err != nil {
		return errors.New("HandleOCRCompleted: undecodable payload") // no body in logs
	}
	if evt.SubmissionID == uuid.Nil {
		return errors.New("HandleOCRCompleted: missing submission_id")
	}
	status := entity.KYCSubAIFlagged
	if evt.Confidence >= u.confThreshold {
		status = entity.KYCSubAIPassed
	}
	result, _ := json.Marshal(map[string]any{"confidence": evt.Confidence, "fields": json.RawMessage(evt.Fields)})
	return u.kyc.SetOCRResult(ctx, evt.SubmissionID, result, evt.Confidence, status)
}

// ReviewInput is one reviewer's decision on a submission.
type ReviewInput struct {
	SubmissionID uuid.UUID
	ReviewedBy   uuid.UUID
	Approved     bool
	// Approval: the name as printed on the document, and its expiry when it has one
	// (YYYY-MM-DD; an old CCCD may have none).
	FullName     string
	DocExpiresOn string
	// DocNumber is required when nothing read it from the document.
	DocNumber string
	// OldDocNumber is the CMND the QR lists, read by the reviewer's browser
	// because the server's reader misses many real QRs.
	OldDocNumber string
	// ChecksConfirmed: the reviewer compared the face, the document in the
	// selfie and the code. Matching data alone proves nothing (ADR-033).
	ChecksConfirmed bool
	// Rejection: one of the reject codes; Reason is required for "other".
	RejectCode string
	Reason     string
}

func (in ReviewInput) decision(now time.Time) (entity.KYCDecision, error) {
	d := entity.KYCDecision{ReviewedBy: in.ReviewedBy, At: now}
	if !in.Approved {
		d.Status = entity.KYCSubRejected
		d.Reason = strings.TrimSpace(in.Reason)
		switch in.RejectCode {
		case entity.KYCRejectBlurry, entity.KYCRejectDocExpired, entity.KYCRejectDocInvalid,
			entity.KYCRejectSelfieMismatch, entity.KYCRejectSuspectedFake, entity.KYCRejectOther, entity.KYCRejectDocInUse:
			d.RejectCode = in.RejectCode
		default:
			return d, ErrKYCInvalidRejectCode
		}
		if utf8.RuneCountInString(d.Reason) > kycMaxReasonLen || (d.RejectCode == entity.KYCRejectOther && d.Reason == "") {
			return d, ErrKYCInvalidReason
		}
		return d, nil
	}
	d.Status = entity.KYCSubApproved
	if !in.ChecksConfirmed {
		return d, ErrKYCChecksRequired
	}
	d.VerifiedName = strings.Join(strings.Fields(in.FullName), " ")
	if n := utf8.RuneCountInString(d.VerifiedName); n < 2 || n > kycMaxNameLen || strings.IndexFunc(d.VerifiedName, unicode.IsControl) >= 0 {
		return d, ErrKYCInvalidName
	}
	if in.DocExpiresOn != "" {
		expires, err := time.Parse(time.DateOnly, in.DocExpiresOn)
		if err != nil || !expires.After(now) {
			return d, ErrKYCInvalidExpiry // an expired document is a rejection, not an approval
		}
		d.DocExpiresOn = &expires
	}
	return d, nil
}

// Review finalizes a submission: status + profiles.kyc_status in one
// transaction, then the original images are DELETED (§6.4 retention 0 —
// hashes, the verified name and the expiry remain).
func (u *KYCUsecase) Review(ctx context.Context, in ReviewInput) (*entity.KYCSubmission, error) {
	decision, err := in.decision(u.now())
	if err != nil {
		return nil, err
	}
	profileStatus := entity.KYCRejected
	if in.Approved {
		profileStatus = entity.KYCApproved
	}

	var reviewed *entity.KYCSubmission
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		current, err := r.KYC.GetByID(ctx, in.SubmissionID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrKYCNotFound
		}
		if err != nil {
			return err
		}
		if current.ProfileID == in.ReviewedBy {
			return ErrKYCSelfReview
		}
		if in.Approved {
			numberHMAC := current.DocNumberHMAC
			if numberHMAC == "" {
				number, ok := normalizeDocNumber(current.DocType, in.DocNumber)
				if !ok {
					return ErrKYCInvalidDocNumber
				}
				numberHMAC = u.numberHMAC(number)
				decision.DocNumberHMAC = numberHMAC
			}
			claims := []string{numberHMAC}
			data := u.openReviewData(current.ReviewData)
			if data != nil && data.OldNumberHMAC != "" {
				claims = append(claims, data.OldNumberHMAC)
			}
			if in.OldDocNumber != "" {
				old, ok := normalizeDocNumber("cmnd", in.OldDocNumber)
				if !ok {
					return ErrKYCInvalidDocNumber
				}
				claims = append(claims, u.numberHMAC(old))
			}
			for _, key := range claims {
				free, err := r.KYC.ClaimDocNumber(ctx, key, current.ProfileID)
				if err != nil {
					return err
				}
				if !free {
					return ErrKYCDocInUse
				}
			}
			if data != nil {
				if err := r.KYC.RecordIdentity(ctx, u.identityHMAC(decision.VerifiedName, birthDate(*data)), current.ProfileID); err != nil {
					return err
				}
			}
		}
		s, err := r.KYC.SetReviewed(ctx, in.SubmissionID, decision)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrKYCAlreadyReviewed // another reviewer got there first
		}
		if errors.Is(err, repository.ErrInvalidRef) {
			return fmt.Errorf("%w: reviewed_by must be an existing account", ErrValidation)
		}
		if err != nil {
			return err
		}
		reviewed = s
		if err := r.Profiles.SetKYCStatus(ctx, s.ProfileID, profileStatus); err != nil {
			return err
		}
		// Module 06 (ADR-006 Phase 5): dispute-service trusts rights-holder
		// reports from KYC-verified accounts. Profile id = account id.
		return r.Outbox.Insert(ctx, "profile.kyc_reviewed", map[string]any{
			"account_id": s.ProfileID, "kyc_status": profileStatus, "at": u.now(),
		})
	})
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.Review: %w", err)
	}
	if u.audit != nil {
		meta, _ := json.Marshal(map[string]any{"submission_id": reviewed.ID, "status": reviewed.Status, "reject_code": reviewed.RejectCode, "reviewer": in.ReviewedBy})
		u.audit.Enqueue(entity.AuditLog{
			AccountID:    &reviewed.ProfileID,
			Action:       "kyc.reviewed",
			ResourceType: "kyc_submission",
			ResourceID:   reviewed.ID.String(),
			Metadata:     meta,
		})
	}

	// Retention 0 after a decision — for rejections too: rejected users
	// resubmit, and holding their documents is pure liability. What fails
	// here stays unmarked, so the sweep retries it.
	cleanupCtx := context.WithoutCancel(ctx)
	if u.deleteImages(cleanupCtx, reviewed) {
		if err := u.kyc.MarkImagesDeleted(cleanupCtx, reviewed.ID, u.now()); err != nil {
			log.Printf("kyc: mark deleted %s: %v", reviewed.ID, err)
		}
	}
	return reviewed, nil
}

var (
	cccdNumberRe     = regexp.MustCompile(`^[0-9]{12}$`)
	cmndNumberRe     = regexp.MustCompile(`^[0-9]{9}$|^[0-9]{12}$`)
	passportNumberRe = regexp.MustCompile(`^[A-Z0-9]{6,12}$`)
)

func normalizeDocNumber(docType, number string) (string, bool) {
	clean := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(number), " ", ""))
	switch docType {
	case "cccd":
		return clean, cccdNumberRe.MatchString(clean)
	case "cmnd":
		return clean, cmndNumberRe.MatchString(clean)
	default:
		return clean, passportNumberRe.MatchString(clean)
	}
}

// deleteImages removes the encrypted originals and reports whether all are gone.
func (u *KYCUsecase) deleteImages(ctx context.Context, s *entity.KYCSubmission) bool {
	return u.deleteKeys(ctx, s.FrontKey, s.BackKey, s.SelfieKey)
}

// deleteKeys logs failures by key only: the key names no document content.
func (u *KYCUsecase) deleteKeys(ctx context.Context, keys ...string) bool {
	done := true
	for _, key := range keys {
		if key == "" {
			continue
		}
		if err := u.store.Delete(ctx, key); err != nil {
			log.Printf("kyc: delete %s failed: %v", key, err)
			done = false
		}
	}
	return done
}

// ---- reviewer surface ----

// ListPending pages submissions awaiting a reviewer, oldest first.
// ponytail: a few queries per item (profile, related accounts); admin-only, 20 per page. Batch the profile reads with ListByAccountIDs if the queue gets slow (ADR-057).
func (u *KYCUsecase) ListPending(ctx context.Context, limit, offset int) ([]KYCQueueItem, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	rows, err := u.kyc.ListPending(ctx, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.ListPending: %w", err)
	}
	out := make([]KYCQueueItem, len(rows))
	for i, s := range rows {
		item := KYCQueueItem{
			AccountID: s.ProfileID, ChallengeCode: s.ChallengeCode, Flags: s.Flags, NeedsDocNumber: s.DocNumberHMAC == "",
			Review: u.openReviewData(s.ReviewData),
			KYCView: KYCView{
				SubmissionID: s.ID, DocType: s.DocType, Status: s.Status,
				OCRResult: redactOCR(s.OCRResult), OCRConfidence: s.OCRConfidence,
				SubmittedAt: s.SubmittedAt,
			},
		}
		if item.Flags == nil {
			item.Flags = []string{}
		}
		if r := item.Review; r != nil && r.ReadName != "" {
			name, dob := kycdoc.SameName(r.DeclaredName, r.ReadName), r.DeclaredDOB == r.ReadDOB
			item.NameConsistent, item.DOBConsistent = &name, &dob
		}
		for side, key := range map[string]string{"front": s.FrontKey, "back": s.BackKey, "selfie": s.SelfieKey} {
			if key != "" {
				item.Sides = append(item.Sides, side)
			}
		}
		slices.Sort(item.Sides)
		p, err := u.profiles.GetByAccountID(ctx, s.ProfileID)
		if err != nil && !errors.Is(err, repository.ErrNotFound) {
			return nil, fmt.Errorf("KYCUsecase.ListPending: %w", err)
		}
		if p != nil {
			item.Username, item.DisplayName = p.Username, p.DisplayName
		}
		if item.Review != nil {
			if item.Related, err = u.relatedAccounts(ctx, &s, *item.Review); err != nil {
				return nil, fmt.Errorf("KYCUsecase.ListPending: %w", err)
			}
			item.Flags = withRelatedFlags(item.Flags, item.Related)
			for j := range item.Related {
				account := &item.Related[j]
				p, err := u.profiles.GetByAccountID(ctx, account.AccountID)
				if err != nil && !errors.Is(err, repository.ErrNotFound) {
					return nil, fmt.Errorf("KYCUsecase.ListPending: %w", err)
				}
				if p != nil {
					account.Username, account.DisplayName = p.Username, p.DisplayName
				}
			}
		}
		out[i] = item
	}
	return out, nil
}

// AdminImage decrypts one document image for an admin reviewer. EVERY read
// is audited (§6.4: reads leave a trace; the disk store replaces S3 signed
// URLs until Phase 7 swaps the backend).
func (u *KYCUsecase) AdminImage(ctx context.Context, submissionID uuid.UUID, side, adminID string) ([]byte, error) {
	s, err := u.kyc.GetByID(ctx, submissionID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrKYCNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.AdminImage: %w", err)
	}
	var key string
	switch side {
	case "front":
		key = s.FrontKey
	case "back":
		key = s.BackKey
	case "selfie":
		key = s.SelfieKey
	}
	if key == "" {
		return nil, ErrKYCNotFound // side absent or already deleted after review
	}
	blob, err := u.store.Get(ctx, key)
	if err != nil {
		return nil, ErrKYCNotFound // deleted post-review
	}
	if len(blob) <= kycNonceSize {
		return nil, fmt.Errorf("KYCUsecase.AdminImage: blob too short")
	}
	plain, err := u.cipher.Decrypt(blob[kycNonceSize:], blob[:kycNonceSize])
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.AdminImage: decrypt: %w", err)
	}
	if u.audit != nil {
		meta, _ := json.Marshal(map[string]any{"submission_id": submissionID, "side": side, "admin": adminID})
		u.audit.Enqueue(entity.AuditLog{
			AccountID:    &s.ProfileID,
			Action:       "kyc.image_read",
			ResourceType: "kyc_submission",
			ResourceID:   submissionID.String(),
			Metadata:     meta,
		})
	}
	return plain, nil
}
