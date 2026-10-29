package usecase

// Wallet auth (01_AUTH_WALLET.md §5): SIWE (EIP-4361) login (auth-3) and
// multi-wallet linking (auth-8). Messages are parsed and signatures verified
// by spruceid/siwe-go (hard constraint §5.4 — no hand-rolled parsing or
// ecrecover). Nonces are single-use via the code store's atomic GetDel.

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/url"
	"strings"
	"time"

	"github.com/ethereum/go-ethereum/common"
	"github.com/ethereum/go-ethereum/common/hexutil"
	"github.com/google/uuid"
	siwe "github.com/spruceid/siwe-go"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// SIWE errors — handlers map them to the §8 codes.
var (
	ErrSIWEBadMessage       = errors.New("siwe message invalid")
	ErrSIWEDomainMismatch   = errors.New("siwe domain mismatch")
	ErrSIWEChainUnsupported = errors.New("siwe chain unsupported")
	ErrSIWEExpired          = errors.New("siwe message expired")
	ErrSIWENonceInvalid     = errors.New("siwe nonce invalid or already used")
	ErrSIWEBadSignature     = errors.New("siwe signature invalid")
	ErrSIWEBindingMismatch  = errors.New("siwe link binding missing or mismatched")
	ErrWalletAlreadyLinked  = errors.New("wallet already linked to an account")
	ErrWalletLastCredential = errors.New("cannot remove the last credential of a passwordless account")
	ErrWalletNotFound       = errors.New("wallet not found")
	// ErrEmbeddedWalletUsePrivy: a Privy embedded wallet never signs in by SIWE;
	// only /auth/privy/exchange, which has the TOTP gate, logs it in (R23).
	ErrEmbeddedWalletUsePrivy = errors.New("embedded wallet signs in through Privy only")
	ErrWalletTypeInvalid      = errors.New("wallet type must be metamask, okx or core")
	ErrEmbeddedWalletUnlink   = errors.New("embedded wallet cannot be unlinked")
)

const (
	nonceTTL      = 5 * time.Minute // spec §2.7: auth:nonce TTL 300s
	siweStatement = "Sign in to Prova. This request will not trigger a blockchain transaction or cost any gas."
	// linkResourcePrefix binds a link-message to one account (spec §5.3) so a
	// login nonce can never be replayed to link a wallet elsewhere.
	linkResourcePrefix = "fdasmart:link-wallet:"
)

func loginNonceKey(addr, nonce string) string { return "auth:nonce:" + addr + ":" + nonce }
func linkNonceKey(addr, nonce string) string  { return "auth:noncelink:" + addr + ":" + nonce }

// checkWalletType accepts the wallet software a client reports for an external
// wallet: empty (unknown) or a supported brand. Embedded is Privy's alone.
func checkWalletType(walletType string) error {
	switch walletType {
	case "", entity.WalletTypeMetaMask, entity.WalletTypeOKX, entity.WalletTypeCore:
		return nil
	}
	return ErrWalletTypeInvalid
}

func (u *AuthUsecase) chainAllowed(chainID int64) bool {
	for _, id := range u.siweChainIDs {
		if id == chainID {
			return true
		}
	}
	return false
}

// buildSIWEMessage creates the full EIP-4361 message string and stores its
// nonce under keyFn for later single-use consumption.
func (u *AuthUsecase) buildSIWEMessage(ctx context.Context, address string, chainID int64,
	keyFn func(addr, nonce string) string, resources []url.URL) (string, error) {

	if !common.IsHexAddress(address) {
		return "", fmt.Errorf("%w: malformed address", ErrSIWEBadMessage)
	}
	if !u.chainAllowed(chainID) {
		return "", ErrSIWEChainUnsupported
	}
	checksummed := common.HexToAddress(address).Hex() // EIP-55 form for the message
	nonce := siwe.GenerateNonce()

	opts := map[string]interface{}{
		"statement":      siweStatement,
		"chainId":        int(chainID),
		"issuedAt":       u.now(),
		"expirationTime": u.now().Add(nonceTTL),
	}
	if len(resources) > 0 {
		opts["resources"] = resources
	}
	msg, err := siwe.InitMessage(u.siweDomain, checksummed, u.siweURI, nonce, opts)
	if err != nil {
		return "", fmt.Errorf("buildSIWEMessage: %w", err)
	}
	if err := u.codes.Set(ctx, keyFn(strings.ToLower(checksummed), nonce), "1", nonceTTL); err != nil {
		return "", fmt.Errorf("buildSIWEMessage: store nonce: %w", err)
	}
	return msg.String(), nil
}

