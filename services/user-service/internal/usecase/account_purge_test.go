package usecase

import (
	"context"
	"errors"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/privy"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

type fakePrivyAdmin struct {
	err     error
	deleted []string
}

func (f *fakePrivyAdmin) DeleteUser(_ context.Context, did string) error {
	if f.err != nil {
		return f.err
	}
	f.deleted = append(f.deleted, did)
	return nil
}

type fakeObjectStore struct {
	err     error
	deleted []string
}

func (f *fakeObjectStore) Delete(_ context.Context, key string) error {
	if f.err != nil {
		return f.err
	}
	f.deleted = append(f.deleted, key)
	return nil
}

type purgeFixture struct {
	pool  *pgxpool.Pool
	uc    *AccountDeletionUsecase
	privy *fakePrivyAdmin
	store *fakeObjectStore
	id    uuid.UUID
	email string
	did   string
}

func purgePool(t *testing.T) *pgxpool.Pool {
	t.Helper()
	raw := os.Getenv("TEST_DATABASE_URL")
	if raw == "" {
		t.Skip("TEST_DATABASE_URL not set: disposable migrated DB required")
	}
	pool, err := pgxpool.New(context.Background(), raw)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(pool.Close)
	return pool
}

func (f *purgeFixture) exec(t *testing.T, sql string, args ...any) {
	t.Helper()
	if _, err := f.pool.Exec(context.Background(), sql, args...); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
}

func (f *purgeFixture) count(t *testing.T, sql string, args ...any) int {
	t.Helper()
	var n int
	if err := f.pool.QueryRow(context.Background(), sql, args...).Scan(&n); err != nil {
		t.Fatalf("%s: %v", sql, err)
	}
	return n
}

// newPurgeFixture seeds an account with data in every table the purge clears.
func newPurgeFixture(t *testing.T, purgeAt time.Time) *purgeFixture {
	t.Helper()
	pool := purgePool(t)
	id := uuid.New()
	short := strings.ReplaceAll(id.String(), "-", "")[:12]
	f := &purgeFixture{pool: pool, privy: &fakePrivyAdmin{}, store: &fakeObjectStore{}, id: id,
		email: short + "@example.test", did: "did:privy:" + short}
	accounts := repository.NewAccountRepository(pool)
	f.uc = NewAccountDeletionUsecase(repository.NewTx(pool), accounts, repository.NewRBACRepository(pool), nil, time.Now).
		WithPurge(AccountPurgeDeps{
			Purge: repository.NewAccountPurgeRepository(pool), Privy: repository.NewPrivyRepository(pool),
			Client: f.privy, Store: f.store,
		})
	f.exec(t, `INSERT INTO accounts(id,username,email,display_name,bio,primary_wallet,password_hash,status,deletion_requested_at,deletion_purge_at)
	 VALUES($1,$2,$3,'Tên thật','Giới thiệu','0xabc','hash','active',now(),$4)`, id, "u"+short, f.email, purgeAt)
	f.exec(t, `INSERT INTO profiles(id,username,display_name,bio,headline,location,contact_email,github)
	 VALUES($1,$2,'Tên thật','Giới thiệu','Tiêu đề','Hà Nội',$3,'tengithub')`, id, "u"+short, f.email)
	f.exec(t, `INSERT INTO account_wallets(account_id,wallet_address) VALUES($1,$2)`, id, "0x"+short)
	f.exec(t, `INSERT INTO oauth_identities(id,account_id,provider,provider_uid,email) VALUES($1,$2,'google',$3,$4)`, uuid.New(), id, short, f.email)
	f.exec(t, `INSERT INTO privy_identities(account_id,privy_did,contact_email) VALUES($1,$2,$3)`, id, f.did, f.email)
	f.exec(t, `INSERT INTO totp_secrets(account_id,secret_encrypted,nonce) VALUES($1,'\x01','\x02')`, id)
	f.exec(t, `INSERT INTO recovery_codes(id,account_id,code_hash) VALUES($1,$2,'h')`, uuid.New(), id)
	f.exec(t, `INSERT INTO portfolio_items(id,profile_id,kind,title) VALUES($1,$2,'asset_sold','Mẫu')`, uuid.New(), id)
	f.exec(t, `INSERT INTO kyc_submissions(id,profile_id,doc_type,front_key,back_key,selfie_key,verified_name)
	 VALUES($1,$2,'cccd',$3,$4,$5,'Tên thật')`, uuid.New(), id, "front-"+short, "back-"+short, "selfie-"+short)
	f.exec(t, `INSERT INTO kyc_doc_numbers(doc_number_hmac,profile_id) VALUES($1,$2)`, "hmac-"+short, id)
	var skill uuid.UUID
	if err := pool.QueryRow(context.Background(),
		`INSERT INTO skills(id,name,slug,category) VALUES(gen_random_uuid(),$1,$1,'dev') RETURNING id`, "s"+short).Scan(&skill); err != nil {
		t.Fatal(err)
	}
	f.exec(t, `INSERT INTO profile_skills(profile_id,skill_id) VALUES($1,$2)`, id, skill)
	return f
}

func past() time.Time { return time.Now().Add(-time.Hour) }

// mine counts this fixture's entries: the shared test database also holds other tests' accounts.
func (f *purgeFixture) mine(items []string) int {
	short := strings.TrimPrefix(f.did, "did:privy:")
	n := 0
	for _, item := range items {
		if strings.HasSuffix(item, short) {
			n++
		}
	}
	return n
}

func (f *purgeFixture) purged(t *testing.T) bool {
	t.Helper()
	return f.count(t, `SELECT count(*) FROM accounts WHERE id=$1 AND deleted_at IS NOT NULL`, f.id) == 1
}

func (f *purgeFixture) run(t *testing.T) {
	t.Helper()
	if err := f.uc.PurgeDue(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestPurge_Due_AnonymizesAccountAndProfile(t *testing.T) {
	f := newPurgeFixture(t, past())
	f.run(t)
	var email, username, status string
	var name, bio, wallet *string
	if err := f.pool.QueryRow(context.Background(),
		`SELECT email,username,status,display_name,bio,primary_wallet FROM accounts WHERE id=$1`, f.id).
		Scan(&email, &username, &status, &name, &bio, &wallet); err != nil {
		t.Fatal(err)
	}
	if email != "deleted+"+f.id.String()+"@deleted.invalid" || status != entity.StatusDeleted ||
		name != nil || bio != nil || wallet != nil || username == "u"+f.email[:12] {
		t.Fatalf("account email=%s username=%s status=%s", email, username, status)
	}
	if n := f.count(t, `SELECT count(*) FROM profiles WHERE id=$1 AND display_name IS NULL AND bio IS NULL
	 AND headline IS NULL AND location='' AND contact_email='' AND github='' AND visibility='private'`, f.id); n != 1 {
		t.Fatal("profile still holds personal data")
	}
	if n := f.count(t, `SELECT count(*) FROM auth_outbox WHERE routing_key='auth.account.deleted' AND payload->>'account_id'=$1`, f.id.String()); n != 1 {
		t.Fatalf("events=%d", n)
	}
}

func TestPurge_NotDue_NoChange(t *testing.T) {
	f := newPurgeFixture(t, time.Now().Add(time.Hour))
	f.run(t)
	if f.purged(t) || f.mine(f.privy.deleted) != 0 || f.mine(f.store.deleted) != 0 {
		t.Fatal("purged before its date")
	}
}

func TestPurge_RemovesWalletsOAuthPrivyTotpSkillsPortfolio(t *testing.T) {
	f := newPurgeFixture(t, past())
	f.run(t)
	for _, table := range []string{"account_wallets", "oauth_identities", "privy_identities", "totp_secrets", "recovery_codes"} {
		if n := f.count(t, `SELECT count(*) FROM `+table+` WHERE account_id=$1`, f.id); n != 0 {
			t.Errorf("%s: %d rows", table, n)
		}
	}
	for _, table := range []string{"profile_skills", "portfolio_items", "kyc_submissions"} {
		if n := f.count(t, `SELECT count(*) FROM `+table+` WHERE profile_id=$1`, f.id); n != 0 {
			t.Errorf("%s: %d rows", table, n)
		}
	}
	if !slices.Contains(f.privy.deleted, f.did) {
		t.Fatalf("privy %v", f.privy.deleted)
	}
}

func TestPurge_DeletesKYCImages(t *testing.T) {
	f := newPurgeFixture(t, past())
	f.run(t)
	if f.mine(f.store.deleted) != 3 {
		t.Fatalf("deleted %v", f.store.deleted)
	}
	if n := f.count(t, `SELECT count(*) FROM kyc_doc_numbers WHERE profile_id=$1`, f.id); n != 1 {
		t.Fatal("the hashed document number is kept for fraud checks")
	}
}

func TestPurge_ImageDeleteFails_RetriesNextSweep(t *testing.T) {
	f := newPurgeFixture(t, past())
	f.store.err = errors.New("storage down")
	if err := f.uc.PurgeDue(context.Background()); err == nil {
		t.Fatal("want an error")
	}
	if f.purged(t) {
		t.Fatal("purged with images left")
	}
	f.store.err = nil
	f.run(t)
	if !f.purged(t) {
		t.Fatal("not purged on retry")
	}
}

func TestPurge_KeepsAccountIDForOrdersAndCases(t *testing.T) {
	f := newPurgeFixture(t, past())
	other := newPurgeFixture(t, time.Now().Add(time.Hour))
	review := uuid.New()
	f.exec(t, `INSERT INTO reviews(id,escrow_id,reviewer_id,reviewee_id,role_of_reviewer,rating)
	 VALUES($1,$2,$3,$4,'buyer',5)`, review, uuid.New(), f.id, other.id)
	f.run(t)
	if n := f.count(t, `SELECT count(*) FROM reviews WHERE id=$1 AND reviewer_id=$2`, review, f.id); n != 1 {
		t.Fatal("review lost its account id")
	}
	if n := f.count(t, `SELECT count(*) FROM accounts WHERE id=$1`, f.id); n != 1 {
		t.Fatal("account row removed")
	}
}

func TestPurge_PrivyFails_RetriesNextSweep(t *testing.T) {
	f := newPurgeFixture(t, past())
	f.privy.err = errors.New("privy down")
	if err := f.uc.PurgeDue(context.Background()); err == nil {
		t.Fatal("want an error")
	}
	if f.purged(t) || f.mine(f.store.deleted) != 0 {
		t.Fatal("half purged")
	}
	f.privy.err = nil
	f.run(t)
	if !f.purged(t) {
		t.Fatal("not purged on retry")
	}
}

func TestPurge_PrivyNotFound_Continues(t *testing.T) {
	f := newPurgeFixture(t, past())
	f.privy.err = privy.ErrUserNotFound
	f.run(t)
	if !f.purged(t) {
		t.Fatal("not purged")
	}
}

func TestPurge_NoPrivySecret_StaysPending(t *testing.T) {
	f := newPurgeFixture(t, past())
	f.uc.purge.Client = nil
	f.run(t)
	if f.purged(t) || f.mine(f.store.deleted) != 0 {
		t.Fatal("half purged without a Privy secret")
	}
}

func TestPurge_Twice_Idempotent(t *testing.T) {
	f := newPurgeFixture(t, past())
	f.run(t)
	f.run(t)
	if f.mine(f.store.deleted) != 3 || f.mine(f.privy.deleted) != 1 {
		t.Fatalf("store=%v privy=%v", f.store.deleted, f.privy.deleted)
	}
	if n := f.count(t, `SELECT count(*) FROM auth_outbox WHERE routing_key='auth.account.deleted' AND payload->>'account_id'=$1`, f.id.String()); n != 1 {
		t.Fatalf("events=%d", n)
	}
}

func TestPurge_EmailCanRegisterAgain(t *testing.T) {
	f := newPurgeFixture(t, past())
	f.run(t)
	again := &entity.Account{ID: uuid.New(), Username: "n" + f.id.String()[:12], Email: f.email, Status: entity.StatusActive}
	if err := repository.NewAccountRepository(f.pool).Create(context.Background(), again); err != nil {
		t.Fatal(err)
	}
}
