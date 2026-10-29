package usecase

// Wallet auth (SIWE) tests — spec §10.2 cases 15–22 at the usecase level.
// Signatures use fixed, publicly-known Hardhat dev keys as the "hardcoded
// vectors" required by §10.1 (never real funds on these!).

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/ethereum/go-ethereum/accounts"
	"github.com/ethereum/go-ethereum/common/hexutil"
	ethcrypto "github.com/ethereum/go-ethereum/crypto"
	"github.com/google/uuid"
	siwe "github.com/spruceid/siwe-go"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// Hardhat's standard dev accounts — fixed test vectors.
const (
	key1  = "ac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
	addr1 = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"
	key2  = "59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
	addr2 = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
	key3  = "5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"
	addr3 = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
)

// signSIWE signs a SIWE message string EIP-191 style, exactly as MetaMask's
// personal_sign does (v byte offset +27).
func signSIWE(t *testing.T, message, privKeyHex string) string {
	t.Helper()
	priv, err := ethcrypto.HexToECDSA(privKeyHex)
	if err != nil {
		t.Fatalf("bad test key: %v", err)
	}
	sig, err := ethcrypto.Sign(accounts.TextHash([]byte(message)), priv)
	if err != nil {
		t.Fatalf("sign: %v", err)
	}
	sig[64] += 27
	return hexutil.Encode(sig)
}

// ---- fake wallet repository ----

type fakeWalletRepo struct {
	order   []uuid.UUID
	wallets map[uuid.UUID]*entity.AccountWallet
}

func newFakeWalletRepo() *fakeWalletRepo {
	return &fakeWalletRepo{wallets: map[uuid.UUID]*entity.AccountWallet{}}
}

func (f *fakeWalletRepo) Create(_ context.Context, w *entity.AccountWallet) error {
	lower := strings.ToLower(w.WalletAddress)
	for _, existing := range f.wallets {
		if existing.WalletAddress == lower {
			return repository.ErrDuplicate
		}
	}
	if w.ID == uuid.Nil {
		w.ID = uuid.New()
	}
	if w.CreatedAt.IsZero() {
		w.CreatedAt = time.Now().UTC()
	}
	w.WalletAddress = lower
	cp := *w
	f.wallets[w.ID] = &cp
	f.order = append(f.order, w.ID)
	return nil
}

