package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"image"
	"image/png"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/imaging"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// ---- fakes ----

type fakeStorage struct {
	objects map[string][]byte
}

func newFakeStorage() *fakeStorage { return &fakeStorage{objects: map[string][]byte{}} }

func (f *fakeStorage) Put(_ context.Context, key, _ string, data []byte) error {
	f.objects[key] = data
	return nil
}

func (f *fakeStorage) PublicURL(key string) string { return "mem://" + key }

type profileFixture struct {
	uc       *ProfileUsecase
	profiles *fakeProfileRepo
	accounts *fakeAccountRepo
	skills   *fakeSkillRepo
	outbox   *fakeOutboxRepo
	store    *fakeStorage
	rbac     *fakeRBACRepo
}

func newProfileFixture(t *testing.T) *profileFixture {
	t.Helper()
	profiles := newFakeProfileRepo()
	accounts := newFakeAccountRepo()
	skills := newFakeSkillRepo()
	outbox := &fakeOutboxRepo{}
	store := newFakeStorage()
	rbac := newFakeRBACRepo()
	uc := NewProfileUsecase(ProfileDeps{
		Profiles: profiles,
		Skills:   skills,
		Store:    store,
		Tx: fakeTx{repos: repository.Repos{
			Profiles: profiles, Accounts: accounts, Outbox: outbox, Skills: skills, RBAC: rbac,
		}},
	})
	return &profileFixture{uc: uc, profiles: profiles, accounts: accounts, skills: skills, outbox: outbox, store: store, rbac: rbac}
}

// seed creates an account + profile pair the way bootstrap does.
func (fx *profileFixture) seed(t *testing.T, username, visibility string) *entity.Profile {
	t.Helper()
	id, _ := uuid.NewV7()
	acct := &entity.Account{ID: id, Username: username, Status: entity.StatusActive}
	if err := fx.accounts.Create(context.Background(), acct); err != nil {
		t.Fatalf("seed account: %v", err)
	}
	p := bootstrapProfile(acct)
	p.Visibility = visibility
	p.RateCurrency = "USD"
	if err := fx.profiles.Create(context.Background(), p); err != nil {
		t.Fatalf("seed profile: %v", err)
	}
	return p
}

func strp(s string) *string { return &s }

// ---- spec test 2: PATCH updates fields and publishes profile.updated ----

func TestUpdateOwn_ChangesFieldsAndPublishesEvent(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "alice", entity.VisibilityPublic)

	out, err := fx.uc.UpdateOwn(context.Background(), p.ID, []string{"CLIENT"}, UpdateProfileInput{
		Bio:      strp("Solidity auditor since 2021"),
		Headline: strp("Smart contract security"),
		Country:  strp("vn"),
	})
	if err != nil {
		t.Fatalf("UpdateOwn: %v", err)
	}
	if out.Bio != "Solidity auditor since 2021" || out.Headline != "Smart contract security" {
		t.Errorf("fields not applied: %+v", out)
	}
	if out.Country != "VN" {
		t.Errorf("country = %q, want normalized VN", out.Country)
	}
	if !fx.outbox.has("profile.updated") {
		t.Error("profile.updated must be published in the same tx (spec test 2)")
	}
	stored, _ := fx.profiles.GetByAccountID(context.Background(), p.ID)
	if stored.Bio != out.Bio {
		t.Error("update not persisted")
	}
}

func TestUpdateOwn_NoChanges_NoEvent(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "bob", entity.VisibilityPublic)

	if _, err := fx.uc.UpdateOwn(context.Background(), p.ID, nil, UpdateProfileInput{}); err != nil {
		t.Fatalf("UpdateOwn: %v", err)
	}
	if fx.outbox.has("profile.updated") {
		t.Error("no-op PATCH must not publish profile.updated")
	}
}

// ---- spec test 6: private profile reads as 404 for others ----

func TestGetPublic_PrivateProfile_OthersGet404_OwnerSees(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "ghost", entity.VisibilityPrivate)
	stranger, _ := uuid.NewV7()

	if _, err := fx.uc.GetPublic(context.Background(), "ghost", stranger); !errors.Is(err, ErrProfileNotFound) {
		t.Fatalf("stranger err = %v, want ErrProfileNotFound (indistinguishable 404)", err)
	}
	if _, err := fx.uc.GetPublic(context.Background(), "ghost", uuid.Nil); !errors.Is(err, ErrProfileNotFound) {
		t.Fatalf("guest err = %v, want ErrProfileNotFound", err)
	}
	if _, err := fx.uc.GetPublic(context.Background(), "ghost", p.ID); err != nil {
		t.Fatalf("owner must still see the private profile, got %v", err)
	}
}

