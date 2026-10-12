package email

import (
	"context"
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestBuildMessage_OTP_PlainFirstThenBrandedHTMLAndLogo(t *testing.T) {
	msg, err := buildMessage("vi", "no-reply@prova.test", "a@b.test", "Mã đăng nhập Prova",
		"Mã đăng nhập của bạn là: 123456\nMã hết hạn sau 10 phút. <script>x</script>")
	if err != nil {
		t.Fatal(err)
	}
	s := string(msg)
	if !strings.Contains(s, "Subject: =?utf-8?q?") {
		t.Error("subject not RFC 2047 encoded")
	}
	plain, html, logo := strings.Index(s, "text/plain"), strings.Index(s, "text/html"), strings.Index(s, "image/png")
	if plain < 0 || html < plain || logo < html {
		t.Fatalf("part order must be plain, html, logo: %d %d %d", plain, html, logo)
	}
	// auth_demo.sh / twofa_demo grep the raw body for the first ": NNNNNN".
	if m := regexp.MustCompile(`: ([0-9]{6})`).FindStringSubmatch(s); m == nil || m[1] != "123456" {
		t.Errorf("demo-script OTP regex broke: %v", m)
	}
	if !strings.Contains(s[html:], `letter-spacing:10px;color:#0052FF;">123456</div>`) {
		t.Error("code box missing")
	}
	if !strings.Contains(s[html:logo], `src="cid:logo@prova"`) || !strings.Contains(strings.ToLower(s), "content-id: <logo@prova>") {
		t.Error("logo not wired as a CID inline image")
	}
	if strings.Contains(s[html:], "<script>") {
		t.Error("body not HTML-escaped")
	}
	if p := os.Getenv("MAIL_PREVIEW"); p != "" { // eyeball the layout in a browser
		_ = os.WriteFile(p, msg, 0o600)
	}
}

func TestRenderHTML_English_URLLineBecomesButton(t *testing.T) {
	h, err := renderHTML("en", "Reset your Prova password",
		"Open this link:\nhttps://app.test/reset-password?token=abc\n\nIf you did not request this, ignore it.")
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`<html lang="en">`, `href="https://app.test/reset-password?token=abc"`, "Reset password", "Automated email from Prova"} {
		if !strings.Contains(h, want) {
			t.Errorf("missing %q", want)
		}
	}
}

func TestLang_FromHeaderAndContext(t *testing.T) {
	for h, want := range map[string]string{"en": "en", "en-US,en;q=0.9": "en", "vi": "vi", "": "vi", "fr": "vi"} {
		if got := LangFromHeader(h); got != want {
			t.Errorf("LangFromHeader(%q) = %q, want %q", h, got, want)
		}
	}
	ctx := WithLang(context.Background(), "en")
	if T(ctx, "vi", "en") != "en" || T(context.Background(), "vi", "en") != "vi" {
		t.Error("T did not follow the ctx language")
	}
}
