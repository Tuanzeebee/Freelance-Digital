package usecase

// 2FA / TOTP (01_AUTH_WALLET.md §6.5, auth-9): RFC 6238 SHA-1 6-digit codes
// with ±1 step skew, replay protection via last_used_step, AES-256-GCM-sealed
// secrets, and 10 single-use argon2id-hashed recovery codes. Password login
// on a TOTP-enabled account yields an intermediate mfa_token (TTL 5m) instead
// of a session; /auth/mfa/verify exchanges it for the real token pair.

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"image/png"
	"math/big"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/pquerna/otp"
	"github.com/pquerna/otp/totp"

	appcrypto "github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/token"
)

var (
	ErrMFATokenInvalid    = errors.New("mfa token invalid or expired")
	ErrMFACodeInvalid     = errors.New("mfa code invalid")
	ErrTOTPAlreadyEnabled = errors.New("totp already enabled")
	ErrTOTPNotSetup       = errors.New("totp not set up")
)

const (
	mfaTokenTTL       = 5 * time.Minute // spec §4: mfa_token TTL 5p
	mfaMaxAttempts    = 5               // spec §7: 5 / 15p per account → lock 15p
	mfaAttemptsWindow = 15 * time.Minute
	totpIssuer        = "Prova"
	totpPeriod        = 30
	recoveryCodeCount = 10
	recoveryCodeLen   = 10 // 10 chars base32 (§6.5)
	recoveryAlphabet  = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
)

func mfaTokenKey(tokenHash string) string { return "auth:mfa:" + tokenHash }
func mfaAttemptsKey(id uuid.UUID) string  { return "auth:mfa:attempts:" + id.String() }
func totpValidateOpts() totp.ValidateOpts {
	return totp.ValidateOpts{
		Period:    totpPeriod,
		Digits:    otp.DigitsSix,
		Algorithm: otp.AlgorithmSHA1,
	}
}

// issueMFAToken mints the opaque intermediate token a TOTP-enabled login gets
// instead of a session.
func (u *AuthUsecase) issueMFAToken(ctx context.Context, accountID uuid.UUID) (string, error) {
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("issueMFAToken: %w", err)
	}
	raw := base64.RawURLEncoding.EncodeToString(buf)
	if err := u.codes.Set(ctx, mfaTokenKey(hashCode(raw)), accountID.String(), mfaTokenTTL); err != nil {
		return "", fmt.Errorf("issueMFAToken: store: %w", err)
	}
	return raw, nil
}

// MFAVerify exchanges a valid mfa_token + second factor (TOTP or recovery
// code) for a token pair. Wrong codes count toward the §7 limit: the 6th
// attempt locks the account for 15 minutes.
func (u *AuthUsecase) MFAVerify(ctx context.Context, mfaToken, code string, meta SessionMeta) (*AuthOutput, error) {
	idStr, err := u.codes.Get(ctx, mfaTokenKey(hashCode(mfaToken)))
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.MFAVerify: %w", err)
	}
	if idStr == "" {
		return nil, ErrMFATokenInvalid
	}
	accountID, err := uuid.Parse(idStr)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.MFAVerify: parse id: %w", err)
	}
	acct, err := u.accounts.GetByID(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.MFAVerify: %w", err)
	}

	if err := u.countMFAAttempt(ctx, acct.ID, meta); err != nil {
		if errors.Is(err, ErrAccountLocked) {
			_ = u.codes.Del(ctx, mfaTokenKey(hashCode(mfaToken)))
		}
		return nil, fmt.Errorf("AuthUsecase.MFAVerify: %w", err)
	}

	if err := u.guardAccountLoginable(acct); err != nil {
		return nil, err
	}

	amr, err := u.checkSecondFactor(ctx, acct.ID, code)
	if err != nil {
		u.enqueueAudit(acct.ID, "mfa.failed", meta, "")
		return nil, err
	}

	// Success: burn the intermediate token and the attempt counter.
	if _, err := u.codes.GetDel(ctx, mfaTokenKey(hashCode(mfaToken))); err != nil {
		return nil, fmt.Errorf("AuthUsecase.MFAVerify: consume: %w", err)
	}
	_ = u.codes.Del(ctx, mfaAttemptsKey(acct.ID))

	if err := u.accounts.UpdateLastLogin(ctx, acct.ID, u.now()); err != nil {
		return nil, fmt.Errorf("AuthUsecase.MFAVerify: %w", err)
	}
	u.emitEvent(ctx, "auth.login.succeeded", map[string]any{
		"account_id": acct.ID, "method": "mfa", "ip": meta.IP, "at": u.now(),
	})
	u.enqueueAudit(acct.ID, "login.success", meta, "mfa")
	return u.issueSession(ctx, acct, amr, meta)
}

