package email

// Branded HTML version of every outbound mail. Callers keep passing plain
// text; the layout is derived from its line shapes so no call site changes:
//   - "…: 123456"   → the prefix as text + a large code box
//   - a bare URL     → a button, with the raw URL as fallback
//   - blank line     → paragraph break
// ponytail: line-shape heuristic, move to per-mail templates when a mail needs
// more than one button label or richer content.

import (
	"bytes"
	"context"
	_ "embed"
	"html/template"
	"regexp"
	"strings"
)

// logoPNG is the web app's LogoSVG on a white tile, embedded as a CID inline
// image: Gmail strips SVG and data: URIs, and a hosted URL would not resolve
// from Gmail's image proxy in dev.
//
//go:embed logo.png
var logoPNG []byte

const logoCID = "logo@prova"

type langKey struct{}

// WithLang tags ctx with the mail language ("vi" | "en") for every mail
// sent under it; handlers derive it from Accept-Language.
func WithLang(ctx context.Context, lang string) context.Context {
	return context.WithValue(ctx, langKey{}, lang)
}

// Lang returns the mail language carried by ctx; Vietnamese by default.
func Lang(ctx context.Context) string {
	if l, _ := ctx.Value(langKey{}).(string); l == "en" {
		return "en"
	}
	return "vi"
}

// T picks the vi or en copy for the language carried by ctx.
func T(ctx context.Context, vi, en string) string {
	if Lang(ctx) == "en" {
		return en
	}
	return vi
}

// LangFromHeader maps an Accept-Language value to "en" or "vi".
func LangFromHeader(h string) string {
	if strings.HasPrefix(strings.ToLower(strings.TrimSpace(h)), "en") {
		return "en"
	}
	return "vi"
}

var labels = map[string]struct{ Tagline, Button, Footer string }{
	"vi": {
		Tagline: "Sàn tài sản số phi tập trung",
		Button:  "Xác nhận báo cáo", // the only link mail dispute-service sends
		Footer:  "Email tự động từ Prova, vui lòng không trả lời. Nếu bạn không yêu cầu, hãy bỏ qua email này.",
	},
	"en": {
		Tagline: "Decentralized digital assets marketplace",
		Button:  "Confirm report",
		Footer:  "Automated email from Prova, please do not reply. If you did not request it, ignore this email.",
	},
}

var (
	codeLine = regexp.MustCompile(`^(.*\S)\s*:\s*([0-9]{6})$`)
	urlLine  = regexp.MustCompile(`^https?://\S+$`)
)

type mailBlock struct {
	Lines     []string
	Code, URL string
}

type mailView struct {
	Lang, Subject, Preheader, Tagline, Button, Footer, LogoCID string
	Blocks                                                     []mailBlock
}

func parseBlocks(body string) []mailBlock {
	var blocks []mailBlock
	var para []string
	flush := func() {
		if len(para) > 0 {
			blocks = append(blocks, mailBlock{Lines: para})
			para = nil
		}
	}
	for _, line := range strings.Split(body, "\n") {
		line = strings.TrimSpace(line)
		switch {
		case line == "":
			flush()
		case urlLine.MatchString(line):
			flush()
			blocks = append(blocks, mailBlock{URL: line})
		case codeLine.MatchString(line):
			m := codeLine.FindStringSubmatch(line)
			para = append(para, m[1]+":")
			flush()
			blocks = append(blocks, mailBlock{Code: m[2]})
		default:
			para = append(para, line)
		}
	}
	flush()
	return blocks
}

func renderHTML(lang, subject, body string) (string, error) {
	l := labels[lang]
	v := mailView{Lang: lang, Subject: subject, Tagline: l.Tagline, Button: l.Button, Footer: l.Footer,
		LogoCID: "cid:" + logoCID, Blocks: parseBlocks(body)}
	if len(v.Blocks) > 0 && len(v.Blocks[0].Lines) > 0 {
		v.Preheader = v.Blocks[0].Lines[0]
	}
	var buf bytes.Buffer
	if err := mailTmpl.Execute(&buf, v); err != nil {
		return "", err
	}
	return buf.String(), nil
}

// Email-client-safe markup: tables, inline styles, one CID image.
// Colours follow the web app (--brand-navy #0A2540, --brand-cobalt #0052FF).
var mailTmpl = template.Must(template.New("mail").Funcs(template.FuncMap{
	"safeURL": func(s string) template.URL { return template.URL(s) }, // cid: is not on html/template's allow-list
}).Parse(`<!doctype html>
<html lang="{{.Lang}}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>{{.Subject}}</title>
</head>
<body style="margin:0;padding:0;background:#F4F6FA;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">{{.Preheader}}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F4F6FA;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"
 style="max-width:560px;background:#FFFFFF;border:1px solid #E3E8EF;border-radius:16px;overflow:hidden;">
<tr><td style="background:#0A2540;padding:20px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:12px;vertical-align:middle;">
<img src="{{safeURL .LogoCID}}" width="40" height="40" alt="Prova" style="display:block;border:0;border-radius:10px;">
</td>
<td style="vertical-align:middle;font-family:Arial,Helvetica,sans-serif;">
<div style="font-size:20px;font-weight:800;letter-spacing:2px;line-height:1.1;color:#FFFFFF;">PROVA</div>
<div style="font-size:12px;line-height:1.4;color:#9FB3C8;">{{.Tagline}}</div>
</td>
</tr></table>
</td></tr>
<tr><td style="padding:32px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#0E1E2E;">
<h1 style="margin:0 0 20px;font-size:20px;line-height:1.3;color:#0A2540;">{{.Subject}}</h1>
{{- range .Blocks}}
{{- if .Code}}
<div style="margin:0 0 24px;padding:18px 12px;background:#EEF3FF;border:1px solid #C7D7FE;border-radius:12px;
 text-align:center;font-family:'Courier New',Courier,monospace;font-size:34px;font-weight:700;letter-spacing:10px;color:#0052FF;">{{.Code}}</div>
{{- else if .URL}}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;"><tr>
<td style="background:#0052FF;border-radius:10px;">
<a href="{{.URL}}" style="display:inline-block;padding:13px 28px;font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;">{{$.Button}}</a>
</td></tr></table>
<p style="margin:0 0 16px;font-size:12px;color:#64748B;word-break:break-all;">
<a href="{{.URL}}" style="color:#0052FF;">{{.URL}}</a></p>
{{- else}}
<p style="margin:0 0 16px;">{{range $i, $l := .Lines}}{{if $i}}<br>{{end}}{{$l}}{{end}}</p>
{{- end}}
{{- end}}
</td></tr>
<tr><td style="padding:18px 32px;background:#F8FAFC;border-top:1px solid #E3E8EF;
 font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#64748B;">{{.Footer}}</td></tr>
</table>
<p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#94A3B8;">© Prova</p>
</td></tr>
</table>
</body>
</html>
`))