func (f *fakeWalletRepo) GetByID(_ context.Context, id uuid.UUID) (*entity.AccountWallet, error) {
	if w, ok := f.wallets[id]; ok {
		return w, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeWalletRepo) GetByAddress(_ context.Context, address string) (*entity.AccountWallet, error) {
	lower := strings.ToLower(address)
	for _, w := range f.wallets {
		if w.WalletAddress == lower {
			return w, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeWalletRepo) ListByAccount(_ context.Context, accountID uuid.UUID) ([]entity.AccountWallet, error) {
	var out []entity.AccountWallet
	for _, id := range f.order {
		if w, ok := f.wallets[id]; ok && w.AccountID == accountID {
			out = append(out, *w)
		}
	}
	return out, nil
}

func (f *fakeWalletRepo) ListAll(_ context.Context, limit, offset int) ([]entity.AccountWallet, error) {
	var out []entity.AccountWallet
	for i, id := range f.order {
		if i < offset || len(out) >= limit {
			continue
		}
		if w, ok := f.wallets[id]; ok {
			out = append(out, *w)
		}
	}
	return out, nil
}

func (f *fakeWalletRepo) CountByAccount(_ context.Context, accountID uuid.UUID) (int, error) {
	n := 0
	for _, w := range f.wallets {
		if w.AccountID == accountID {
			n++
		}
	}
	return n, nil
}

func (f *fakeWalletRepo) Delete(_ context.Context, id uuid.UUID) error {
	delete(f.wallets, id)
	return nil
}

func (f *fakeWalletRepo) SetPrimary(_ context.Context, accountID, walletID uuid.UUID) error {
	for _, w := range f.wallets {
		if w.AccountID == accountID {
			w.IsPrimary = w.ID == walletID
		}
	}
	return nil
}

func (f *fakeWalletRepo) SetType(_ context.Context, accountID, walletID uuid.UUID, walletType string) error {
	w, ok := f.wallets[walletID]
	if !ok || w.AccountID != accountID || w.WalletType == entity.WalletTypeEmbedded {
		return repository.ErrNotFound
	}
	w.WalletType = walletType
	return nil
}

// walletLogin runs the full nonce → sign → verify flow for a key pair.
func (fx *authFixture) walletLogin(t *testing.T, address, privKey string) *AuthOutput {
	t.Helper()
	msg, err := fx.uc.WalletNonce(context.Background(), address, 43113)
	if err != nil {
		t.Fatalf("nonce: %v", err)
	}
	out, err := fx.uc.WalletVerify(context.Background(), msg, signSIWE(t, msg, privKey), "", SessionMeta{IP: "1.2.3.4"})
	if err != nil {
		t.Fatalf("verify: %v", err)
	}
	return out
}

// ---- case 15: nonce → sign → verify → login ----

func TestWalletVerify_NewWallet_AutoRegistersPendingProfile(t *testing.T) {
	fx := newAuthFixture(t)
	out := fx.walletLogin(t, addr1, key1)

	if out.AccessToken == "" || out.RefreshToken == "" {
		t.Fatal("expected token pair")
	}
	acct := out.Account
	if acct.Status != entity.StatusPendingProfile {
		t.Fatalf("D2: want pending_profile; got %s", acct.Status)
	}
	if acct.Email != "" || acct.PasswordHash != "" {
		t.Fatal("wallet-only account must have no email/password")
	}
	if roles := fx.rbac.accountRoles[acct.ID]; len(roles) != 1 || roles[0] != "CLIENT" {
		t.Fatalf("want CLIENT role; got %v", roles)
	}
	w, err := fx.wallets.GetByAddress(context.Background(), addr1)
	if err != nil {
		t.Fatalf("wallet row missing: %v", err)
	}
	if !w.IsPrimary || w.ChainID != 43113 || w.VerifiedAt == nil {
		t.Fatalf("wallet row wrong: %+v", w)
	}
	claims, err := fx.tokens.ParseAccessToken(out.AccessToken)
	if err != nil {
		t.Fatalf("claims: %v", err)
	}
	if len(claims.AMR) != 1 || claims.AMR[0] != "wallet" {
		t.Fatalf("want amr=[wallet]; got %v", claims.AMR)
	}
	if claims.Wallet != strings.ToLower(addr1) {
		t.Fatalf("wallet claim mismatch: %s", claims.Wallet)
	}
	if !fx.outbox.has("auth.account.registered") || !fx.outbox.has("auth.wallet.linked") {
		t.Fatal("missing outbox events")
	}
}

func TestWalletVerify_KnownWallet_LogsIntoSameAccount(t *testing.T) {
	fx := newAuthFixture(t)
	first := fx.walletLogin(t, addr1, key1)
	second := fx.walletLogin(t, addr1, key1)

	if first.Account.ID != second.Account.ID {
		t.Fatal("same wallet must map to same account")
	}
	if len(fx.accounts.accounts) != 1 {
		t.Fatalf("no duplicate account may be created; got %d", len(fx.accounts.accounts))
	}
}

// ---- case 16: nonce single-use ----

func TestWalletVerify_NonceReuse_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	msg, _ := fx.uc.WalletNonce(context.Background(), addr1, 43113)
	sig := signSIWE(t, msg, key1)

	if _, err := fx.uc.WalletVerify(context.Background(), msg, sig, "", SessionMeta{}); err != nil {
		t.Fatalf("first verify: %v", err)
	}
	_, err := fx.uc.WalletVerify(context.Background(), msg, sig, "", SessionMeta{})
	if !errors.Is(err, ErrSIWENonceInvalid) {
		t.Fatalf("replay must fail with ErrSIWENonceInvalid; got %v", err)
	}
}

// ---- case 17: expiration ----

func TestWalletVerify_ExpiredMessage_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	t0 := time.Now().UTC()
	fx.uc.now = func() time.Time { return t0 }

	msg, _ := fx.uc.WalletNonce(context.Background(), addr1, 43113)
	sig := signSIWE(t, msg, key1)

	fx.uc.now = func() time.Time { return t0.Add(6 * time.Minute) } // TTL is 5m
	_, err := fx.uc.WalletVerify(context.Background(), msg, sig, "", SessionMeta{})
	if !errors.Is(err, ErrSIWEExpired) {
		t.Fatalf("want ErrSIWEExpired; got %v", err)
	}
}

// ---- case 18: signature of another key ----

func TestWalletVerify_WrongSigner_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	msg, _ := fx.uc.WalletNonce(context.Background(), addr1, 43113)

	_, err := fx.uc.WalletVerify(context.Background(), msg, signSIWE(t, msg, key2), "", SessionMeta{})
	if !errors.Is(err, ErrSIWEBadSignature) {
		t.Fatalf("want ErrSIWEBadSignature; got %v", err)
	}
}