// countMFAAttempt spends one of the §7 attempts and locks the account past the
// limit. Login and step-up share the counter, so guesses cannot move between them.
func (u *AuthUsecase) countMFAAttempt(ctx context.Context, accountID uuid.UUID, meta SessionMeta) error {
	attempts, err := u.codes.Incr(ctx, mfaAttemptsKey(accountID), mfaAttemptsWindow)
	if err != nil {
		return fmt.Errorf("countMFAAttempt: %w", err)
	}
	if attempts <= mfaMaxAttempts {
		return nil
	}
	until := u.now().Add(lockDuration)
	if err := u.accounts.SetFailedLogin(ctx, accountID, 0, &until); err != nil {
		return fmt.Errorf("countMFAAttempt: lock: %w", err)
	}
	u.enqueueAudit(accountID, "mfa.locked", meta, "too many mfa attempts")
	return ErrAccountLocked
}

// stepUp asks a signed-in user for a second factor before a sensitive change:
// a stolen access token alone must not be able to guess its way past it.
// StepUp checks a second factor for a sensitive action outside login (ADR-060 consent):
// the attempt counter, TOTP replay protection, recovery codes and the mfa.failed audit apply.
func (u *AuthUsecase) StepUp(ctx context.Context, accountID uuid.UUID, code string, meta SessionMeta) error {
	return u.stepUp(ctx, accountID, code, meta)
}

func (u *AuthUsecase) stepUp(ctx context.Context, accountID uuid.UUID, code string, meta SessionMeta) error {
	if err := u.countMFAAttempt(ctx, accountID, meta); err != nil {
		return err
	}
	if _, err := u.checkSecondFactor(ctx, accountID, code); err != nil {
		u.enqueueAudit(accountID, "mfa.failed", meta, "step-up")
		return err
	}
	_ = u.codes.Del(ctx, mfaAttemptsKey(accountID))
	return nil
}

// checkSecondFactor validates a 6-digit TOTP (with replay protection) or a
// 10-char recovery code (single-use). Returns the amr claim values.
func (u *AuthUsecase) checkSecondFactor(ctx context.Context, accountID uuid.UUID, code string) ([]string, error) {
	code = strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(code), "-", ""))
	if isSixDigits(code) {
		if err := u.verifyTOTP(ctx, accountID, code); err != nil {
			return nil, err
		}
		return []string{"pwd", "otp"}, nil
	}
	if err := u.consumeRecoveryCode(ctx, accountID, code); err != nil {
		return nil, err
	}
	return []string{"pwd", "rec"}, nil
}

func isSixDigits(s string) bool {
	if len(s) != 6 {
		return false
	}
	for _, ch := range s {
		if ch < '0' || ch > '9' {
			return false
		}
	}
	return true
}

// verifyTOTP checks the code against the confirmed secret with ±1 step skew
// and enforces §6.5 replay protection: a step may authenticate only once.
func (u *AuthUsecase) verifyTOTP(ctx context.Context, accountID uuid.UUID, code string) error {
	sec, err := u.totp.GetSecret(ctx, accountID)
	if errors.Is(err, repository.ErrNotFound) {
		return ErrMFACodeInvalid
	}
	if err != nil {
		return fmt.Errorf("verifyTOTP: %w", err)
	}
	if sec.ConfirmedAt == nil {
		return ErrMFACodeInvalid
	}
	secret, err := u.totpCipher.Decrypt(sec.SecretEncrypted, sec.Nonce)
	if err != nil {
		return fmt.Errorf("verifyTOTP: decrypt: %w", err)
	}
	step, ok := u.matchTOTPStep(string(secret), code)
	if !ok {
		return ErrMFACodeInvalid
	}
	if sec.LastUsedStep != nil && step <= *sec.LastUsedStep {
		return ErrMFACodeInvalid // replay within the accepted window
	}
	if err := u.totp.SetLastUsedStep(ctx, accountID, step); err != nil {
		return fmt.Errorf("verifyTOTP: watermark: %w", err)
	}
	return nil
}