// verifySIWE runs the §5.2 pipeline: parse → domain → chain → expiry →
// GETDEL nonce (atomic, anti-replay) → ecrecover + address match.
// Returns the parsed message and the lowercase signer address.
func (u *AuthUsecase) verifySIWE(ctx context.Context, message, signature string,
	keyFn func(addr, nonce string) string) (*siwe.Message, string, error) {

	msg, err := siwe.ParseMessage(message)
	if err != nil {
		return nil, "", fmt.Errorf("%w: %v", ErrSIWEBadMessage, err)
	}
	if msg.GetDomain() != u.siweDomain {
		return nil, "", ErrSIWEDomainMismatch
	}
	if !u.chainAllowed(int64(msg.GetChainID())) {
		return nil, "", ErrSIWEChainUnsupported
	}
	if ok, err := msg.ValidAt(u.now()); !ok {
		var expired *siwe.ExpiredMessage
		if errors.As(err, &expired) {
			return nil, "", ErrSIWEExpired
		}
		return nil, "", fmt.Errorf("%w: %v", ErrSIWEBadMessage, err)
	}

	lowerAddr := strings.ToLower(msg.GetAddress().Hex())
	// Atomic single-use consumption — a GET+DEL pair would allow replay.
	val, err := u.codes.GetDel(ctx, keyFn(lowerAddr, msg.GetNonce()))
	if err != nil {
		return nil, "", fmt.Errorf("verifySIWE: nonce lookup: %w", err)
	}
	if val == "" {
		return nil, "", ErrSIWENonceInvalid
	}

	// siwe-go v0.2.1 indexes sigBytes[64] without a length check and panics on
	// short input — validate the 65-byte r||s||v shape ourselves first.
	sigBytes, err := hexutil.Decode(signature)
	if err != nil || len(sigBytes) != 65 {
		return nil, "", fmt.Errorf("%w: malformed signature", ErrSIWEBadSignature)
	}
	// VerifyEIP191 = ecrecover(EIP-191 hash) + recovered == message.address.
	if _, err := msg.VerifyEIP191(signature); err != nil {
		return nil, "", fmt.Errorf("%w: %v", ErrSIWEBadSignature, err)
	}
	return msg, lowerAddr, nil
}

// linkResources extracts fdasmart:link-wallet:* resources from a message.
func linkResources(msg *siwe.Message) []string {
	var out []string
	for _, r := range msg.GetResources() {
		if s := r.String(); strings.HasPrefix(s, linkResourcePrefix) {
			out = append(out, s)
		}
	}
	return out
}

// ---- auth-3: wallet login ----

// WalletNonce issues a SIWE login message for the address (spec §4
// POST /auth/wallet/nonce).
func (u *AuthUsecase) WalletNonce(ctx context.Context, address string, chainID int64) (string, error) {
	return u.buildSIWEMessage(ctx, address, chainID, loginNonceKey, nil)
}

