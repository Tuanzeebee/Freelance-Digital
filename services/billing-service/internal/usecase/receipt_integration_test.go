package usecase

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"encoding/pem"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

func receiptCredits(t *testing.T) (*CreditUsecase, ed25519.PublicKey, *pgxpool.Pool) {
	t.Helper()
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	c, pool := newCredits(t, t0)
	c.SetReceiptKey(priv, goauth.ReceiptKeyID(pub))
	return c, pub, pool
}

func finished(t *testing.T, c *CreditUsecase, acct uuid.UUID, action string, cost int, res GenerateResult) uuid.UUID {
	t.Helper()
	g := mustGenerate(t, c, acct, GenerateInput{Action: action, Input: "Cần landing page cho quán cà phê", ExpectedCost: cost, IdempotencyKey: uuid.NewString()})
	res.GenerationID = g.ID
	if err := c.Complete(context.Background(), res); err != nil {
		t.Fatal(err)
	}
	return g.ID
}

func TestGeneration_Succeeded_JobImport_HasReceipt(t *testing.T) {
	c, pub, _ := receiptCredits(t)
	acct := uuid.New()
	out := `{"title":"Landing page quán cà phê"}`
	id := finished(t, c, acct, "job_import", 50, GenerateResult{OK: true, Output: out})
	g, err := c.Generation(context.Background(), acct, id)
	if err != nil || g.Receipt == "" {
		t.Fatalf("g=%+v err=%v", g, err)
	}
	v := &goauth.ReceiptVerifier{Keys: map[string]ed25519.PublicKey{goauth.ReceiptKeyID(pub): pub}, Audience: "job-service",
		Now: func() time.Time { return t0.Add(time.Hour) }}
	claims, err := v.Verify(g.Receipt, g.Output, acct, "job_import")
	if err != nil || claims.ID != id.String() {
		t.Fatalf("verify: %+v %v", claims, err)
	}
	if !claims.ExpiresAt.Time.Equal(g.FinishedAt.Add(OutputTTL).Truncate(time.Second)) {
		t.Fatalf("exp %v finished %v", claims.ExpiresAt, g.FinishedAt)
	}
}

func TestGeneration_SuggestSkills_NoReceipt(t *testing.T) {
	c, _, _ := receiptCredits(t)
	acct := uuid.New()
	id := finished(t, c, acct, "job_suggest_skills", 15, GenerateResult{OK: true, Output: `{"skills":["Figma"]}`})
	if g, _ := c.Generation(context.Background(), acct, id); g.Receipt != "" {
		t.Fatal("receipt on a non-draftable action")
	}
}

func TestGeneration_Failed_NoReceipt(t *testing.T) {
	c, _, _ := receiptCredits(t)
	acct := uuid.New()
	id := finished(t, c, acct, "job_import", 50, GenerateResult{ErrorCode: "provider_error"})
	if g, _ := c.Generation(context.Background(), acct, id); g.Receipt != "" {
		t.Fatal("receipt on a failed run")
	}
}

func TestGeneration_Purged_NoReceipt(t *testing.T) {
	c, _, pool := receiptCredits(t)
	acct := uuid.New()
	id := finished(t, c, acct, "job_import", 50, GenerateResult{OK: true, Output: `{"title":"x"}`})
	if _, err := pool.Exec(context.Background(), `UPDATE billing.ai_generations SET output = NULL WHERE id=$1`, id); err != nil {
		t.Fatal(err)
	}
	if g, _ := c.Generation(context.Background(), acct, id); g.Receipt != "" {
		t.Fatal("receipt without output")
	}
}

func TestGeneration_NoKey_NoReceipt(t *testing.T) {
	c, _ := newCredits(t, t0)
	acct := uuid.New()
	id := finished(t, c, acct, "job_import", 50, GenerateResult{OK: true, Output: `{"title":"x"}`})
	if g, _ := c.Generation(context.Background(), acct, id); g.Receipt != "" {
		t.Fatal("receipt without a key")
	}
}

func TestParseReceiptKey_PEMAndBase64(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	der, _ := x509.MarshalPKCS8PrivateKey(priv)
	for name, v := range map[string]string{
		"pem":    string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})),
		"base64": base64.StdEncoding.EncodeToString(der),
	} {
		k, kid, err := ParseReceiptKey(v)
		if err != nil || !k.Equal(priv) || kid != goauth.ReceiptKeyID(pub) {
			t.Errorf("%s: kid=%s err=%v", name, kid, err)
		}
	}
	if _, _, err := ParseReceiptKey("nope"); err == nil {
		t.Error("garbage accepted")
	}
}
