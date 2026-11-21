package usecase

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

type genEnv struct {
	*env
	priv ed25519.PrivateKey
	kid  string
	now  time.Time
}

func newGenEnv(t *testing.T) *genEnv {
	t.Helper()
	e := newEnv(t)
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	kid := goauth.ReceiptKeyID(pub)
	now := time.Now().UTC()
	e.jobs.Receipts = &goauth.ReceiptVerifier{Keys: map[string]ed25519.PublicKey{kid: pub}, Audience: "job-service",
		Now: func() time.Time { return now }}
	e.jobs.WebBaseURL = "https://provaspace.app"
	return &genEnv{env: e, priv: priv, kid: kid, now: now}
}

// receipt signs output for account like billing does, finished at finished.
func (g *genEnv) receipt(t *testing.T, acct uuid.UUID, gen uuid.UUID, output string, finished time.Time) string {
	t.Helper()
	s, err := goauth.SignReceipt(g.priv, g.kid, goauth.ReceiptClaims{SV: 1, Act: "job_import", St: "succeeded", OH: goauth.OutputHash(output),
		RegisteredClaims: jwt.RegisteredClaims{Issuer: goauth.ReceiptIssuer, Audience: jwt.ClaimStrings{"job-service"},
			Subject: acct.String(), ID: gen.String(), IssuedAt: jwt.NewNumericDate(finished),
			ExpiresAt: jwt.NewNumericDate(finished.Add(24 * time.Hour))}})
	if err != nil {
		t.Fatal(err)
	}
	return s
}

const importJSON = `{
 "title":{"value":"Thiết kế logo cho quán cà phê","status":"found","reason":""},
 "category":{"value":"design","status":"found","reason":""},
 "project_type":{"value":"one_time","status":"inferred","reason":"guess"},
 "level":{"value":null,"status":"unclear","reason":""},
 "skills":{"value":["Illustrator","Branding"],"status":"inferred","reason":""},
 "description":{"value":"Quán cà phê nhỏ ở Đà Lạt cần logo mới, phong cách mộc, dùng cho biển hiệu và ly giấy.","status":"found","reason":""},
 "deliverables":[{"name":"Logo file AI","explanation":"","expected_result":"","status":"found"},{"name":"Bảng màu","explanation":"","expected_result":"","status":"unclear"}],
 "target_audience":{"value":"Khách trẻ","status":"inferred","reason":""},
 "budget_min_vnd":{"value":3000000,"status":"unclear","reason":""},
 "budget_max_vnd":{"value":null,"status":"unclear","reason":""},
 "effort_days":{"value":5,"status":"inferred","reason":""},
 "duration_days":{"value":14,"status":"found","reason":""},
 "nda_required":{"value":false,"status":"found","reason":""},
 "missing":["budget"],
 "extra_field":{"value":"ignored"}
}`

func TestDraftFromGeneration_Valid_DraftWithSourceGeneration(t *testing.T) {
	g := newGenEnv(t)
	ctx, c, gen := context.Background(), clientViewer(), uuid.New()
	r, err := g.jobs.CreateDraftFromGeneration(ctx, c, g.receipt(t, c.AccountID, gen, importJSON, g.now), importJSON)
	if err != nil || r.Status != "draft" {
		t.Fatalf("r=%+v err=%v", r, err)
	}
	j, err := repository.NewStore(g.pool).JobByID(ctx, r.DraftID)
	if err != nil || j.ClientID != c.AccountID || j.Title != "Thiết kế logo cho quán cà phê" || j.Category != "design" ||
		len(j.Skills) != 2 || len(j.Deliverables) != 1 || j.DurationDays != 14 {
		t.Fatalf("job=%+v err=%v", j, err)
	}
	var src uuid.UUID
	if err := g.pool.QueryRow(ctx, `SELECT source_generation_id FROM job.jobs WHERE id=$1`, r.DraftID).Scan(&src); err != nil || src != gen {
		t.Fatalf("source_generation_id=%v err=%v", src, err)
	}
}

func TestDraftFromGeneration_UnclearBudgetLevelType_StayEmpty(t *testing.T) {
	g := newGenEnv(t)
	ctx, c := context.Background(), clientViewer()
	r, err := g.jobs.CreateDraftFromGeneration(ctx, c, g.receipt(t, c.AccountID, uuid.New(), importJSON, g.now), importJSON)
	if err != nil {
		t.Fatal(err)
	}
	j, _ := repository.NewStore(g.pool).JobByID(ctx, r.DraftID)
	// level unclear, project_type only inferred (evidence field), budget unclear.
	if j.Level != "" || j.ProjectType != "" || j.BudgetMinVND != 0 || j.BudgetType != "" {
		t.Fatalf("invented: level=%q type=%q budget=%v/%q", j.Level, j.ProjectType, j.BudgetMinVND, j.BudgetType)
	}
}

func TestDraftFromGeneration_ExtraOutputFields_Ignored(t *testing.T) {
	in, err := importToInput(importJSON)
	if err != nil || in.Title == "" || in.FigmaURL != "" || in.Visibility != "" {
		t.Fatalf("in=%+v err=%v", in, err)
	}
}

func TestDraftFromGeneration_InvalidJSONOutput_400(t *testing.T) {
	g := newGenEnv(t)
	c := clientViewer()
	for _, out := range []string{"not json", `{"skills":{"value":["x"],"status":"found"}}`, `[]`} {
		_, err := g.jobs.CreateDraftFromGeneration(context.Background(), c, g.receipt(t, c.AccountID, uuid.New(), out, g.now), out)
		if !errors.Is(err, ErrOutputInvalid) {
			t.Errorf("%q: %v", out, err)
		}
	}
}