// ---- case 19: unsupported chain ----

func TestWalletNonce_UnsupportedChain_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	if _, err := fx.uc.WalletNonce(context.Background(), addr1, 1); !errors.Is(err, ErrSIWEChainUnsupported) {
		t.Fatalf("want ErrSIWEChainUnsupported; got %v", err)
	}
}

func TestWalletVerify_UnsupportedChainInMessage_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	// Hand-craft an Ethereum-mainnet message that never went through our nonce endpoint.
	msg, err := siwe.InitMessage("localhost:3000", addr1, "http://localhost:3000", siwe.GenerateNonce(),
		map[string]interface{}{"chainId": 1})
	if err != nil {
		t.Fatalf("init: %v", err)
	}
	raw := msg.String()
	_, err = fx.uc.WalletVerify(context.Background(), raw, signSIWE(t, raw, key1), "", SessionMeta{})
	if !errors.Is(err, ErrSIWEChainUnsupported) {
		t.Fatalf("want ErrSIWEChainUnsupported; got %v", err)
	}
}

func TestWalletVerify_DomainMismatch_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	msg, err := siwe.InitMessage("evil.example.com", addr1, "http://evil.example.com", siwe.GenerateNonce(),
		map[string]interface{}{"chainId": 43113})
	if err != nil {
		t.Fatalf("init: %v", err)
	}
	raw := msg.String()
	_, err = fx.uc.WalletVerify(context.Background(), raw, signSIWE(t, raw, key1), "", SessionMeta{})
	if !errors.Is(err, ErrSIWEDomainMismatch) {
		t.Fatalf("want ErrSIWEDomainMismatch; got %v", err)
	}
}

func TestWalletNonce_MalformedAddress_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	if _, err := fx.uc.WalletNonce(context.Background(), "0xnot-an-address", 43113); !errors.Is(err, ErrSIWEBadMessage) {
		t.Fatalf("want ErrSIWEBadMessage; got %v", err)
	}
}

// ---- wallet login must pass the §6.3 status gate ----

func TestWalletVerify_BannedAccount_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	out := fx.walletLogin(t, addr1, key1)
	fx.accounts.accounts[out.Account.ID].Status = entity.StatusBanned

	msg, _ := fx.uc.WalletNonce(context.Background(), addr1, 43113)
	_, err := fx.uc.WalletVerify(context.Background(), msg, signSIWE(t, msg, key1), "", SessionMeta{})
	if !errors.Is(err, ErrAccountBanned) {
		t.Fatalf("guardAccountLoginable must run on wallet verify; got %v", err)
	}
}

// MFA off: the wallet signature alone signs in, as before.
func TestWalletVerify_TOTPOff_IssuesSession(t *testing.T) {
	fx := newAuthFixture(t)
	first := fx.walletLogin(t, addr1, key1)

	second := fx.walletLogin(t, addr1, key1)
	if second.AccessToken == "" || second.MFARequired || second.Account.ID != first.Account.ID {
		t.Fatalf("wallet login without TOTP must issue a session: %+v", second)
	}
}