// WalletVerify validates a signed SIWE login message and returns a token
// pair. Unknown wallets are auto-registered as pending_profile accounts with
// the default role (decision D2). guardAccountLoginable gates existing
// accounts (§6.3), and a TOTP-enabled account gets the MFA step like every
// other login method: the wallet signature is the first factor only.
// walletType is the reported wallet software (display only), "" when unknown.
func (u *AuthUsecase) WalletVerify(ctx context.Context, message, signature, walletType string, meta SessionMeta) (*AuthOutput, error) {
	if err := checkWalletType(walletType); err != nil {
		return nil, fmt.Errorf("AuthUsecase.WalletVerify: %w", err)
	}
	msg, lowerAddr, err := u.verifySIWE(ctx, message, signature, loginNonceKey)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.WalletVerify: %w", err)
	}
	// A message carrying a link binding must never mint a login session.
	if len(linkResources(msg)) > 0 {
		return nil, fmt.Errorf("AuthUsecase.WalletVerify: %w: link message on login endpoint", ErrSIWEBindingMismatch)
	}

	wallet, err := u.wallets.GetByAddress(ctx, lowerAddr)
	switch {
	case err == nil:
		if wallet.WalletType == walletTypeEmbedded {
			return nil, fmt.Errorf("AuthUsecase.WalletVerify: %w", ErrEmbeddedWalletUsePrivy)
		}
		acct, err := u.accounts.GetByID(ctx, wallet.AccountID)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.WalletVerify: %w", err)
		}
		if err := u.guardAccountLoginable(acct); err != nil {
			return nil, err
		}
		if walletType != "" && walletType != wallet.WalletType {
			// Display metadata: a failed write must never block the login.
			if err := u.wallets.SetType(ctx, acct.ID, wallet.ID, walletType); err != nil {
				log.Printf("AuthUsecase.WalletVerify: set wallet type: %v", err)
			}
		}
		if acct.TOTPEnabled {
			mfaToken, err := u.issueMFAToken(ctx, acct.ID)
			if err != nil {
				return nil, fmt.Errorf("AuthUsecase.WalletVerify: %w", err)
			}
			u.enqueueAudit(acct.ID, "login.mfa_required", meta, "wallet "+lowerAddr)
			return &AuthOutput{MFARequired: true, MFAToken: mfaToken}, nil
		}
		u.emitEvent(ctx, "auth.login.succeeded", map[string]any{
			"account_id": acct.ID, "method": "wallet", "ip": meta.IP, "at": u.now(),
		})
		u.enqueueAudit(acct.ID, "login.success", meta, "wallet "+lowerAddr)
		return u.issueSession(ctx, acct, []string{"wallet"}, meta)

	case errors.Is(err, repository.ErrNotFound):
		acct, err := u.autoRegisterWalletAccount(ctx, lowerAddr, int64(msg.GetChainID()), walletType, meta)
		if err != nil {
			return nil, fmt.Errorf("AuthUsecase.WalletVerify: %w", err)
		}
		return u.issueSession(ctx, acct, []string{"wallet"}, meta)

	default:
		return nil, fmt.Errorf("AuthUsecase.WalletVerify: %w", err)
	}
}

// autoRegisterWalletAccount implements D2: connect-wallet-is-enough UX, but
// the account starts as pending_profile until an email is added (Module 02).
func (u *AuthUsecase) autoRegisterWalletAccount(ctx context.Context, lowerAddr string, chainID int64, walletType string, meta SessionMeta) (*entity.Account, error) {
	id, err := uuid.NewV7()
	if err != nil {
		return nil, fmt.Errorf("autoRegisterWalletAccount: id: %w", err)
	}
	acct := &entity.Account{
		ID:            id,
		PrimaryWallet: lowerAddr,
		Status:        entity.StatusPendingProfile,
		TokenVersion:  1,
	}
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Accounts.Create(ctx, acct); err != nil {
			return fmt.Errorf("create account: %w", err)
		}
		if err := r.Profiles.Create(ctx, bootstrapProfile(acct)); err != nil {
			return fmt.Errorf("create profile: %w", err)
		}
		if u.defaultRole != "" {
			role, err := r.RBAC.GetRoleByCode(ctx, u.defaultRole)
			if err == nil && role != nil {
				if err := r.RBAC.AssignRole(ctx, acct.ID, role.ID, nil); err != nil {
					return fmt.Errorf("assign default role: %w", err)
				}
			}
		}
		now := u.now()
		if err := r.Wallets.Create(ctx, &entity.AccountWallet{
			AccountID:     acct.ID,
			WalletAddress: lowerAddr,
			WalletType:    walletType,
			ChainID:       chainID,
			IsPrimary:     true,
			VerifiedAt:    &now,
		}); err != nil {
			return fmt.Errorf("create wallet: %w", err)
		}
		if err := r.Outbox.Insert(ctx, "auth.account.registered", map[string]any{
			"account_id": acct.ID, "email": nil, "role": u.defaultRole, "at": now,
		}); err != nil {
			return err
		}
		return r.Outbox.Insert(ctx, "auth.wallet.linked", map[string]any{
			"account_id": acct.ID, "address": lowerAddr, "chain_id": chainID, "is_primary": true, "at": now,
		})
	})
	if err != nil {
		return nil, err
	}
	u.enqueueAudit(acct.ID, "wallet.registered", meta, "wallet "+lowerAddr)
	return acct, nil
}

