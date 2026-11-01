package usecase

// The live selfie (ADR-033): a one-time code the user holds up next to their
// document, so a photo bought or leaked earlier is useless. The selfie arrives
// from this browser or, through a one-time link, from the user's phone; both
// land on the challenge, and Submit only ever takes a captured challenge.

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"image/png"
	"math/big"
	"strings"
	"time"

	"github.com/boombuler/barcode"
	"github.com/boombuler/barcode/qr"
	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/imaging"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

const (
	kycChallengeTTL     = 15 * time.Minute
	kycChallengesPerDay = 10
	kycCodeLen          = 6
	kycCodeAlphabet     = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O or 1/I: read off a photo
	kycHandoffPath      = "/kyc-selfie#"                     // a fragment never reaches a server log
	kycHandoffQRSize    = 256
)

// Challenge errors.
var (
	ErrKYCChallengeInvalid = errors.New("kyc challenge missing, expired or already used")
	ErrKYCChallengeLimit   = errors.New("too many kyc challenges today")
)

// KYCChallengeStart is what the browser needs to run the selfie step.
type KYCChallengeStart struct {
	ChallengeID uuid.UUID `json:"challenge_id"`
	Code        string    `json:"code"`
	ExpiresAt   time.Time `json:"expires_at"`
	// HandoffURL opens the selfie step on a phone, without signing it in.
	HandoffURL string `json:"handoff_url"`
	QRPNG      string `json:"qr_png_base64"`
}

// KYCChallengeState tells the browser whether the phone has finished.
type KYCChallengeState struct {
	Code      string    `json:"code"`
	Captured  bool      `json:"captured"`
	ExpiresAt time.Time `json:"expires_at"`
}

// StartChallenge records the consent and issues the code. Consent comes first
// because the next thing the user sends is their face.
func (u *KYCUsecase) StartChallenge(ctx context.Context, accountID uuid.UUID, consentVersion string) (*KYCChallengeStart, error) {
	if consentVersion != entity.KYCConsentVersion {
		return nil, ErrKYCConsentRequired
	}
	if err := u.ensureCanSubmit(ctx, accountID); err != nil {
		return nil, err
	}
	n, err := u.kyc.CountChallengesSince(ctx, accountID, u.now().Add(-24*time.Hour))
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.StartChallenge: %w", err)
	}
	if n >= kycChallengesPerDay {
		return nil, ErrKYCChallengeLimit
	}
	code, err := randomKYCCode()
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.StartChallenge: %w", err)
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return nil, fmt.Errorf("KYCUsecase.StartChallenge: %w", err)
	}
	token := base64.RawURLEncoding.EncodeToString(buf)
	id, err := uuid.NewV7()
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.StartChallenge: %w", err)
	}
	ch := &entity.KYCChallenge{
		ID: id, ProfileID: accountID, Code: code, HandoffHash: hashHandoff(token),
		ConsentVersion: consentVersion, ExpiresAt: u.now().Add(kycChallengeTTL), CreatedAt: u.now(),
	}
	if err := u.kyc.CreateChallenge(ctx, ch); err != nil {
		return nil, fmt.Errorf("KYCUsecase.StartChallenge: %w", err)
	}
	link := strings.TrimRight(u.appURL, "/") + kycHandoffPath + token
	qrPNG, err := qrPNGBase64(link)
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.StartChallenge: %w", err)
	}
	return &KYCChallengeStart{ChallengeID: ch.ID, Code: code, ExpiresAt: ch.ExpiresAt, HandoffURL: link, QRPNG: qrPNG}, nil
}

// ChallengeState reports a challenge of the caller.
func (u *KYCUsecase) ChallengeState(ctx context.Context, accountID, id uuid.UUID) (*KYCChallengeState, error) {
	ch, err := u.ownChallenge(ctx, accountID, id)
	if err != nil {
		return nil, err
	}
	return &KYCChallengeState{Code: ch.Code, Captured: ch.CapturedAt != nil, ExpiresAt: ch.ExpiresAt}, nil
}

// UploadChallengeSelfie takes the selfie from the signed-in browser (webcam, or a phone already signed in).
func (u *KYCUsecase) UploadChallengeSelfie(ctx context.Context, accountID, id uuid.UUID, photo []byte) error {
	ch, err := u.ownChallenge(ctx, accountID, id)
	if err != nil {
		return err
	}
	return u.storeSelfie(ctx, ch, photo)
}

// HandoffState is all a phone link may learn: the code to write down, nothing about the person.
func (u *KYCUsecase) HandoffState(ctx context.Context, token string) (*KYCChallengeState, error) {
	ch, err := u.handoffChallenge(ctx, token)
	if err != nil {
		return nil, err
	}
	return &KYCChallengeState{Code: ch.Code, Captured: ch.CapturedAt != nil, ExpiresAt: ch.ExpiresAt}, nil
}