// MFA on: the wallet signature is only the first factor. No session until
// /auth/mfa/verify accepts the TOTP code.
func TestWalletVerify_TOTPOn_RequiresTOTPCode(t *testing.T) {
	fx := newAuthFixture(t)
	first := fx.walletLogin(t, addr1, key1)
	id := first.Account.ID
	if _, _, err := fx.uc.TOTPSetup(context.Background(), id); err != nil {
		t.Fatalf("setup: %v", err)
	}
	secret := fx.totpSecretPlain(t, id)
	if _, err := fx.uc.TOTPConfirm(context.Background(), id, fx.totpCode(t, secret, 0)); err != nil {
		t.Fatalf("confirm: %v", err)
	}
	base := time.Now().UTC() // confirm used the current step
	fx.uc.now = func() time.Time { return base.Add(totpPeriod * time.Second) }
	sessions := len(fx.refresh.tokens)

	out := fx.walletLogin(t, addr1, key1)
	if !out.MFARequired || out.MFAToken == "" || out.AccessToken != "" || out.RefreshToken != "" {
		t.Fatalf("want only an mfa token; got %+v", out)
	}
	if len(fx.refresh.tokens) != sessions || fx.countAudit("login.mfa_required") != 1 {
		t.Fatalf("no session before TOTP: refresh=%d audit=%v", len(fx.refresh.tokens), fx.audit.actions)
	}
	if _, err := fx.uc.MFAVerify(context.Background(), out.MFAToken, "000000", SessionMeta{}); !errors.Is(err, ErrMFACodeInvalid) {
		t.Fatalf("wrong code: err = %v", err)
	}
	done, err := fx.uc.MFAVerify(context.Background(), out.MFAToken, fx.totpCode(t, secret, 0), SessionMeta{})
	if err != nil || done.AccessToken == "" || done.Account.ID != id {
		t.Fatalf("TOTP code must finish the wallet login: out=%+v err=%v", done, err)
	}
}

// ---- auth-8: linking ----

// linkWallet runs the authenticated link flow for an account.
func (fx *authFixture) linkWallet(t *testing.T, accountID uuid.UUID, address, privKey string) (*entity.AccountWallet, error) {
	t.Helper()
	msg, err := fx.uc.WalletLinkNonce(context.Background(), accountID, address, 43113)
	if err != nil {
		t.Fatalf("link nonce: %v", err)
	}
	return fx.uc.WalletLink(context.Background(), accountID, msg, signSIWE(t, msg, privKey), "my wallet", "", SessionMeta{})
}

func TestWalletLink_Success_FirstWalletBecomesPrimary(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")

	w, err := fx.linkWallet(t, acct.ID, addr2, key2)
	if err != nil {
		t.Fatalf("link: %v", err)
	}
	if !w.IsPrimary {
		t.Fatal("first wallet must become primary")
	}
	if fx.accounts.accounts[acct.ID].PrimaryWallet != strings.ToLower(addr2) {
		t.Fatal("accounts.primary_wallet must be synced")
	}
	if !fx.outbox.has("auth.wallet.linked") {
		t.Fatal("missing auth.wallet.linked event")
	}
}

// ---- case 20: wallet already linked to another account ----

func TestWalletLink_AlreadyLinkedElsewhere_Conflict(t *testing.T) {
	fx := newAuthFixture(t)
	fx.walletLogin(t, addr1, key1) // account A owns addr1
	acctB := fx.registerAndVerify(t, "bob@example.com")

	_, err := fx.linkWallet(t, acctB.ID, addr1, key1)
	if !errors.Is(err, ErrWalletAlreadyLinked) {
		t.Fatalf("want ErrWalletAlreadyLinked; got %v", err)
	}
}

// ---- case 21: nonce binding ----

