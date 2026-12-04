package config

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/base64"
	"fmt"
	"reflect"
	"strings"
	"testing"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
)

func evidenceKeys(t *testing.T) (priv, public string) {
	t.Helper()
	pub, k, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	der, _ := x509.MarshalPKCS8PrivateKey(k)
	return base64.StdEncoding.EncodeToString(der),
		fmt.Sprintf(`{%q:%q}`, goauth.ReceiptKeyID(pub), base64.StdEncoding.EncodeToString(pub))
}

func TestConfig_EvidenceOffByDefault(t *testing.T) {
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.EvidenceEnabled || len(cfg.EvidencePublicKeys) != 0 {
		t.Fatalf("evidence on by default: %+v", cfg.EvidencePublicKeys)
	}
	if cfg.PreviewEnabled {
		t.Fatal("previews on by default")
	}
}

func TestConfig_EvidenceEnabledWithoutPublicKeys_Fails(t *testing.T) {
	t.Setenv("EVIDENCE_ENABLED", "true")
	if _, err := Load(); err == nil {
		t.Fatal("evidence on without EVIDENCE_PUBLIC_KEYS")
	}
	t.Setenv("EVIDENCE_PUBLIC_KEYS", `{"k":"bm90IGEga2V5"}`)
	if _, err := Load(); err == nil {
		t.Fatal("malformed EVIDENCE_PUBLIC_KEYS accepted")
	}
}

// The API process (and any code reading Config) never sees the private key.
func TestConfig_APIProcessHasNoSigningKey(t *testing.T) {
	priv, pub := evidenceKeys(t)
	t.Setenv("EVIDENCE_ENABLED", "true")
	t.Setenv("EVIDENCE_PUBLIC_KEYS", pub)
	t.Setenv("EVIDENCE_SIGNING_KEY", priv)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(fmt.Sprintf("%+v", *cfg), priv) {
		t.Fatal("signing key reachable from Config")
	}
	v := reflect.ValueOf(*cfg)
	for i := 0; i < v.NumField(); i++ {
		if v.Field(i).Type() == reflect.TypeOf(ed25519.PrivateKey{}) {
			t.Fatalf("Config.%s holds a private key", v.Type().Field(i).Name)
		}
	}
}

func TestEvidenceSigner_EnabledWithoutKey_Fails(t *testing.T) {
	_, pub := evidenceKeys(t)
	t.Setenv("EVIDENCE_ENABLED", "true")
	t.Setenv("EVIDENCE_PUBLIC_KEYS", pub)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := LoadEvidenceSigner(cfg); err == nil {
		t.Fatal("worker started with evidence on and no signing key")
	}
	t.Setenv("EVIDENCE_SIGNING_KEY", "garbage")
	if _, _, err := LoadEvidenceSigner(cfg); err == nil {
		t.Fatal("malformed signing key accepted")
	}
}

// A key whose kid is not published would sign receipts nobody can verify.
func TestEvidenceSigner_KeyNotPublished_Fails(t *testing.T) {
	priv, _ := evidenceKeys(t)
	_, otherPub := evidenceKeys(t)
	t.Setenv("EVIDENCE_ENABLED", "true")
	t.Setenv("EVIDENCE_PUBLIC_KEYS", otherPub)
	t.Setenv("EVIDENCE_SIGNING_KEY", priv)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := LoadEvidenceSigner(cfg); err == nil {
		t.Fatal("signing key whose kid is not in EVIDENCE_PUBLIC_KEYS accepted")
	}
}

func TestEvidenceSigner_Valid_ReturnsKeyAndKid(t *testing.T) {
	priv, pub := evidenceKeys(t)
	t.Setenv("EVIDENCE_ENABLED", "true")
	t.Setenv("EVIDENCE_PUBLIC_KEYS", pub)
	t.Setenv("EVIDENCE_SIGNING_KEY", priv)
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	k, kid, err := LoadEvidenceSigner(cfg)
	if err != nil || k == nil || cfg.EvidencePublicKeys[kid] == nil {
		t.Fatalf("%v %q", err, kid)
	}
}