// matchTOTPStep tries the current step and ±1 (spec §6.5 skew) and returns
// the step that matched.
func (u *AuthUsecase) matchTOTPStep(secret, code string) (int64, bool) {
	nowStep := u.now().Unix() / totpPeriod
	for _, delta := range []int64{0, -1, 1} {
		step := nowStep + delta
		expected, err := totp.GenerateCodeCustom(secret, time.Unix(step*totpPeriod, 0), totpValidateOpts())
		if err == nil && subtle.ConstantTimeCompare([]byte(expected), []byte(code)) == 1 {
			return step, true
		}
	}
	return 0, false
}

// consumeRecoveryCode burns a matching unused recovery code.
func (u *AuthUsecase) consumeRecoveryCode(ctx context.Context, accountID uuid.UUID, code string) error {
	unused, err := u.totp.ListUnusedRecoveryCodes(ctx, accountID)
	if err != nil {
		return fmt.Errorf("consumeRecoveryCode: %w", err)
	}
	for _, rc := range unused {
		ok, _, err := appcrypto.VerifyPassword(rc.CodeHash, code)
		if err != nil {
			return fmt.Errorf("consumeRecoveryCode: %w", err)
		}
		if ok {
			if err := u.totp.MarkRecoveryCodeUsed(ctx, rc.ID, u.now()); err != nil {
				return fmt.Errorf("consumeRecoveryCode: %w", err)
			}
			return nil
		}
	}
	return ErrMFACodeInvalid
}

// TOTPSetup generates a fresh secret for the account, seals it, and returns
// the otpauth:// URI plus a QR PNG (base64) for the authenticator app. The
// secret stays unconfirmed (and 2FA off) until TOTPConfirm.
func (u *AuthUsecase) TOTPSetup(ctx context.Context, accountID uuid.UUID) (otpauthURL, qrPNGBase64 string, err error) {
	acct, err := u.accounts.GetByID(ctx, accountID)
	if err != nil {
		return "", "", fmt.Errorf("AuthUsecase.TOTPSetup: %w", err)
	}
	if acct.TOTPEnabled {
		return "", "", ErrTOTPAlreadyEnabled
	}
	accountName := acct.Email
	if accountName == "" {
		accountName = acct.ID.String()
	}
	key, err := totp.Generate(totp.GenerateOpts{
		Issuer:      totpIssuer,
		AccountName: accountName,
		Period:      totpPeriod,
		Digits:      otp.DigitsSix,
		Algorithm:   otp.AlgorithmSHA1,
	})
	if err != nil {
		return "", "", fmt.Errorf("AuthUsecase.TOTPSetup: generate: %w", err)
	}
	sealed, nonce, err := u.totpCipher.Encrypt([]byte(key.Secret()))
	if err != nil {
		return "", "", fmt.Errorf("AuthUsecase.TOTPSetup: seal: %w", err)
	}
	if err := u.totp.UpsertSecret(ctx, accountID, sealed, nonce); err != nil {
		return "", "", fmt.Errorf("AuthUsecase.TOTPSetup: %w", err)
	}

	img, err := key.Image(256, 256)
	if err != nil {
		return "", "", fmt.Errorf("AuthUsecase.TOTPSetup: qr: %w", err)
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return "", "", fmt.Errorf("AuthUsecase.TOTPSetup: png: %w", err)
	}
	u.enqueueAudit(accountID, "2fa.setup_started", SessionMeta{}, "")
	return key.URL(), base64.StdEncoding.EncodeToString(buf.Bytes()), nil
}