// ---- spec test 7: public view hides private fields ----

func TestGetPublic_HidesRateWhenNotAvailable(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "carol", entity.VisibilityPublic)
	if _, err := fx.uc.UpdateOwn(context.Background(), p.ID, []string{"FREELANCER"}, UpdateProfileInput{
		HourlyRate:   strp("55.50"),
		Availability: strp("not_available"),
	}); err != nil {
		t.Fatalf("seed rate: %v", err)
	}
	stranger, _ := uuid.NewV7()

	pub, err := fx.uc.GetPublic(context.Background(), "carol", stranger)
	if err != nil {
		t.Fatalf("GetPublic: %v", err)
	}
	if pub.HourlyRate != "" {
		t.Errorf("hourly_rate leaked while not_available (D2): %q", pub.HourlyRate)
	}
	own, err := fx.uc.GetPublic(context.Background(), "carol", p.ID)
	if err != nil {
		t.Fatalf("GetPublic owner: %v", err)
	}
	if own.HourlyRate != "55.50" {
		t.Errorf("owner must see own rate, got %q", own.HourlyRate)
	}
	if pub.Username != "carol" {
		t.Errorf("public fields malformed: %+v", pub)
	}
}

func TestGetPublic_UnlistedVisibleByDirectLink(t *testing.T) {
	fx := newProfileFixture(t)
	fx.seed(t, "shadow", entity.VisibilityUnlisted)

	pub, err := fx.uc.GetPublic(context.Background(), "shadow", uuid.Nil)
	if err != nil {
		t.Fatalf("unlisted must resolve via direct link, got %v", err)
	}
	if pub.Visibility != entity.VisibilityUnlisted {
		t.Errorf("visibility = %q, want unlisted (handler sets noindex)", pub.Visibility)
	}
}

// ---- spec test 8: username rules ----

func TestUpdateOwn_UsernameTaken_Conflict(t *testing.T) {
	fx := newProfileFixture(t)
	fx.seed(t, "taken-name", entity.VisibilityPublic)
	p := fx.seed(t, "renamer", entity.VisibilityPublic)

	_, err := fx.uc.UpdateOwn(context.Background(), p.ID, nil, UpdateProfileInput{Username: strp("Taken-Name")})
	if !errors.Is(err, ErrUsernameTaken) {
		t.Fatalf("err = %v, want ErrUsernameTaken (409)", err)
	}
}

func TestUpdateOwn_UsernameBlocklisted_Rejected(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dave", entity.VisibilityPublic)

	_, err := fx.uc.UpdateOwn(context.Background(), p.ID, nil, UpdateProfileInput{Username: strp("admin")})
	if !errors.Is(err, ErrUsernameReserved) {
		t.Fatalf("err = %v, want ErrUsernameReserved (400)", err)
	}
}

func TestUpdateOwn_UsernameBadFormat_Rejected(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "erin", entity.VisibilityPublic)

	for _, bad := range []string{"ab", "-lead", "trail-", "UPPER SPACE", "a", strings.Repeat("x", 31)} {
		if _, err := fx.uc.UpdateOwn(context.Background(), p.ID, nil, UpdateProfileInput{Username: &bad}); !errors.Is(err, ErrUsernameInvalid) {
			t.Errorf("username %q: err = %v, want ErrUsernameInvalid", bad, err)
		}
	}
}

func TestUpdateOwn_SecondRename_Locked_D5(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "flip", entity.VisibilityPublic)

	if _, err := fx.uc.UpdateOwn(context.Background(), p.ID, nil, UpdateProfileInput{Username: strp("flip-once")}); err != nil {
		t.Fatalf("first rename must pass: %v", err)
	}
	_, err := fx.uc.UpdateOwn(context.Background(), p.ID, nil, UpdateProfileInput{Username: strp("flip-twice")})
	if !errors.Is(err, ErrUsernameLocked) {
		t.Fatalf("err = %v, want ErrUsernameLocked (D5 one rename)", err)
	}
}

// ---- hourly_rate must reject non-finite decimals (Postgres numeric accepts 'NaN') ----

func TestUpdateOwn_HourlyRateNonFinite_Rejected(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "freela", entity.VisibilityPublic)

	for _, bad := range []string{"NaN", "nan", "Inf", "-Inf", "Infinity"} {
		if _, err := fx.uc.UpdateOwn(context.Background(), p.ID, []string{"FREELANCER"}, UpdateProfileInput{HourlyRate: &bad}); !errors.Is(err, ErrValidation) {
			t.Errorf("hourly_rate %q: err = %v, want ErrValidation", bad, err)
		}
	}
}

