package usecase

import (
	"reflect"
	"strings"
	"testing"
)

const figmaBase = "https://www.figma.com/design/AbCdEfGhIjKlMn?node-id="

func TestNormalizeFigmaURL_Valid_Canonical(t *testing.T) {
	cases := []struct{ name, in, want string }{
		{"design with node-id and noise", "https://www.figma.com/design/AbCdEfGhIjKlMn/Landing?node-id=1-2&t=x", "https://www.figma.com/design/AbCdEfGhIjKlMn?node-id=1-2"},
		{"file bare host", "https://figma.com/file/AbCdEfGhIj12/x", "https://www.figma.com/file/AbCdEfGhIj12"},
		{"proto", "https://www.figma.com/proto/AbCdEfGhIj12/Flow", "https://www.figma.com/proto/AbCdEfGhIj12"},
		{"board", "https://www.figma.com/board/AbCdEfGhIj12", "https://www.figma.com/board/AbCdEfGhIj12"},
		{"slides", "https://www.figma.com/slides/AbCdEfGhIj12/Deck", "https://www.figma.com/slides/AbCdEfGhIj12"},
		{"upper-case host and surrounding spaces", "  https://WWW.Figma.com/design/AbCdEfGhIj12/x  ", "https://www.figma.com/design/AbCdEfGhIj12"},
		{"fragment dropped", "https://www.figma.com/design/AbCdEfGhIj12/x#frag", "https://www.figma.com/design/AbCdEfGhIj12"},
		{"colon node-id re-encoded", "https://www.figma.com/design/AbCdEfGhIj12/x?node-id=1%3A2", "https://www.figma.com/design/AbCdEfGhIj12?node-id=1%3A2"},
		{"hostile node-id cannot inject params", "https://www.figma.com/design/AbCdEfGhIj12/x?node-id=1%26evil%3D1", "https://www.figma.com/design/AbCdEfGhIj12?node-id=1%26evil%3D1"},
		{"empty node-id dropped", "https://www.figma.com/design/AbCdEfGhIj12/x?node-id=", "https://www.figma.com/design/AbCdEfGhIj12"},
		{"2048 chars is the limit", figmaBase + strings.Repeat("1", 2048-len(figmaBase)), figmaBase + strings.Repeat("1", 2048-len(figmaBase))},
	}
	for _, c := range cases {
		got, err := NormalizeFigmaURL(c.in)
		if err != nil {
			t.Errorf("%s: unexpected error %v", c.name, err)
			continue
		}
		if got != c.want {
			t.Errorf("%s: got %q want %q", c.name, got, c.want)
		}
	}
}

func TestNormalizeFigmaURL_Invalid_Error(t *testing.T) {
	long := figmaBase + strings.Repeat("1", 2049-len(figmaBase))
	if len(long) != 2049 {
		t.Fatalf("test setup: len=%d", len(long))
	}
	cases := map[string]string{
		"empty":                "",
		"http scheme":          "http://www.figma.com/design/AbCdEfGhIjKlMn/x",
		"suffix host":          "https://figma.com.evil.io/design/AbCdEfGhIjKlMn/x",
		"userinfo trick":       "https://figma.com@evil.io/design/AbCdEfGhIjKlMn/x",
		"empty userinfo":       "https://@www.figma.com/design/AbCdEfGhIjKlMn/x",
		"port":                 "https://www.figma.com:8443/design/AbCdEfGhIjKlMn/x",
		"explicit 443 port":    "https://www.figma.com:443/design/AbCdEfGhIjKlMn/x",
		"punycode host":        "https://xn--figm-abc.com/design/AbCdEfGhIjKlMn/x",
		"other subdomain":      "https://evil.figma.com/design/AbCdEfGhIjKlMn/x",
		"community path":       "https://www.figma.com/community/file/123",
		"short key":            "https://www.figma.com/design/short",
		"key with symbol":      "https://www.figma.com/design/AbCdEfGh-IjKlMn",
		"no key":               "https://www.figma.com/design",
		"root":                 "https://www.figma.com/",
		"double slash":         "https://www.figma.com//design/AbCdEfGhIjKlMn",
		"too long":             long,
		"javascript scheme":    "javascript:alert(1)",
		"data scheme":          "data:text/html,<script>alert(1)</script>",
		"scheme relative":      "//www.figma.com/design/AbCdEfGhIjKlMn",
		"no scheme":            "www.figma.com/design/AbCdEfGhIjKlMn",
		"control char":         "https://www.figma.com/design/AbCdEfGhIjKlMn\x00",
		"unknown kind":         "https://www.figma.com/files/AbCdEfGhIjKlMn",
		"case-sensitive kinds": "https://www.figma.com/Design/AbCdEfGhIjKlMn",
	}
	for name, in := range cases {
		if got, err := NormalizeFigmaURL(in); err == nil {
			t.Errorf("%s: want error, got %q", name, got)
		}
	}
}