// ---- auth-8: multi-wallet ----

// WalletLinkNonce issues a SIWE message bound to the calling account via a
// Resources entry (spec §5.3) — never reuse the login nonce endpoint here.
func (u *AuthUsecase) WalletLinkNonce(ctx context.Context, accountID uuid.UUID, address string, chainID int64) (string, error) {
	resource, err := url.Parse(linkResourcePrefix + accountID.String())
	if err != nil {
		return "", fmt.Errorf("AuthUsecase.WalletLinkNonce: %w", err)
	}
	return u.buildSIWEMessage(ctx, address, chainID, linkNonceKey, []url.URL{*resource})
}

// WalletLink verifies the signed link message and attaches the wallet to the
// calling account. The message's Resources binding must name that account.
func (u *AuthUsecase) WalletLink(ctx context.Context, accountID uuid.UUID, message, signature, label, walletType string, meta SessionMeta) (*entity.AccountWallet, error) {
	if err := checkWalletType(walletType); err != nil {
		return nil, fmt.Errorf("AuthUsecase.WalletLink: %w", err)
	}
	msg, lowerAddr, err := u.verifySIWE(ctx, message, signature, linkNonceKey)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.WalletLink: %w", err)
	}
	bindings := linkResources(msg)
	if len(bindings) != 1 || bindings[0] != linkResourcePrefix+accountID.String() {
		return nil, fmt.Errorf("AuthUsecase.WalletLink: %w", ErrSIWEBindingMismatch)
	}

	if _, err := u.wallets.GetByAddress(ctx, lowerAddr); err == nil {
		return nil, ErrWalletAlreadyLinked
	} else if !errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("AuthUsecase.WalletLink: %w", err)
	}

	existing, err := u.wallets.CountByAccount(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.WalletLink: %w", err)
	}
	now := u.now()
	wallet := &entity.AccountWallet{
		AccountID:     accountID,
		WalletAddress: lowerAddr,
		WalletType:    walletType,
		ChainID:       int64(msg.GetChainID()),
		Label:         label,
		IsPrimary:     existing == 0,
		VerifiedAt:    &now,
	}
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Wallets.Create(ctx, wallet); err != nil {
			if errors.Is(err, repository.ErrDuplicate) {
				return ErrWalletAlreadyLinked // race with a concurrent link
			}
			return err
		}
		if wallet.IsPrimary {
			if err := r.Accounts.SetPrimaryWallet(ctx, accountID, lowerAddr); err != nil {
				return err
			}
		}
		return r.Outbox.Insert(ctx, "auth.wallet.linked", map[string]any{
			"account_id": accountID, "address": lowerAddr, "chain_id": wallet.ChainID,
			"is_primary": wallet.IsPrimary, "at": now,
		})
	})
	if err != nil {
		if errors.Is(err, ErrWalletAlreadyLinked) {
			return nil, err
		}
		return nil, fmt.Errorf("AuthUsecase.WalletLink: %w", err)
	}
	u.enqueueAudit(accountID, "wallet.linked", meta, "wallet "+lowerAddr)
	return wallet, nil
}

// ListWallets returns the account's linked wallets.
func (u *AuthUsecase) ListWallets(ctx context.Context, accountID uuid.UUID) ([]entity.AccountWallet, error) {
	out, err := u.wallets.ListByAccount(ctx, accountID)
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.ListWallets: %w", err)
	}
	return out, nil
}