// ---- role gate: hourly_rate is freelancer-only ----

func TestUpdateOwn_ClientSetsHourlyRate_Forbidden(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "buyer", entity.VisibilityPublic)

	_, err := fx.uc.UpdateOwn(context.Background(), p.ID, []string{"CLIENT"}, UpdateProfileInput{HourlyRate: strp("40")})
	if !errors.Is(err, ErrFieldNotAllowed) {
		t.Fatalf("err = %v, want ErrFieldNotAllowed (403)", err)
	}
}

// ---- CheckUsername ----

func TestCheckUsername(t *testing.T) {
	fx := newProfileFixture(t)
	fx.seed(t, "existing", entity.VisibilityPublic)

	if ok, err := fx.uc.CheckUsername(context.Background(), "existing"); err != nil || ok {
		t.Errorf("existing: ok=%v err=%v, want taken", ok, err)
	}
	if ok, err := fx.uc.CheckUsername(context.Background(), "brand-new"); err != nil || !ok {
		t.Errorf("brand-new: ok=%v err=%v, want available", ok, err)
	}
	if ok, err := fx.uc.CheckUsername(context.Background(), "admin"); err != nil || ok {
		t.Errorf("blocklisted: ok=%v err=%v, want unavailable", ok, err)
	}
	if _, err := fx.uc.CheckUsername(context.Background(), "!!bad!!"); !errors.Is(err, ErrUsernameInvalid) {
		t.Errorf("malformed: err = %v, want ErrUsernameInvalid", err)
	}
}

// ---- avatar upload ----

func TestUploadAvatar_StoresVariantsAndKey(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "pic", entity.VisibilityPublic)

	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 300, 200))); err != nil {
		t.Fatalf("encode: %v", err)
	}
	urls, err := fx.uc.UploadAvatar(context.Background(), p.ID, []string{"FREELANCER"}, buf.Bytes())
	if err != nil {
		t.Fatalf("UploadAvatar: %v", err)
	}
	if len(urls) != len(imaging.AvatarSizes) {
		t.Fatalf("urls = %d, want %d variants", len(urls), len(imaging.AvatarSizes))
	}
	if len(fx.store.objects) != len(imaging.AvatarSizes) {
		t.Fatalf("stored objects = %d, want %d", len(fx.store.objects), len(imaging.AvatarSizes))
	}
	stored, _ := fx.profiles.GetByAccountID(context.Background(), p.ID)
	if stored.AvatarURL == "" || !strings.HasPrefix(stored.AvatarURL, "avatars/"+p.ID.String()) {
		t.Errorf("avatar key not recorded: %q", stored.AvatarURL)
	}
	if !fx.outbox.has("profile.updated") {
		t.Error("avatar change must publish profile.updated")
	}
}

// ---- Phase 7: guest public-view cache ----

func TestGetPublic_GuestCacheHitAndInvalidation(t *testing.T) {
	fx := newProfileFixture(t)
	codes := newFakeCodeStore()
	fx.uc.cache = codes
	p := fx.seed(t, "cached-user", entity.VisibilityPublic)

	if _, err := fx.uc.GetPublic(context.Background(), "cached-user", uuid.Nil); err != nil {
		t.Fatalf("fill: %v", err)
	}
	if v, _ := codes.Get(context.Background(), "profile:pub:cached-user"); v == "" {
		t.Fatal("guest view must be cached after first read")
	}
	// serve from cache even if the row changes silently underneath
	p.DisplayName = "changed-behind-cache"
	if err := fx.profiles.Update(context.Background(), p); err != nil {
		t.Fatalf("silent update: %v", err)
	}
	pub, err := fx.uc.GetPublic(context.Background(), "cached-user", uuid.Nil)
	if err != nil {
		t.Fatalf("cached read: %v", err)
	}
	if pub.DisplayName == "changed-behind-cache" {
		t.Fatal("read bypassed the cache")
	}
	// a real PATCH invalidates
	if _, err := fx.uc.UpdateOwn(context.Background(), p.ID, nil, UpdateProfileInput{DisplayName: strp("Fresh Name")}); err != nil {
		t.Fatalf("UpdateOwn: %v", err)
	}
	pub, err = fx.uc.GetPublic(context.Background(), "cached-user", uuid.Nil)
	if err != nil {
		t.Fatalf("post-invalidate read: %v", err)
	}
	if pub.DisplayName != "Fresh Name" {
		t.Errorf("display_name = %q, want Fresh Name after invalidation", pub.DisplayName)
	}
}

