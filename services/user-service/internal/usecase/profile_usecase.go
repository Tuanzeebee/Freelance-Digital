package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	profanity "github.com/Tuanzeebee/Freelance-Digital/packages/go-profanity"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/imaging"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/storage"
)

// Module 02 profile errors (mapped to HTTP in the handler).
var (
	ErrProfileNotFound  = errors.New("profile not found")
	ErrUsernameInvalid  = errors.New("username format invalid")
	ErrUsernameReserved = errors.New("username reserved")
	ErrUsernameLocked   = errors.New("username already changed once") // D5
	ErrFieldNotAllowed  = errors.New("field not allowed for this role")
	ErrValidation       = errors.New("invalid profile field")

	// profile-5 (§4.5)
	ErrFreelancerOnly = errors.New("freelancer role required")
	ErrSkillUnknown   = errors.New("unknown or inactive skill id")
	ErrTooManySkills  = errors.New("too many skills")
)

// maxSkillsPerProfile is spec §4.5.
const maxSkillsPerProfile = 20

// usernameRe is spec 02 §4.1: 3–30 chars, lowercase alnum + inner hyphens.
var usernameRe = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9-]{1,28}[a-z0-9])$`)

// usernameBlocklist keeps route/brand names out of /profile/:username
// (spec §4.1). Checked after lowercasing.
var usernameBlocklist = map[string]struct{}{
	"admin": {}, "administrator": {}, "api": {}, "me": {}, "settings": {},
	"support": {}, "help": {}, "root": {}, "system": {}, "moderator": {},
	"auth": {}, "login": {}, "register": {}, "logout": {}, "profile": {},
	"profiles": {}, "skills": {}, "reviews": {}, "kyc": {}, "wallet": {},
	"assets": {}, "escrow": {}, "dispute": {}, "about": {}, "terms": {},
	"privacy": {}, "fdasmart": {}, "official": {}, "www": {}, "mail": {},
}

const (
	maxDisplayName = 100
	maxBio         = 1000
	maxHeadline    = 160
	maxLanguages   = 10
	maxLanguageLen = 35
)

// ProfileDeps wires ProfileUsecase.
type ProfileDeps struct {
	Profiles repository.ProfileRepository
	Skills   repository.SkillRepository
	Tx       repository.Tx
	Store    storage.Storage
	// Cache (optional) memoizes public profile views for CacheTTL — spec §1
	// diagram: "Redis (cache profile public)". Nil disables caching (tests).
	Cache    CodeStore
	CacheTTL time.Duration
}

// ProfileUsecase implements profile-1/2/4/5 (02 spec §3, §4.1–4.2, §4.5).
type ProfileUsecase struct {
	profiles repository.ProfileRepository
	skills   repository.SkillRepository
	tx       repository.Tx
	store    storage.Storage
	cache    CodeStore
	cacheTTL time.Duration
	now      func() time.Time
}

// NewProfileUsecase builds a ProfileUsecase.
func NewProfileUsecase(d ProfileDeps) *ProfileUsecase {
	if d.CacheTTL <= 0 {
		d.CacheTTL = time.Minute
	}
	return &ProfileUsecase{
		profiles: d.Profiles, skills: d.Skills, tx: d.Tx, store: d.Store,
		cache: d.Cache, cacheTTL: d.CacheTTL,
		now: func() time.Time { return time.Now().UTC() },
	}
}

func pubCacheKey(username string) string { return "profile:pub:" + strings.ToLower(username) }

// invalidatePublic drops the cached public view (called on every write that
// changes it). Best effort — a stale entry dies by TTL anyway.
func (u *ProfileUsecase) invalidatePublic(ctx context.Context, usernames ...string) {
	if u.cache == nil {
		return
	}
	for _, name := range usernames {
		if name == "" {
			continue
		}
		if err := u.cache.Del(ctx, pubCacheKey(name)); err != nil {
			log.Printf("profile cache: invalidate %s: %v", name, err)
		}
	}
}

// GetOwn returns the caller's full profile, private fields included (profile-1).
func (u *ProfileUsecase) GetOwn(ctx context.Context, accountID uuid.UUID) (*entity.Profile, error) {
	p, err := u.profiles.GetByAccountID(ctx, accountID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrProfileNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("ProfileUsecase.GetOwn: %w", err)
	}
	if p.Skills, err = u.skillsOf(ctx, p.ID); err != nil {
		return nil, fmt.Errorf("ProfileUsecase.GetOwn: %w", err)
	}
	return p, nil
}

// skillsOf loads the denormalized skill list of one profile (never nil).
func (u *ProfileUsecase) skillsOf(ctx context.Context, id uuid.UUID) ([]entity.ProfileSkill, error) {
	byID, err := u.skills.ListByProfileIDs(ctx, []uuid.UUID{id})
	if err != nil {
		return nil, err
	}
	if s := byID[id]; s != nil {
		return s, nil
	}
	return []entity.ProfileSkill{}, nil
}

// UpdateProfileInput is a PATCH body: nil pointer = leave unchanged; empty
// value = clear (where the column is nullable).
type UpdateProfileInput struct {
	Location     *string
	Timezone     *string
	ContactEmail *string
	Github       *string
	Twitter      *string
	Telegram     *string
	PortfolioURL *string
	Username     *string
	DisplayName  *string
	Bio          *string
	Headline     *string
	Country      *string
	Languages    *[]string
	HourlyRate   *string // decimal string, USD (D2); freelancer only
	Availability *string
	Visibility   *string
}

// UpdateOwn applies a partial update (profile-2) with role-based validation
// (§1 rule 4), the D5 one-rename username rule, the §4.1 blocklist, and
// publishes profile.updated via the outbox in the same transaction.
func (u *ProfileUsecase) UpdateOwn(ctx context.Context, accountID uuid.UUID, roles []string, in UpdateProfileInput) (*entity.Profile, error) {
	if err := validateProfileInput(&in, roles); err != nil {
		return nil, err
	}

	var updated *entity.Profile
	var oldUsername string
	err := u.tx.WithinTx(ctx, func(r repository.Repos) error {
		p, err := r.Profiles.GetForUpdate(ctx, accountID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrProfileNotFound
		}
		if err != nil {
			return fmt.Errorf("load profile: %w", err)
		}
		oldUsername = p.Username
		skills, err := skillCount(ctx, r, p.ID)
		if err != nil {
			return err
		}
		wasComplete := ProfileComplete(p.Bio, p.Headline, skills)

		var changed []string
		if in.Username != nil && *in.Username != strings.ToLower(p.Username) {
			if p.UsernameChanged {
				return ErrUsernameLocked
			}
			if other, err := r.Profiles.GetByUsername(ctx, *in.Username); err == nil && other != nil && other.ID != p.ID {
				return ErrUsernameTaken
			} else if err != nil && !errors.Is(err, repository.ErrNotFound) {
				return fmt.Errorf("check username: %w", err)
			}
			p.Username = *in.Username
			p.UsernameChanged = true
			changed = append(changed, "username")
		}
		applyString(&p.Location, in.Location, "location", &changed)
		applyString(&p.Timezone, in.Timezone, "timezone", &changed)
		applyString(&p.ContactEmail, in.ContactEmail, "contact_email", &changed)
		applyString(&p.Github, in.Github, "github", &changed)
		applyString(&p.Twitter, in.Twitter, "twitter", &changed)
		applyString(&p.Telegram, in.Telegram, "telegram", &changed)
		applyString(&p.PortfolioURL, in.PortfolioURL, "portfolio_url", &changed)
		applyString(&p.DisplayName, in.DisplayName, "display_name", &changed)
		applyString(&p.Bio, in.Bio, "bio", &changed)
		applyString(&p.Headline, in.Headline, "headline", &changed)
		applyString(&p.Country, in.Country, "country", &changed)
		applyString(&p.HourlyRate, in.HourlyRate, "hourly_rate", &changed)
		applyString(&p.Availability, in.Availability, "availability", &changed)
		if in.Visibility != nil && *in.Visibility != p.Visibility {
			p.Visibility = *in.Visibility
			changed = append(changed, "visibility")
		}
		if in.Languages != nil {
			p.Languages = *in.Languages
			changed = append(changed, "languages")
		}

		if len(changed) == 0 {
			updated = p
			return nil
		}
		if err := r.Profiles.Update(ctx, p); err != nil {
			if errors.Is(err, repository.ErrDuplicate) {
				return ErrUsernameTaken // race backstop on the unique index
			}
			return fmt.Errorf("update profile: %w", err)
		}
		// Keep the legacy accounts columns in step (pre-M02 readers: /auth/me).
		if err := r.Accounts.SyncProfileMirror(ctx, p.ID, p.Username, p.DisplayName, p.Bio, u.avatarMirrorURL(p)); err != nil {
			return fmt.Errorf("mirror accounts: %w", err)
		}
		if err := r.Outbox.Insert(ctx, "profile.updated", map[string]any{
			"account_id": p.ID, "changed_fields": changed, "at": u.now(),
		}); err != nil {
			return err
		}
		if err := u.emitMatchCard(ctx, r, p, roles); err != nil {
			return err
		}
		if err := u.emitCompleteness(ctx, r, p.ID, wasComplete, ProfileComplete(p.Bio, p.Headline, skills)); err != nil {
			return err
		}
		updated = p
		return nil
	})
	if err != nil {
		return nil, err
	}
	u.invalidatePublic(ctx, oldUsername, updated.Username)
	return updated, nil
}

func applyString(dst *string, src *string, name string, changed *[]string) {
	if src == nil || *src == *dst {
		return
	}
	*dst = *src
	*changed = append(*changed, name)
}

// validateProfileInput normalizes and validates a PATCH body up front, before
// any row is locked.
func validateProfileInput(in *UpdateProfileInput, roles []string) error {
	if err := validateProfileContacts(in); err != nil {
		return err
	}
	if in.Username != nil {
		uname := strings.ToLower(strings.TrimSpace(*in.Username))
		if !usernameRe.MatchString(uname) {
			return ErrUsernameInvalid
		}
		if _, hit := usernameBlocklist[uname]; hit {
			return ErrUsernameReserved
		}
		*in.Username = uname
	}
	if in.DisplayName != nil && len(*in.DisplayName) > maxDisplayName {
		return fmt.Errorf("%w: display_name over %d chars", ErrValidation, maxDisplayName)
	}
	if in.Bio != nil && len([]rune(*in.Bio)) > maxBio {
		return fmt.Errorf("%w: bio over %d chars", ErrValidation, maxBio)
	}
	if in.Headline != nil && len([]rune(*in.Headline)) > maxHeadline {
		return fmt.Errorf("%w: headline over %d chars", ErrValidation, maxHeadline)
	}
	// Shown text is stored with offensive words masked (ADR-067).
	for _, s := range []*string{in.DisplayName, in.Bio, in.Headline} {
		if s != nil {
			*s = profanity.Mask(*s)
		}
	}
	if in.Country != nil && *in.Country != "" {
		cc := strings.ToUpper(strings.TrimSpace(*in.Country))
		if len(cc) != 2 || cc[0] < 'A' || cc[0] > 'Z' || cc[1] < 'A' || cc[1] > 'Z' {
			return ErrInvalidCountry // ISO 3166-1 alpha-2
		}
		*in.Country = cc
	}
	if in.Languages != nil {
		if len(*in.Languages) > maxLanguages {
			return fmt.Errorf("%w: over %d languages", ErrValidation, maxLanguages)
		}
		for _, l := range *in.Languages {
			if l == "" || len(l) > maxLanguageLen {
				return fmt.Errorf("%w: bad language entry", ErrValidation)
			}
		}
	}
	if in.HourlyRate != nil && *in.HourlyRate != "" {
		if !isFreelancer(roles) {
			return ErrFieldNotAllowed // §4: hourly_rate is freelancer-only
		}
		rate, err := strconv.ParseFloat(*in.HourlyRate, 64)
		// ParseFloat also accepts "NaN"/"Inf"/"Infinity"; NaN comparisons are
		// always false so the bounds check below can't catch it on its own —
		// Postgres numeric happily stores 'NaN', corrupting the column.
		if err != nil || math.IsNaN(rate) || math.IsInf(rate, 0) || rate < 0 || rate >= 1e10 {
			return fmt.Errorf("%w: hourly_rate must be a non-negative decimal", ErrValidation)
		}
	}
	if in.Availability != nil && *in.Availability != "" {
		switch *in.Availability {
		case "available", "busy", "not_available":
		default:
			return fmt.Errorf("%w: availability", ErrValidation)
		}
	}
	if in.Visibility != nil {
		switch *in.Visibility {
		case entity.VisibilityPublic, entity.VisibilityUnlisted, entity.VisibilityPrivate:
		default:
			return fmt.Errorf("%w: visibility", ErrValidation)
		}
	}
	return nil
}

// isFreelancer: RBAC codes from Module 01 — FREELANCER or BOTH.
func isFreelancer(roles []string) bool {
	for _, r := range roles {
		switch strings.ToUpper(r) {
		case "FREELANCER", "BOTH":
			return true
		}
	}
	return false
}

// PublicProfile is the §4.2 public view of a profile.
type PublicProfile struct {
	Location      string            `json:"location,omitempty"`
	Timezone      string            `json:"timezone,omitempty"`
	ContactEmail  string            `json:"contact_email,omitempty"`
	Github        string            `json:"github,omitempty"`
	Twitter       string            `json:"twitter,omitempty"`
	Telegram      string            `json:"telegram,omitempty"`
	PortfolioURL  string            `json:"portfolio_url,omitempty"`
	Username      string            `json:"username"`
	DisplayName   string            `json:"display_name,omitempty"`
	Headline      string            `json:"headline,omitempty"`
	Bio           string            `json:"bio,omitempty"`
	Country       string            `json:"country,omitempty"`
	Languages     []string          `json:"languages"`
	AvatarURLs    map[string]string `json:"avatar_urls,omitempty"`
	HourlyRate    string            `json:"hourly_rate,omitempty"` // hidden when not_available (D2)
	RateCurrency  string            `json:"rate_currency,omitempty"`
	Availability  string            `json:"availability,omitempty"`
	RatingAvg     string            `json:"rating_avg"`
	RatingCount   int               `json:"rating_count"`
	EmailVerified bool              `json:"email_verified"`
	KYCVerified   bool              `json:"kyc_verified"`
	Visibility    string            `json:"-"` // handler: X-Robots-Tag for unlisted
	MemberSince   time.Time         `json:"member_since"`

	Skills []entity.ProfileSkill `json:"skills"`
}

// GetPublic resolves /profiles/:username under the §4.2 visibility matrix.
// viewerID is uuid.Nil for guests. private → ErrProfileNotFound (a 404
// indistinguishable from a missing user) unless the viewer owns it.
// Guest views are served from the Redis cache (TTL-bounded staleness; direct
// profile edits invalidate eagerly, rating rollups ride the TTL).
func (u *ProfileUsecase) GetPublic(ctx context.Context, username string, viewerID uuid.UUID) (*PublicProfile, error) {
	uname := strings.ToLower(strings.TrimSpace(username))
	if viewerID == uuid.Nil && u.cache != nil {
		if raw, err := u.cache.Get(ctx, pubCacheKey(uname)); err == nil && raw != "" {
			var cached PublicProfile
			if json.Unmarshal([]byte(raw), &cached) == nil {
				return &cached, nil
			}
		}
	}

	p, err := u.profiles.GetByUsername(ctx, uname)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrProfileNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("ProfileUsecase.GetPublic: %w", err)
	}
	owner := viewerID != uuid.Nil && viewerID == p.ID
	if p.Visibility == entity.VisibilityPrivate && !owner {
		return nil, ErrProfileNotFound
	}

	out := &PublicProfile{
		Username:      p.Username,
		Location:      p.Location,
		Timezone:      p.Timezone,
		ContactEmail:  p.ContactEmail,
		Github:        p.Github,
		Twitter:       p.Twitter,
		Telegram:      p.Telegram,
		PortfolioURL:  p.PortfolioURL,
		DisplayName:   p.DisplayName,
		Headline:      p.Headline,
		Bio:           p.Bio,
		Country:       p.Country,
		Languages:     p.Languages,
		AvatarURLs:    u.avatarURLs(p),
		Availability:  p.Availability,
		RatingAvg:     p.RatingAvg,
		RatingCount:   p.RatingCount,
		EmailVerified: p.EmailVerified,
		KYCVerified:   p.KYCStatus == entity.KYCApproved,
		Visibility:    p.Visibility,
		MemberSince:   p.CreatedAt,
	}
	// D2 option taken at CP0: hide the rate from others while not_available.
	if p.HourlyRate != "" && (owner || p.Availability != "not_available") {
		out.HourlyRate = p.HourlyRate
		out.RateCurrency = p.RateCurrency
	}
	if out.Skills, err = u.skillsOf(ctx, p.ID); err != nil {
		return nil, fmt.Errorf("ProfileUsecase.GetPublic: %w", err)
	}
	if !owner {
		out.Skills = approvedOnly(out.Skills) // a proposal shows to its owner only (ADR-049)
	}
	// fill the guest cache only for guest-visible states (never private)
	if viewerID == uuid.Nil && u.cache != nil && p.Visibility != entity.VisibilityPrivate {
		if b, err := json.Marshal(out); err == nil {
			if err := u.cache.Set(ctx, pubCacheKey(uname), string(b), u.cacheTTL); err != nil {
				log.Printf("profile cache: fill %s: %v", uname, err)
			}
		}
	}
	return out, nil
}

// ---- profile-5: skills (§4.5) ----

// ListCatalog returns the active skill catalog (GET /skills; cached 1h at
// the HTTP layer).
func (u *ProfileUsecase) ListCatalog(ctx context.Context) ([]entity.Skill, error) {
	skills, err := u.skills.ListActive(ctx)
	if err != nil {
		return nil, fmt.Errorf("ProfileUsecase.ListCatalog: %w", err)
	}
	if skills == nil {
		skills = []entity.Skill{}
	}
	return skills, nil
}

// SkillInput is one entry of a PUT /profiles/me/skills body.
type SkillInput struct {
	SkillID uuid.UUID
	Level   string
	Years   int16
}

// SetSkills REPLACES the caller's whole skill set (PUT semantics, §4.5):
// freelancer role only, max 20, every id must exist in the active catalog
// (free text impossible by construction), duplicates rejected. Publishes
// profile.skills_updated in the same transaction (ai-service rebuilds its
// matching index from it).
func (u *ProfileUsecase) SetSkills(ctx context.Context, accountID uuid.UUID, roles []string, in []SkillInput) ([]entity.ProfileSkill, error) {
	if !isFreelancer(roles) {
		return nil, ErrFreelancerOnly
	}
	if len(in) > maxSkillsPerProfile {
		return nil, fmt.Errorf("%w: max %d", ErrTooManySkills, maxSkillsPerProfile)
	}
	ids := make([]uuid.UUID, 0, len(in))
	seen := make(map[uuid.UUID]struct{}, len(in))
	for _, it := range in {
		if it.SkillID == uuid.Nil {
			return nil, ErrSkillUnknown
		}
		if _, dup := seen[it.SkillID]; dup {
			return nil, fmt.Errorf("%w: duplicate skill_id %s", ErrValidation, it.SkillID)
		}
		seen[it.SkillID] = struct{}{}
		ids = append(ids, it.SkillID)
		switch it.Level {
		case "", entity.SkillBeginner, entity.SkillIntermediate, entity.SkillExpert:
		default:
			return nil, fmt.Errorf("%w: level", ErrValidation)
		}
		if it.Years < 0 || it.Years > 50 {
			return nil, fmt.Errorf("%w: years 0-50", ErrValidation)
		}
	}

	// §4.5: every id must be an existing, active catalog entry.
	known, err := u.skills.GetUsableByIDs(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("ProfileUsecase.SetSkills: %w", err)
	}
	if len(known) != len(ids) {
		return nil, ErrSkillUnknown
	}

	items := make([]entity.ProfileSkill, len(in))
	for i, it := range in {
		items[i] = entity.ProfileSkill{ProfileID: accountID, SkillID: it.SkillID, Level: it.Level, Years: it.Years}
	}

	var uname string
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		p, err := r.Profiles.GetForUpdate(ctx, accountID)
		if err != nil {
			if errors.Is(err, repository.ErrNotFound) {
				return ErrProfileNotFound
			}
			return fmt.Errorf("load profile: %w", err)
		}
		uname = p.Username
		before, err := skillCount(ctx, r, accountID)
		if err != nil {
			return err
		}
		if err := r.Skills.ReplaceProfileSkills(ctx, accountID, items); err != nil {
			return err
		}
		if err := u.emitCompleteness(ctx, r, accountID, ProfileComplete(p.Bio, p.Headline, before),
			ProfileComplete(p.Bio, p.Headline, len(items))); err != nil {
			return err
		}
		if err := r.Outbox.Insert(ctx, "profile.skills_updated", map[string]any{
			"account_id": accountID, "skill_ids": approvedIDs(known), "at": u.now(),
		}); err != nil {
			return err
		}
		return u.emitMatchCard(ctx, r, p, roles)
	})
	if err != nil {
		return nil, err
	}
	u.invalidatePublic(ctx, uname) // skills are a §4.2 public field
	return u.skillsOf(ctx, accountID)
}

// PublicProfileRef is the minimal cross-service render card (spec §3 gRPC
// profile.GetPublicProfile — callers: notification, dispute).
type PublicProfileRef struct {
	AccountID   uuid.UUID         `json:"account_id"`
	Username    string            `json:"username"`
	DisplayName string            `json:"display_name,omitempty"`
	AvatarURLs  map[string]string `json:"avatar_urls,omitempty"`
	KYCVerified bool              `json:"kyc_verified"`
}

// GetPublicProfiles batch-resolves display identities for other services.
// Unknown ids are skipped; visibility is NOT applied — internal callers
// render notifications for private profiles too.
func (u *ProfileUsecase) GetPublicProfiles(ctx context.Context, ids []uuid.UUID) ([]PublicProfileRef, error) {
	byID, err := u.profiles.ListByAccountIDs(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("ProfileUsecase.GetPublicProfiles: %w", err)
	}
	out := make([]PublicProfileRef, 0, len(ids))
	for _, id := range ids {
		p, ok := byID[id]
		if !ok {
			continue
		}
		out = append(out, PublicProfileRef{
			AccountID: p.ID, Username: p.Username, DisplayName: p.DisplayName,
			AvatarURLs: u.avatarURLs(p), KYCVerified: p.KYCStatus == entity.KYCApproved,
		})
	}
	return out, nil
}

// ProfileCard is the short public card of a profile, shown next to a proposal, an invitation or an
// access-log entry (spec 2026-10-20-dot1 D5). Skills are names only.
type ProfileCard struct {
	AccountID   uuid.UUID         `json:"account_id"`
	Username    string            `json:"username"`
	DisplayName string            `json:"display_name,omitempty"`
	Headline    string            `json:"headline,omitempty"`
	AvatarURLs  map[string]string `json:"avatar_urls,omitempty"`
	RatingAvg   string            `json:"rating_avg"`
	RatingCount int               `json:"rating_count"`
	KYCVerified bool              `json:"kyc_verified"`
	Skills      []string          `json:"skills"`
}

// MaxProfileCards caps one GetCards call.
const MaxProfileCards = 50

// GetCards returns the cards of the given accounts in request order, under the visibility rule of
// GetPublic: public and unlisted profiles are shown, a private one only to its owner (viewerID).
// Unknown and repeated ids are dropped.
// Profiles and skills are each one query (ADR-057: no query per card).
func (u *ProfileUsecase) GetCards(ctx context.Context, ids []uuid.UUID, viewerID uuid.UUID) ([]ProfileCard, error) {
	byID, err := u.profiles.ListByAccountIDs(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("ProfileUsecase.GetCards: %w", err)
	}
	seen := make(map[uuid.UUID]bool, len(ids))
	var shown []*entity.Profile
	for _, id := range ids {
		if seen[id] {
			continue
		}
		seen[id] = true
		p, ok := byID[id]
		if !ok {
			continue
		}
		if p.Visibility == entity.VisibilityPrivate && p.ID != viewerID {
			continue
		}
		shown = append(shown, p)
	}
	out := make([]ProfileCard, 0, len(shown))
	if len(shown) == 0 {
		return out, nil
	}
	profileIDs := make([]uuid.UUID, len(shown))
	for i, p := range shown {
		profileIDs[i] = p.ID
	}
	skills, err := u.skills.ListByProfileIDs(ctx, profileIDs)
	if err != nil {
		return nil, fmt.Errorf("ProfileUsecase.GetCards: %w", err)
	}
	for _, p := range shown {
		names := make([]string, 0, len(skills[p.ID]))
		for _, s := range approvedOnly(skills[p.ID]) {
			names = append(names, s.Name)
		}
		out = append(out, ProfileCard{AccountID: p.ID, Username: p.Username, DisplayName: p.DisplayName, Headline: p.Headline,
			AvatarURLs: u.avatarURLs(p), RatingAvg: p.RatingAvg, RatingCount: p.RatingCount,
			KYCVerified: p.KYCStatus == entity.KYCApproved, Skills: names})
	}
	return out, nil
}

// ListSkillsByProfiles is the internal read path for ai-service matching
// (spec §3 gRPC profile.ListSkills — served as an internal HTTP endpoint
// until the platform grows a gRPC stack).
func (u *ProfileUsecase) ListSkillsByProfiles(ctx context.Context, profileIDs []uuid.UUID) (map[uuid.UUID][]entity.ProfileSkill, error) {
	out, err := u.skills.ListByProfileIDs(ctx, profileIDs)
	if err != nil {
		return nil, fmt.Errorf("ProfileUsecase.ListSkillsByProfiles: %w", err)
	}
	for id, skills := range out { // matching reads approved skills only (ADR-049)
		out[id] = approvedOnly(skills)
	}
	return out, nil
}

// CheckUsername answers /username-available. Reserved names read as taken;
// a malformed name is an error (400).
func (u *ProfileUsecase) CheckUsername(ctx context.Context, username string) (bool, error) {
	uname := strings.ToLower(strings.TrimSpace(username))
	if !usernameRe.MatchString(uname) {
		return false, ErrUsernameInvalid
	}
	if _, hit := usernameBlocklist[uname]; hit {
		return false, nil
	}
	_, err := u.profiles.GetByUsername(ctx, uname)
	if errors.Is(err, repository.ErrNotFound) {
		return true, nil
	}
	if err != nil {
		return false, fmt.Errorf("ProfileUsecase.CheckUsername: %w", err)
	}
	return false, nil
}

// UploadAvatar validates (magic bytes), normalizes (resize + EXIF strip via
// re-encode) and stores the avatar variants, then records the storage key and
// publishes profile.updated — key writes in one transaction (profile-2, §6.3).
// The key is versioned by timestamp so stale CDN/browser caches never pin an
// old image.
func (u *ProfileUsecase) UploadAvatar(ctx context.Context, accountID uuid.UUID, roles []string, data []byte) (map[string]string, error) {
	variants, err := imaging.ProcessAvatar(data)
	if err != nil {
		return nil, err
	}

	baseKey := fmt.Sprintf("avatars/%s/%d", accountID, u.now().Unix())
	urls := make(map[string]string, len(variants))
	for name, blob := range variants {
		key := baseKey + "/" + name + ".jpg"
		if err := u.store.Put(ctx, key, "image/jpeg", blob); err != nil {
			return nil, fmt.Errorf("ProfileUsecase.UploadAvatar: store %s: %w", name, err)
		}
		urls[name] = u.store.PublicURL(key)
	}

	var uname string
	err = u.tx.WithinTx(ctx, func(r repository.Repos) error {
		p, err := r.Profiles.GetForUpdate(ctx, accountID)
		if errors.Is(err, repository.ErrNotFound) {
			return ErrProfileNotFound
		}
		if err != nil {
			return fmt.Errorf("load profile: %w", err)
		}
		uname = p.Username
		if err := r.Profiles.SetAvatarKey(ctx, accountID, baseKey); err != nil {
			return err
		}
		p.AvatarURL = baseKey
		if err := r.Accounts.SyncProfileMirror(ctx, p.ID, p.Username, p.DisplayName, p.Bio, u.avatarMirrorURL(p)); err != nil {
			return fmt.Errorf("mirror accounts: %w", err)
		}
		if err := r.Outbox.Insert(ctx, "profile.updated", map[string]any{
			"account_id": accountID, "changed_fields": []string{"avatar_url"}, "at": u.now(),
		}); err != nil {
			return err
		}
		return u.emitMatchCard(ctx, r, p, roles)
	})
	if err != nil {
		return nil, err
	}
	u.invalidatePublic(ctx, uname)
	return urls, nil
}

// avatarURLs expands the stored base key into per-size public URLs.
func (u *ProfileUsecase) avatarURLs(p *entity.Profile) map[string]string {
	if p.AvatarURL == "" {
		return nil
	}
	out := make(map[string]string, len(imaging.AvatarSizes))
	for name := range imaging.AvatarSizes {
		out[name] = u.store.PublicURL(p.AvatarURL + "/" + name + ".jpg")
	}
	return out
}

// avatarMirrorURL picks the md variant URL for the legacy accounts.avatar_url.
func (u *ProfileUsecase) avatarMirrorURL(p *entity.Profile) string {
	if p.AvatarURL == "" {
		return ""
	}
	return u.store.PublicURL(p.AvatarURL + "/md.jpg")
}