// UnlinkWallet removes a wallet. A wallet-only account (no password) may
// never drop its last wallet — that would strand it with zero credentials.
// A Privy embedded wallet stays: the next Privy login would re-attach it.
func (u *AuthUsecase) UnlinkWallet(ctx context.Context, accountID, walletID uuid.UUID, meta SessionMeta) error {
	wallet, err := u.wallets.GetByID(ctx, walletID)
	if errors.Is(err, repository.ErrNotFound) {
		return ErrWalletNotFound
	}
	if err != nil {
		return fmt.Errorf("AuthUsecase.UnlinkWallet: %w", err)
	}
	if wallet.AccountID != accountID {
		return ErrWalletNotFound // never reveal other accounts' wallet ids
	}
	if wallet.WalletType == entity.WalletTypeEmbedded {
		return ErrEmbeddedWalletUnlink
	}

	acct, err := u.accounts.GetByID(ctx, accountID)
	if err != nil {
		return fmt.Errorf("AuthUsecase.UnlinkWallet: %w", err)
	}
	count, err := u.wallets.CountByAccount(ctx, accountID)
	if err != nil {
		return fmt.Errorf("AuthUsecase.UnlinkWallet: %w", err)
	}
	if acct.PasswordHash == "" && count <= 1 {
		return ErrWalletLastCredential
	}

	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		if err := r.Wallets.Delete(ctx, wallet.ID); err != nil {
			return err
		}
		newPrimary := ""
		if wallet.IsPrimary {
			// Promote the oldest remaining wallet, or clear the cached column.
			remaining, err := r.Wallets.ListByAccount(ctx, accountID)
			if err != nil {
				return err
			}
			if len(remaining) > 0 {
				if err := r.Wallets.SetPrimary(ctx, accountID, remaining[0].ID); err != nil {
					return err
				}
				newPrimary = remaining[0].WalletAddress
			}
			if err := r.Accounts.SetPrimaryWallet(ctx, accountID, newPrimary); err != nil {
				return err
			}
		}
		// Mirrors auth.wallet.linked so consumers drop the address in the same commit.
		return r.Outbox.Insert(ctx, "auth.wallet.unlinked", map[string]any{
			"account_id": accountID, "address": wallet.WalletAddress, "was_primary": wallet.IsPrimary,
			"new_primary": newPrimary, "at": u.now(),
		})
	})
	if err != nil {
		return fmt.Errorf("AuthUsecase.UnlinkWallet: %w", err)
	}
	u.enqueueAudit(accountID, "wallet.unlinked", meta, "wallet "+wallet.WalletAddress)
	return nil
}

// logSIWEConfig is called at construction to surface misconfiguration early.
func (u *AuthUsecase) logSIWEConfig() {
	if u.siweDomain == "" || u.siweURI == "" || len(u.siweChainIDs) == 0 {
		log.Printf("WARNING: SIWE config incomplete (domain=%q uri=%q chains=%v) — wallet auth will reject requests",
			u.siweDomain, u.siweURI, u.siweChainIDs)
	}
}

// SetWalletType records the wallet software of one of the caller's external
// wallets: wallets linked before it was captured, or later opened in another
// wallet app. Display metadata only, so no signature; embedded never changes.
func (u *AuthUsecase) SetWalletType(ctx context.Context, accountID, walletID uuid.UUID, walletType string) (*entity.AccountWallet, error) {
	if walletType == "" {
		return nil, fmt.Errorf("AuthUsecase.SetWalletType: %w", ErrWalletTypeInvalid)
	}
	if err := checkWalletType(walletType); err != nil {
		return nil, fmt.Errorf("AuthUsecase.SetWalletType: %w", err)
	}
	wallet, err := u.wallets.GetByID(ctx, walletID)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && wallet.AccountID != accountID) {
		return nil, ErrWalletNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("AuthUsecase.SetWalletType: %w", err)
	}
	if wallet.WalletType == entity.WalletTypeEmbedded {
		return nil, fmt.Errorf("AuthUsecase.SetWalletType: %w", ErrWalletTypeInvalid)
	}
	if wallet.WalletType == walletType {
		return wallet, nil
	}
	if err := u.wallets.SetType(ctx, accountID, walletID, walletType); err != nil {
		if errors.Is(err, repository.ErrNotFound) {
			return nil, ErrWalletNotFound
		}
		return nil, fmt.Errorf("AuthUsecase.SetWalletType: %w", err)
	}
	updated := *wallet
	updated.WalletType = walletType
	return &updated, nil
}