func TestGetPublic_PrivateNeverCached(t *testing.T) {
	fx := newProfileFixture(t)
	codes := newFakeCodeStore()
	fx.uc.cache = codes
	p := fx.seed(t, "hidden-cache", entity.VisibilityPrivate)

	// owner read must not leave a guest-readable cache entry behind
	if _, err := fx.uc.GetPublic(context.Background(), "hidden-cache", p.ID); err != nil {
		t.Fatalf("owner read: %v", err)
	}
	if v, _ := codes.Get(context.Background(), "profile:pub:hidden-cache"); v != "" {
		t.Fatal("private profile leaked into the guest cache")
	}
}

func TestUploadAvatar_ExeRenamed_Rejected(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "mal", entity.VisibilityPublic)

	exe := append([]byte("MZ\x90\x00"), bytes.Repeat([]byte{0}, 600)...)
	if _, err := fx.uc.UploadAvatar(context.Background(), p.ID, []string{"FREELANCER"}, exe); !errors.Is(err, imaging.ErrUnsupportedImage) {
		t.Fatalf("err = %v, want imaging.ErrUnsupportedImage (spec test 17)", err)
	}
	if len(fx.store.objects) != 0 {
		t.Error("nothing may reach storage for a rejected upload")
	}
}

// ---- profile.match_card (AI matching index) ----

// lastCard decodes the most recent profile.match_card outbox payload.
func (f *fakeOutboxRepo) lastCard(t *testing.T) map[string]any {
	t.Helper()
	for i := len(f.events) - 1; i >= 0; i-- {
		if f.events[i].RoutingKey == "profile.match_card" {
			var c map[string]any
			if err := json.Unmarshal(f.events[i].Payload, &c); err != nil {
				t.Fatalf("decode card: %v", err)
			}
			return c
		}
	}
	t.Fatal("no profile.match_card in outbox")
	return nil
}

func TestUpdateOwn_Changed_EmitsMatchCard(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "carol", entity.VisibilityPublic)
	sid := fx.skills.addSkill("golang", true)
	fx.skills.links[p.ID] = []entity.ProfileSkill{{ProfileID: p.ID, SkillID: sid}}
	p.AvatarURL = "avatars/abc" // storage key; the card must expose the public URL instead
	if err := fx.profiles.Update(context.Background(), p); err != nil {
		t.Fatalf("seed avatar: %v", err)
	}

	if _, err := fx.uc.UpdateOwn(context.Background(), p.ID, []string{"FREELANCER"}, UpdateProfileInput{Headline: strp("Go dev")}); err != nil {
		t.Fatalf("UpdateOwn: %v", err)
	}
	if !fx.outbox.has("profile.updated") || !fx.outbox.has("profile.match_card") {
		t.Fatalf("want both profile.updated and profile.match_card, got %+v", fx.outbox.events)
	}
	c := fx.outbox.lastCard(t)
	if c["headline"] != "Go dev" || c["active"] != true {
		t.Errorf("card = %v", c)
	}
	if c["avatar_url"] != "mem://avatars/abc/md.jpg" {
		t.Errorf("avatar_url = %v, want public md URL not storage key", c["avatar_url"])
	}
	if sk, _ := c["skills"].([]any); len(sk) != 1 || sk[0] != "golang" {
		t.Errorf("card skills = %v, want [golang]", c["skills"])
	}
}

func TestUpdateOwn_NoChanges_NoMatchCard(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "dave", entity.VisibilityPublic)
	if _, err := fx.uc.UpdateOwn(context.Background(), p.ID, []string{"FREELANCER"}, UpdateProfileInput{}); err != nil {
		t.Fatalf("UpdateOwn: %v", err)
	}
	if fx.outbox.has("profile.match_card") {
		t.Error("no change must not emit a card")
	}
}

func TestUploadAvatar_EmitsMatchCardWithPublicURL(t *testing.T) {
	fx := newProfileFixture(t)
	p := fx.seed(t, "avatar-card", entity.VisibilityPublic)
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 600, 600))); err != nil {
		t.Fatal(err)
	}
	if _, err := fx.uc.UploadAvatar(context.Background(), p.ID, []string{"FREELANCER"}, buf.Bytes()); err != nil {
		t.Fatalf("UploadAvatar: %v", err)
	}
	c := fx.outbox.lastCard(t)
	if u, _ := c["avatar_url"].(string); !strings.HasPrefix(u, "mem://avatars/") || !strings.HasSuffix(u, "/md.jpg") {
		t.Errorf("avatar_url = %v, want public md URL", c["avatar_url"])
	}
}