func TestWalletLink_LoginNonce_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")

	// A LOGIN message (no Resources binding, login nonce keyspace) must never
	// link a wallet — separate keyspaces make the nonce invalid here.
	msg, _ := fx.uc.WalletNonce(context.Background(), addr2, 43113)
	_, err := fx.uc.WalletLink(context.Background(), acct.ID, msg, signSIWE(t, msg, key2), "", "", SessionMeta{})
	if !errors.Is(err, ErrSIWENonceInvalid) {
		t.Fatalf("login nonce on link endpoint must fail; got %v", err)
	}
}

func TestWalletLink_BindingForOtherAccount_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	acctA := fx.registerAndVerify(t, "alice@example.com")
	acctB := fx.registerAndVerify(t, "bob@example.com")

	// Message bound to A (Resources: fdasmart:link-wallet:A) presented with B's JWT.
	msg, err := fx.uc.WalletLinkNonce(context.Background(), acctA.ID, addr2, 43113)
	if err != nil {
		t.Fatalf("link nonce: %v", err)
	}
	_, err = fx.uc.WalletLink(context.Background(), acctB.ID, msg, signSIWE(t, msg, key2), "", "", SessionMeta{})
	if !errors.Is(err, ErrSIWEBindingMismatch) {
		t.Fatalf("want ErrSIWEBindingMismatch; got %v", err)
	}
}

// ---- case 22: last credential ----

func TestUnlinkWallet_LastCredentialOfPasswordlessAccount_Rejected(t *testing.T) {
	fx := newAuthFixture(t)
	out := fx.walletLogin(t, addr1, key1) // wallet-only account
	w, _ := fx.wallets.GetByAddress(context.Background(), addr1)

	err := fx.uc.UnlinkWallet(context.Background(), out.Account.ID, w.ID, SessionMeta{})
	if !errors.Is(err, ErrWalletLastCredential) {
		t.Fatalf("want ErrWalletLastCredential; got %v", err)
	}
}

func TestUnlinkWallet_AccountWithPassword_OKAndPromotesPrimary(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	w1, err := fx.linkWallet(t, acct.ID, addr2, key2)
	if err != nil {
		t.Fatalf("link w1: %v", err)
	}
	w2, err := fx.linkWallet(t, acct.ID, addr3, key3)
	if err != nil {
		t.Fatalf("link w2: %v", err)
	}
	if w2.IsPrimary {
		t.Fatal("second wallet must not steal primary")
	}

	// Deleting the primary promotes the remaining wallet.
	if err := fx.uc.UnlinkWallet(context.Background(), acct.ID, w1.ID, SessionMeta{}); err != nil {
		t.Fatalf("unlink primary: %v", err)
	}
	promoted, _ := fx.wallets.GetByID(context.Background(), w2.ID)
	if !promoted.IsPrimary {
		t.Fatal("remaining wallet must be promoted to primary")
	}
	if fx.accounts.accounts[acct.ID].PrimaryWallet != promoted.WalletAddress {
		t.Fatal("accounts.primary_wallet must follow the promotion")
	}
}

func TestUnlinkWallet_OtherAccountsWallet_NotFound(t *testing.T) {
	fx := newAuthFixture(t)
	outA := fx.walletLogin(t, addr1, key1)
	acctB := fx.registerAndVerify(t, "bob@example.com")
	w, _ := fx.wallets.GetByAddress(context.Background(), addr1)

	if err := fx.uc.UnlinkWallet(context.Background(), acctB.ID, w.ID, SessionMeta{}); !errors.Is(err, ErrWalletNotFound) {
		t.Fatalf("must not reveal other accounts' wallets; got %v", err)
	}
	_ = outA
}

func TestListWallets_ReturnsAccountWallets(t *testing.T) {
	fx := newAuthFixture(t)
	acct := fx.registerAndVerify(t, "alice@example.com")
	if _, err := fx.linkWallet(t, acct.ID, addr2, key2); err != nil {
		t.Fatalf("link: %v", err)
	}
	list, err := fx.uc.ListWallets(context.Background(), acct.ID)
	if err != nil || len(list) != 1 || list[0].WalletAddress != strings.ToLower(addr2) {
		t.Fatalf("unexpected list: %v err=%v", list, err)
	}
}
