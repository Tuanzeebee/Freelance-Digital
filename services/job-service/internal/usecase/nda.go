package usecase

import (
	"crypto/sha256"
	"embed"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"text/template"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Visibility values the code branches on; "anonymous" behaves as public in P0 (decision Q9).
const (
	visPublic = "public"
	visNDA    = "nda"
)

// ndaTemplateV1 is the code stored in jobs.nda_template. The text of a template
// version never changes once a job is published against it; a new wording is a new version.
const ndaTemplateV1 = "nda-v1"

//go:embed templates/nda-v1.txt
var ndaV1Source string

var ndaV1 = template.Must(template.New(ndaTemplateV1).Parse(ndaV1Source))

// RenderNDA returns the NDA text of j and its SHA-256, which is what a freelancer
// signs. The text holds only the job id, the agreed penalty and the terms: the title,
// description and summary stay out so editing them after publish does not change the
// hash and void every signature (decision Q3). A job without nda_mode is a P0 nda-v1
// job and renders exactly as P0 did (ADR-014 D8); template mode renders the shared
// frame around the job's articles. A file-mode NDA has no text: its hash is the PDF's.
func RenderNDA(j *entity.Job) (text string, hash []byte, err error) {
	switch j.NDAMode {
	case "":
		return renderNDAV1(j)
	case ndaModeTemplate:
		return renderTemplateNDA(j)
	default:
		return "", nil, fmt.Errorf("RenderNDA: a %q NDA has no text", j.NDAMode)
	}
}

// renderNDAV1 is the P0 rendering. Do not change it: published jobs and their
// signatures depend on these exact bytes (golden test).
func renderNDAV1(j *entity.Job) (text string, hash []byte, err error) {
	var b strings.Builder
	data := struct{ JobID, Penalty, ExtraTerms string }{j.ID.String(), formatVND(j.NDAPenaltyVND), j.NDAExtraTerms}
	if err := ndaV1.Execute(&b, data); err != nil {
		return "", nil, fmt.Errorf("RenderNDA: %w", err)
	}
	text = canonicalText(b.String())
	sum := sha256.Sum256([]byte(text))
	return text, sum[:], nil
}

// canonicalText is the one spelling the hash is computed over: LF line ends, no
// trailing spaces or tabs on any line, exactly one "\n" at the end. A text typed
// on Windows (CRLF, stray blanks) and the same text typed elsewhere hash alike.
func canonicalText(s string) string {
	lines := strings.Split(strings.NewReplacer("\r\n", "\n", "\r", "\n").Replace(s), "\n")
	for i, l := range lines {
		lines[i] = strings.TrimRight(l, " \t")
	}
	return strings.TrimRight(strings.Join(lines, "\n"), "\n") + "\n"
}

// formatVND writes n with dots between thousands: 5000000 becomes "5.000.000 đồng".
func formatVND(n int64) string {
	s, sign := strconv.FormatInt(n, 10), ""
	if n < 0 {
		sign, s = "-", s[1:]
	}
	for i := len(s) - 3; i > 0; i -= 3 {
		s = s[:i] + "." + s[i:]
	}
	return sign + s + " đồng"
}

// --- template-mode NDAs (ADR-014): a template is an ordered list of articles; the
// client edits, adds or removes articles, except the locked ones (penalty, Prova log),
// and the shared frame (parties, job id, the DEMO label) is never editable.

const (
	ndaModeTemplate = "template"
	ndaModeFile     = "file"

	// penaltyToken in a locked article's body is replaced by the job's penalty.
	penaltyToken = "%PENALTY%"
)

// NDATemplate is one industry template offered in the wizard.
type NDATemplate struct {
	Code     string              `json:"code"`
	Name     string              `json:"name"`
	Articles []entity.NDAArticle `json:"articles"`
}

//go:embed templates/*.json
var templateFiles embed.FS

//go:embed templates/nda-frame-v2.txt
var frameV2Source string

var frameV2 = template.Must(template.New("nda-frame-v2").Parse(frameV2Source))

// ndaTemplates in the order the wizard lists them; the first is the default.
var ndaTemplates = func() []NDATemplate {
	var out []NDATemplate
	for _, code := range []string{"general-v2", "software-v1", "game-v1", "uiux-v1"} {
		raw, err := templateFiles.ReadFile("templates/" + code + ".json")
		if err != nil {
			panic("usecase: NDA template " + code + ": " + err.Error())
		}
		var t NDATemplate
		if err := json.Unmarshal(raw, &t); err != nil || t.Code != code {
			panic(fmt.Sprintf("usecase: NDA template %s: %v (code %q)", code, err, t.Code))
		}
		out = append(out, t)
	}
	return out
}()

// NDATemplates returns the templates a client can start from (copies).
func NDATemplates() []NDATemplate {
	out := make([]NDATemplate, len(ndaTemplates))
	for i, t := range ndaTemplates {
		out[i] = NDATemplate{Code: t.Code, Name: t.Name, Articles: append([]entity.NDAArticle(nil), t.Articles...)}
	}
	return out
}

func ndaTemplateByCode(code string) (NDATemplate, bool) {
	for _, t := range ndaTemplates {
		if t.Code == code {
			return t, true
		}
	}
	return NDATemplate{}, false
}

func renderTemplateNDA(j *entity.Job) (string, []byte, error) {
	if _, ok := ndaTemplateByCode(j.NDATemplate); !ok {
		return "", nil, fmt.Errorf("renderTemplateNDA: unknown template %q", j.NDATemplate)
	}
	type article struct {
		N           int
		Title, Body string
	}
	arts := make([]article, len(j.NDAArticles))
	for i, a := range j.NDAArticles {
		body := a.Body
		if a.Locked {
			body = strings.ReplaceAll(body, penaltyToken, formatVND(j.NDAPenaltyVND))
		}
		arts[i] = article{N: i + 1, Title: a.Title, Body: body}
	}
	var b strings.Builder
	data := struct {
		Template, JobID string
		Articles        []article
	}{j.NDATemplate, j.ID.String(), arts}
	if err := frameV2.Execute(&b, data); err != nil {
		return "", nil, fmt.Errorf("renderTemplateNDA: %w", err)
	}
	text := canonicalText(b.String())
	sum := sha256.Sum256([]byte(text))
	return text, sum[:], nil
}