// TOTPConfirm validates the first code, flips 2FA on and returns the 10
// recovery codes — plaintext is shown exactly once.
func (u *AuthUsecase) TOTPConfirm(ctx context.Context, accountID uuid.UUID, code string) ([]string, error) {
	acct, err := u.accounts.GetByID(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.TOTPConfirm: %w", err)
	}
	if acct.TOTPEnabled {
		return nil, ErrTOTPAlreadyEnabled
	}
	sec, err := u.totp.GetSecret(ctx, accountID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrTOTPNotSetup
	}
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.TOTPConfirm: %w", err)
	}
	secret, err := u.totpCipher.Decrypt(sec.SecretEncrypted, sec.Nonce)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.TOTPConfirm: decrypt: %w", err)
	}
	step, ok := u.matchTOTPStep(string(secret), strings.TrimSpace(code))
	if !ok {
		return nil, ErrMFACodeInvalid
	}

	plain, hashes, err := generateRecoveryCodes()
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.TOTPConfirm: %w", err)
	}
	now := u.now()
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.TOTP.ConfirmSecret(ctx, accountID, now); err != nil {
			return err
		}
		if err := r.TOTP.SetLastUsedStep(ctx, accountID, step); err != nil {
			return err
		}
		if err := r.Accounts.SetTOTPEnabled(ctx, accountID, true); err != nil {
			return err
		}
		if err := r.TOTP.DeleteRecoveryCodes(ctx, accountID); err != nil {
			return err
		}
		if err := r.TOTP.InsertRecoveryCodes(ctx, accountID, hashes); err != nil {
			return err
		}
		return r.Outbox.Insert(ctx, "auth.2fa.enabled", map[string]any{
			"account_id": accountID, "at": now,
		})
	})
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.TOTPConfirm: %w", err)
	}
	u.enqueueAudit(accountID, "2fa.enabled", SessionMeta{}, "")
	return plain, nil
}

// TOTPDisable turns 2FA off. Step-up required (§6.5): the caller must present
// a currently-valid TOTP or recovery code, not just a bearer token. The account
// loses a layer of protection, so every other session is signed out too;
// rawRefresh identifies the caller's own session, which stays.
func (u *AuthUsecase) TOTPDisable(ctx context.Context, accountID uuid.UUID, code, rawRefresh string, meta SessionMeta) error {
	acct, err := u.accounts.GetByID(ctx, accountID)
	if err != nil {
		return fmt.Errorf("AuthUsecase.TOTPDisable: %w", err)
	}
	if !acct.TOTPEnabled {
		return ErrTOTPNotSetup
	}
	if err := u.stepUp(ctx, accountID, code, meta); err != nil {
		return fmt.Errorf("AuthUsecase.TOTPDisable: %w", err)
	}
	keep, err := u.ownFamily(ctx, accountID, rawRefresh)
	if err != nil {
		return fmt.Errorf("AuthUsecase.TOTPDisable: %w", err)
	}
	now := u.now()
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.TOTP.DeleteSecret(ctx, accountID); err != nil {
			return err
		}
		if err := r.TOTP.DeleteRecoveryCodes(ctx, accountID); err != nil {
			return err
		}
		if err := r.Accounts.SetTOTPEnabled(ctx, accountID, false); err != nil {
			return err
		}
		if keep != nil {
			if err := r.Refresh.RevokeOtherFamilies(ctx, accountID, *keep); err != nil {
				return err
			}
		} else if err := r.Refresh.RevokeAllForAccount(ctx, accountID); err != nil {
			return err
		}
		return r.Outbox.Insert(ctx, "auth.2fa.disabled", map[string]any{
			"account_id": accountID, "at": now,
		})
	})
	if err != nil {
		return fmt.Errorf("AuthUsecase.TOTPDisable: %w", err)
	}
	u.enqueueAudit(accountID, "2fa.disabled", meta, "")
	return nil
}