// UploadHandoffSelfie takes the selfie from the phone. The link works once.
func (u *KYCUsecase) UploadHandoffSelfie(ctx context.Context, token string, photo []byte) error {
	ch, err := u.handoffChallenge(ctx, token)
	if err != nil {
		return err
	}
	return u.storeSelfie(ctx, ch, photo)
}

func (u *KYCUsecase) ownChallenge(ctx context.Context, accountID, id uuid.UUID) (*entity.KYCChallenge, error) {
	ch, err := u.kyc.GetChallenge(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrKYCChallengeInvalid
	}
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.ownChallenge: %w", err)
	}
	if ch.ProfileID != accountID {
		return nil, ErrKYCChallengeInvalid
	}
	return ch, nil
}

func (u *KYCUsecase) handoffChallenge(ctx context.Context, token string) (*entity.KYCChallenge, error) {
	ch, err := u.kyc.GetChallengeByHandoff(ctx, hashHandoff(token))
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrKYCChallengeInvalid
	}
	if err != nil {
		return nil, fmt.Errorf("KYCUsecase.handoffChallenge: %w", err)
	}
	if ch.UsedAt != nil || !ch.ExpiresAt.After(u.now()) {
		return nil, ErrKYCChallengeInvalid
	}
	return ch, nil
}

func (u *KYCUsecase) storeSelfie(ctx context.Context, ch *entity.KYCChallenge, photo []byte) error {
	if ch.UsedAt != nil || ch.CapturedAt != nil || !ch.ExpiresAt.After(u.now()) {
		return ErrKYCChallengeInvalid
	}
	key := fmt.Sprintf("kyc/%s/challenge/%s/selfie.jpg.enc", ch.ProfileID, ch.ID)
	hash, err := u.storeImage(ctx, key, photo)
	if err != nil {
		return err
	}
	ok, err := u.kyc.SetChallengeSelfie(ctx, ch.ID, key, hash, u.now())
	if err != nil {
		return fmt.Errorf("KYCUsecase.storeSelfie: %w", err)
	}
	if !ok {
		return ErrKYCChallengeInvalid // a second upload raced this one and won
	}
	return nil
}

// storeImage normalizes (magic bytes, EXIF strip), encrypts and stores a photo.
// It returns the sha256 of the normalized image.
func (u *KYCUsecase) storeImage(ctx context.Context, key string, data []byte) (string, error) {
	normalized, err := imaging.ProcessDocument(data)
	if err != nil {
		return "", err
	}
	hash, err := u.putNormalized(ctx, key, normalized)
	if err != nil {
		return "", err
	}
	return hash, nil
}

func (u *KYCUsecase) putNormalized(ctx context.Context, key string, normalized []byte) (string, error) {
	digest := sha256.Sum256(normalized)
	ciphertext, nonce, err := u.cipher.Encrypt(normalized)
	if err != nil {
		return "", fmt.Errorf("KYCUsecase.putNormalized: encrypt: %w", err)
	}
	// blob layout: nonce || ciphertext
	if err := u.store.Put(ctx, key, "application/octet-stream", append(nonce, ciphertext...)); err != nil {
		return "", fmt.Errorf("KYCUsecase.putNormalized: store: %w", err)
	}
	return hex.EncodeToString(digest[:]), nil
}

func hashHandoff(token string) string {
	digest := sha256.Sum256([]byte(token))
	return hex.EncodeToString(digest[:])
}

func randomKYCCode() (string, error) {
	var sb strings.Builder
	limit := big.NewInt(int64(len(kycCodeAlphabet)))
	for i := 0; i < kycCodeLen; i++ {
		n, err := rand.Int(rand.Reader, limit)
		if err != nil {
			return "", fmt.Errorf("randomKYCCode: %w", err)
		}
		sb.WriteByte(kycCodeAlphabet[n.Int64()])
	}
	return sb.String(), nil
}

func qrPNGBase64(content string) (string, error) {
	code, err := qr.Encode(content, qr.M, qr.Auto)
	if err != nil {
		return "", fmt.Errorf("qrPNGBase64: %w", err)
	}
	scaled, err := barcode.Scale(code, kycHandoffQRSize, kycHandoffQRSize)
	if err != nil {
		return "", fmt.Errorf("qrPNGBase64: %w", err)
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, scaled); err != nil {
		return "", fmt.Errorf("qrPNGBase64: %w", err)
	}
	return base64.StdEncoding.EncodeToString(buf.Bytes()), nil
}
