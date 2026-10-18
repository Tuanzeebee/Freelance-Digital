package usecase

import (
	"crypto/sha256"
	_ "embed"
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
// signs. The text holds only the job id, the agreed penalty and the extra terms:
// the title, description and summary stay out so editing them after publish does
// not change the hash and void every signature (decision Q3).
func RenderNDA(j *entity.Job) (text string, hash []byte, err error) {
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