// ownFamily resolves the refresh token of the caller's session to its family.
// nil when it cannot be told (no cookie, stale or foreign token): the caller
// then loses this session as well, the safe side.
func (u *AuthUsecase) ownFamily(ctx context.Context, accountID uuid.UUID, rawRefresh string) (*uuid.UUID, error) {
	if rawRefresh == "" {
		return nil, nil
	}
	tok, err := u.refresh.GetByHash(ctx, token.HashRefreshToken(rawRefresh))
	if errors.Is(err, repository.ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("ownFamily: %w", err)
	}
	if tok.AccountID != accountID || tok.UsedAt != nil || tok.RevokedAt != nil || !tok.ExpiresAt.After(u.now()) {
		return nil, nil
	}
	return &tok.FamilyID, nil
}

// TOTPStatus is what the security page shows about the account's 2FA.
type TOTPStatus struct {
	Enabled                bool       `json:"enabled"`
	EnabledAt              *time.Time `json:"enabled_at,omitempty"`
	RecoveryCodesRemaining int        `json:"recovery_codes_remaining"`
}

// GetTOTPStatus reports whether 2FA is on, since when, and the unused recovery codes left.
func (u *AuthUsecase) GetTOTPStatus(ctx context.Context, accountID uuid.UUID) (*TOTPStatus, error) {
	acct, err := u.accounts.GetByID(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.GetTOTPStatus: %w", err)
	}
	if !acct.TOTPEnabled {
		return &TOTPStatus{}, nil
	}
	sec, err := u.totp.GetSecret(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.GetTOTPStatus: %w", err)
	}
	unused, err := u.totp.ListUnusedRecoveryCodes(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.GetTOTPStatus: %w", err)
	}
	return &TOTPStatus{Enabled: true, EnabledAt: sec.ConfirmedAt, RecoveryCodesRemaining: len(unused)}, nil
}

// RegenerateRecoveryCodes replaces all recovery codes behind the same step-up
// as disabling 2FA. The old codes stop working; the new ones are shown once.
func (u *AuthUsecase) RegenerateRecoveryCodes(ctx context.Context, accountID uuid.UUID, code string, meta SessionMeta) ([]string, error) {
	acct, err := u.accounts.GetByID(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.RegenerateRecoveryCodes: %w", err)
	}
	if !acct.TOTPEnabled {
		return nil, ErrTOTPNotSetup
	}
	if err := u.stepUp(ctx, accountID, code, meta); err != nil {
		return nil, fmt.Errorf("AuthUsecase.RegenerateRecoveryCodes: %w", err)
	}
	plain, hashes, err := generateRecoveryCodes()
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.RegenerateRecoveryCodes: %w", err)
	}
	now := u.now()
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.TOTP.DeleteRecoveryCodes(ctx, accountID); err != nil {
			return err
		}
		if err := r.TOTP.InsertRecoveryCodes(ctx, accountID, hashes); err != nil {
			return err
		}
		return r.Outbox.Insert(ctx, "auth.2fa.recovery_regenerated", map[string]any{
			"account_id": accountID, "at": now,
		})
	})
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.RegenerateRecoveryCodes: %w", err)
	}
	u.enqueueAudit(accountID, "2fa.recovery_regenerated", meta, "")
	return plain, nil
}

// generateRecoveryCodes returns 10 plaintext base32 codes and their argon2id
// hashes (only the hashes are ever persisted).
func generateRecoveryCodes() (plain []string, hashes []string, err error) {
	plain = make([]string, 0, recoveryCodeCount)
	hashes = make([]string, 0, recoveryCodeCount)
	alphabetLen := big.NewInt(int64(len(recoveryAlphabet)))
	for i := 0; i < recoveryCodeCount; i++ {
		var sb strings.Builder
		for j := 0; j < recoveryCodeLen; j++ {
			n, err := rand.Int(rand.Reader, alphabetLen)
			if err != nil {
				return nil, nil, fmt.Errorf("generateRecoveryCodes: %w", err)
			}
			sb.WriteByte(recoveryAlphabet[n.Int64()])
		}
		code := sb.String()
		hash, err := appcrypto.HashPassword(code)
		if err != nil {
			return nil, nil, fmt.Errorf("generateRecoveryCodes: %w", err)
		}
		plain = append(plain, code)
		hashes = append(hashes, hash)
	}
	return plain, hashes, nil
}