func TestLinkFlags_Signals_Detected(t *testing.T) {
	cases := []struct {
		name, in, want string
	}{
		{"telegram bare", "liên hệ t.me/abc", "off_platform_contact"},
		{"telegram url", "https://t.me/abc", "off_platform_contact"},
		{"telegram url no path", "xem https://t.me", "off_platform_contact"},
		{"telegram.me", "telegram.me/abc", "off_platform_contact"},
		{"zalo.me", "zalo.me/0123", "off_platform_contact"},
		{"wa.me", "chat wa.me/84912345678", "off_platform_contact"},
		{"m.me", "https://m.me/page", "off_platform_contact"},
		{"discord", "discord.gg/abcd", "off_platform_contact"},
		{"skype", "skype:live:abc", "off_platform_contact"},
		{"contact subdomain", "https://www.t.me/abc", "off_platform_contact"},
		{"contact trailing-dot host", "https://t.me./abc", "off_platform_contact"},
		{"phone spaced", "zalo 0912 345 678", "phone"},
		{"phone plain", "gọi 0912345678 nhé", "phone"},
		{"phone dotted", "0912.345.678", "phone"},
		{"phone +84", "+84912345678", "phone"},
		{"phone +84 spaced", "+84 912 345 678", "phone"},
		{"phone +84 dashed", "+84-912-345-678", "phone"},
		{"shortener", "https://bit.ly/x", "shortener"},
		{"shortener tinyurl", "https://tinyurl.com/x", "shortener"},
		{"shortener subdomain", "https://www.bit.ly/x", "shortener"},
		{"shortener trailing-dot host", "https://bit.ly./x", "shortener"},
		{"shortener upper-case scheme and host", "HTTPS://BIT.LY/x", "shortener"},
		{"ip v4", "http://10.0.0.2/a", "ip_host"},
		{"ip v4 trailing-dot host", "http://10.0.0.2./a", "ip_host"},
		{"ip v6", "http://[::1]/a", "ip_host"},
		{"ip decimal", "http://2130706433/a", "ip_host"},
		{"ip hex", "http://0x7f.0.0.1/a", "ip_host"},
		{"punycode", "https://xn--80ak6aa92e.com", "punycode"},
		{"unicode host", "https://аpple.com/x", "punycode"},
		{"userinfo", "https://a@b.com", "userinfo"},
		{"port 8080", "https://s.com:8080", "port"},
		{"port 80 on https", "https://s.com:80/x", ""},
		{"port 443 on http", "http://s.com:443/x", ""},
		{"download exe", "https://x.com/setup.exe", "download_link"},
		{"download upper-case", "https://x.com/SETUP.EXE", "download_link"},
		{"download trailing dot", "https://x.com/setup.exe.", "download_link"},
		{"download in parens", "(https://x.com/setup.exe)", "download_link"},
		{"download with query", "https://x.com/dl/app.msi?token=1", "download_link"},
		{"download js", "https://x.com/a/payload.js", "download_link"},
		{"pdf is fine", "https://x.com/brief.pdf", ""},
		{"exe only in query is fine", "https://x.com/dl?file=setup.exe", ""},
		{"exe in dir name is fine", "https://x.com/setup.exe/readme", ""},
	}
	for _, c := range cases {
		got := LinkFlags(c.in)
		var want []string
		if c.want != "" {
			want = []string{c.want}
		}
		if !reflect.DeepEqual(got, want) {
			t.Errorf("%s: LinkFlags(%q) = %v, want %v", c.name, c.in, got, want)
		}
	}
}

func TestLinkFlags_MultipleSignals_SortedUnique(t *testing.T) {
	got := LinkFlags("https://bit.ly/a và https://bit.ly/b", "t.me/x 0912345678", "https://u@10.0.0.1:81/run.exe")
	want := []string{"download_link", "ip_host", "off_platform_contact", "phone", "port", "shortener", "userinfo"}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %v want %v", got, want)
	}
}

func TestLinkFlags_CleanText_Nil(t *testing.T) {
	cases := [][]string{
		{"xem https://github.com/org/repo"},
		{"https://www.figma.com/design/AbCdEfGhIjKlMn", "Ngân sách 100.000.000 VND, 14 ngày"},
		{"form.me/x và evilt.me/x", "không có link nào"},
		{"https://s.com:443/x http://s.com:80/y"},
		{""},
		{},
		nil,
	}
	for _, in := range cases {
		if got := LinkFlags(in...); got != nil {
			t.Errorf("LinkFlags(%q) = %v, want nil", in, got)
		}
	}
}
