package usecase

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
)

func TestMatchCard_PublicFreelancer_Active(t *testing.T) {
	p := &entity.Profile{ID: uuid.New(), Username: "alice", Visibility: entity.VisibilityPublic, RatingAvg: "4.50", RatingCount: 7}
	at := time.Date(2026, 10, 14, 0, 0, 0, 0, time.UTC)
	c := matchCard(p, []string{"Go", "React", "Solidity"}, []string{"FREELANCER"}, at)

	if c["active"] != true {
		t.Errorf("active = %v, want true", c["active"])
	}
	if got := c["skills"].([]string); len(got) != 3 || got[0] != "Go" || got[1] != "React" || got[2] != "Solidity" {
		t.Errorf("skills order not kept: %v", got)
	}
	for _, k := range []string{"account_id", "username", "display_name", "avatar_url", "headline", "bio", "skills", "rating", "rating_count", "active", "at"} {
		if _, ok := c[k]; !ok {
			t.Errorf("card missing key %q", k)
		}
	}
	if len(c) != 11 {
		t.Errorf("card has %d keys, want exactly 11", len(c))
	}
	if c["rating_count"] != 7 || c["account_id"] != p.ID {
		t.Errorf("rating_count/account_id wrong: %v / %v", c["rating_count"], c["account_id"])
	}
}

func TestMatchCard_BothRole_Active_NilSkillsEncodeAsEmptyArray(t *testing.T) {
	p := &entity.Profile{Visibility: entity.VisibilityPublic}
	c := matchCard(p, nil, []string{"BOTH"}, time.Now())
	if c["active"] != true {
		t.Error("BOTH + public must be active")
	}
	b, _ := json.Marshal(c)
	var back struct {
		Skills []string `json:"skills"`
	}
	_ = json.Unmarshal(b, &back)
	if back.Skills == nil {
		t.Errorf("nil skills must encode as [], got %s", b)
	}
}

func TestMatchCard_PrivateOrClient_Inactive(t *testing.T) {
	priv := &entity.Profile{Visibility: entity.VisibilityPrivate}
	if matchCard(priv, nil, []string{"FREELANCER"}, time.Now())["active"] != false {
		t.Error("private profile must be inactive")
	}
	unl := &entity.Profile{Visibility: entity.VisibilityUnlisted}
	if matchCard(unl, nil, []string{"FREELANCER"}, time.Now())["active"] != false {
		t.Error("unlisted profile must be inactive")
	}
	pub := &entity.Profile{Visibility: entity.VisibilityPublic}
	if matchCard(pub, nil, []string{"CLIENT"}, time.Now())["active"] != false {
		t.Error("client-only role must be inactive")
	}
}

func TestMatchCard_Rating_Parsed(t *testing.T) {
	if got := matchCard(&entity.Profile{RatingAvg: "4.50", Visibility: entity.VisibilityPublic}, nil, []string{"FREELANCER"}, time.Now())["rating"]; got != 4.5 {
		t.Errorf("rating = %v, want 4.5", got)
	}
	if got := matchCard(&entity.Profile{RatingAvg: ""}, nil, nil, time.Now())["rating"]; got != 0.0 {
		t.Errorf("empty rating = %v, want 0", got)
	}
	if got := matchCard(&entity.Profile{RatingAvg: "abc"}, nil, nil, time.Now())["rating"]; got != 0.0 {
		t.Errorf("bad rating = %v, want 0", got)
	}
}

func TestMatchCard_Inactive_CarriesNoPersonalContent(t *testing.T) {
	id := uuid.New()
	p := &entity.Profile{
		ID: id, Username: "hidden", DisplayName: "Hidden Person", AvatarURL: "avatars/x",
		Headline: "secret headline", Bio: "secret bio", Visibility: entity.VisibilityPrivate,
		RatingAvg: "4.90", RatingCount: 12,
	}
	c := matchCard(p, []string{"Go"}, []string{"FREELANCER"}, time.Now())
	if c["active"] != false {
		t.Fatal("private profile must be inactive")
	}
	for _, k := range []string{"display_name", "avatar_url", "headline", "bio"} {
		if c[k] != "" {
			t.Errorf("inactive card leaks %s = %v", k, c[k])
		}
	}
	if sk := c["skills"].([]string); sk == nil || len(sk) != 0 {
		t.Errorf("inactive card skills = %v, want empty non-nil", c["skills"])
	}
	if c["rating"] != 0.0 || c["rating_count"] != 0 {
		t.Errorf("inactive card rating = %v/%v, want 0/0", c["rating"], c["rating_count"])
	}
	if c["account_id"] != id || c["username"] != "hidden" || len(c) != 11 {
		t.Errorf("identity keys or key count wrong: %v", c)
	}
}