func TestDraftFromGeneration_SameGenerationTwice_409WithFirstID(t *testing.T) {
	g := newGenEnv(t)
	ctx, c, gen := context.Background(), clientViewer(), uuid.New()
	rc := g.receipt(t, c.AccountID, gen, importJSON, g.now)
	first, err := g.jobs.CreateDraftFromGeneration(ctx, c, rc, importJSON)
	if err != nil {
		t.Fatal(err)
	}
	var de *DraftExistsError
	if _, err := g.jobs.CreateDraftFromGeneration(ctx, c, rc, importJSON); !errors.As(err, &de) || de.Existing.DraftID != first.DraftID || de.Existing.Status != "draft" {
		t.Fatalf("second: %v", err)
	}
}

func TestDraftFromGeneration_TenConcurrent_OneDraft(t *testing.T) {
	g := newGenEnv(t)
	ctx, c, gen := context.Background(), clientViewer(), uuid.New()
	rc := g.receipt(t, c.AccountID, gen, importJSON, g.now)
	var wg sync.WaitGroup
	var mu sync.Mutex
	created, exists := 0, 0
	for range 10 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := g.jobs.CreateDraftFromGeneration(ctx, c, rc, importJSON)
			var de *DraftExistsError
			mu.Lock()
			defer mu.Unlock()
			switch {
			case err == nil:
				created++
			case errors.As(err, &de):
				exists++
			default:
				t.Errorf("err %v", err)
			}
		}()
	}
	wg.Wait()
	var n int
	_ = g.pool.QueryRow(ctx, `SELECT count(*) FROM job.jobs WHERE source_generation_id=$1`, gen).Scan(&n)
	if created != 1 || exists != 9 || n != 1 {
		t.Fatalf("created=%d exists=%d rows=%d", created, exists, n)
	}
}

func TestDraftFromGeneration_SoftDeleted_409StatusDeleted(t *testing.T) {
	g := newGenEnv(t)
	ctx, c, gen := context.Background(), clientViewer(), uuid.New()
	rc := g.receipt(t, c.AccountID, gen, importJSON, g.now)
	first, err := g.jobs.CreateDraftFromGeneration(ctx, c, rc, importJSON)
	if err != nil {
		t.Fatal(err)
	}
	if err := g.jobs.Delete(ctx, c, first.DraftID); err != nil {
		t.Fatal(err)
	}
	var de *DraftExistsError
	if _, err := g.jobs.CreateDraftFromGeneration(ctx, c, rc, importJSON); !errors.As(err, &de) || de.Existing.Status != "deleted" {
		t.Fatalf("after delete: %v", err)
	}
}

func TestDraftFromGeneration_ReceiptOtherAccount_403(t *testing.T) {
	g := newGenEnv(t)
	c := clientViewer()
	rc := g.receipt(t, uuid.New(), uuid.New(), importJSON, g.now)
	if _, err := g.jobs.CreateDraftFromGeneration(context.Background(), c, rc, importJSON); !errors.Is(err, goauth.ErrReceiptWrongAccount) {
		t.Fatal(err)
	}
}

func TestDraftFromGeneration_ReceiptExpired_410(t *testing.T) {
	g := newGenEnv(t)
	c := clientViewer()
	rc := g.receipt(t, c.AccountID, uuid.New(), importJSON, g.now.Add(-25*time.Hour))
	if _, err := g.jobs.CreateDraftFromGeneration(context.Background(), c, rc, importJSON); !errors.Is(err, goauth.ErrReceiptExpired) {
		t.Fatal(err)
	}
}

func TestDraftFromGeneration_OutputEdited_Mismatch(t *testing.T) {
	g := newGenEnv(t)
	c := clientViewer()
	rc := g.receipt(t, c.AccountID, uuid.New(), importJSON, g.now)
	edited := strings.Replace(importJSON, `"unclear","reason":""},
 "budget_max_vnd"`, `"found","reason":""},
 "budget_max_vnd"`, 1)
	if _, err := g.jobs.CreateDraftFromGeneration(context.Background(), c, rc, edited); !errors.Is(err, goauth.ErrReceiptOutputMismatch) {
		t.Fatal(err)
	}
}

func TestDraftFromGeneration_NoVerifier_DraftsOff(t *testing.T) {
	e := newEnv(t)
	if _, err := e.jobs.CreateDraftFromGeneration(context.Background(), clientViewer(), "x", importJSON); !errors.Is(err, ErrDraftsOff) {
		t.Fatal(err)
	}
}

func TestDraftFromGeneration_URL_OpensWizardEditMode(t *testing.T) {
	id := uuid.MustParse("0f8fad5b-d9cb-469f-a165-70867728950e")
	if got := DraftURL("https://provaspace.app", id); got != "https://provaspace.app/?v=dashboard&role=client&tab=post-job&job="+id.String() {
		t.Fatal(got)
	}
}

func TestFitDraft_OverLimitField_DroppedRestKept(t *testing.T) {
	in := fitDraft(JobInput{Title: strings.Repeat("x", 121), Category: "design", BudgetType: "range", BudgetMinVND: 5000})
	if in.Title != "" || in.Category != "design" || in.BudgetMinVND != 5000 {
		t.Fatalf("%+v", in)
	}
}