func TestEvidenceSigner_FlagOff_NoKeyNeeded(t *testing.T) {
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if k, _, err := LoadEvidenceSigner(cfg); err != nil || k != nil {
		t.Fatalf("flag off: %v %v", k, err)
	}
}

func TestConfig_PDFPreviewOffByDefault_RendererURLChecked(t *testing.T) {
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.PreviewPDFEnabled || cfg.PDFRendererURL != "http://pdf-renderer:8090" {
		t.Fatalf("pdf on by default or wrong renderer: %v %q", cfg.PreviewPDFEnabled, cfg.PDFRendererURL)
	}
	t.Setenv("PREVIEW_PDF_ENABLED", "true")
	if cfg, err = Load(); err != nil || !cfg.PreviewPDFEnabled {
		t.Fatalf("flag not read: %v", err)
	}
	t.Setenv("PDF_RENDERER_URL", "file:///etc/passwd")
	if _, err := Load(); err == nil {
		t.Fatal("non-http renderer URL accepted")
	}
}

func TestConfig_OfficePreviewOffByDefault_RendererURLChecked(t *testing.T) {
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.PreviewOfficeEnabled || cfg.OfficeRendererURL != "http://office-renderer:8095" {
		t.Fatalf("office on by default or wrong renderer: %v %q", cfg.PreviewOfficeEnabled, cfg.OfficeRendererURL)
	}
	t.Setenv("PREVIEW_OFFICE_ENABLED", "true")
	if cfg, err = Load(); err != nil || !cfg.PreviewOfficeEnabled {
		t.Fatalf("flag not read: %v", err)
	}
	t.Setenv("OFFICE_RENDERER_URL", "gopher://office-renderer")
	if _, err := Load(); err == nil {
		t.Fatal("non-http renderer URL accepted")
	}
}

func TestConfig_SitePreviewOffByDefault_OwnBucket(t *testing.T) {
	cfg, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.PreviewSiteEnabled || cfg.BucketPreviews != "asset-previews" {
		t.Fatalf("site on by default or wrong bucket: %v %q", cfg.PreviewSiteEnabled, cfg.BucketPreviews)
	}
	t.Setenv("PREVIEW_SITE_ENABLED", "true")
	t.Setenv("MINIO_BUCKET_PREVIEWS", "p2")
	if _, err = Load(); err == nil {
		t.Fatal("site previews on without a label key")
	}
	t.Setenv("PREVIEW_SITE_KEY", strings.Repeat("ab", 16))
	if _, err = Load(); err == nil {
		t.Fatal("a 16-byte label key accepted")
	}
	t.Setenv("PREVIEW_SITE_KEY", strings.Repeat("ab", 32))
	if cfg, err = Load(); err != nil || !cfg.PreviewSiteEnabled || cfg.BucketPreviews != "p2" || len(cfg.PreviewSiteKey) != 32 ||
		cfg.PreviewSiteURL != "http://*.preview.localhost:28096/" {
		t.Fatalf("flag, bucket, key or url not read: %+v %v", cfg.PreviewSiteURL, err)
	}
	for _, bad := range []string{"https://provaspace.me/", "https://*.provaspace.me/*/", "ftp://*.provaspace.me/", "https://x*.provaspace.me/", "https://*.provaspace.me/path"} {
		t.Setenv("PREVIEW_SITE_URL", bad)
		if _, err := Load(); err == nil {
			t.Errorf("PREVIEW_SITE_URL %q accepted", bad)
		}
	}
	t.Setenv("PREVIEW_SITE_URL", "https://*.provaspace.me/")
	if cfg, err = Load(); err != nil || cfg.PreviewSiteURL != "https://*.provaspace.me/" {
		t.Fatalf("url %v", err)
	}
}
