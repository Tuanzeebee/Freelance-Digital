package usecase

import (
	"bytes"
	"crypto/sha256"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

func ndaJobEntity() *entity.Job {
	return &entity.Job{ID: uuid.New(), Title: "Landing page", Description: "Chi tiết mật", Summary: "Thiết kế lại trang bán hàng",
		Visibility: "nda", NDAPenaltyVND: 5_000_000, NDAExtraTerms: "Không đăng ảnh thiết kế lên portfolio."}
}

func render(t *testing.T, j *entity.Job) (string, []byte) {
	t.Helper()
	text, hash, err := RenderNDA(j)
	if err != nil {
		t.Fatalf("RenderNDA: %v", err)
	}
	return text, hash
}

func TestRenderNDA_SameJob_SameHash(t *testing.T) {
	j := ndaJobEntity()
	t1, h1 := render(t, j)
	t2, h2 := render(t, j)
	if t1 != t2 || !bytes.Equal(h1, h2) {
		t.Fatal("two renders of the same job differ")
	}
	sum := sha256.Sum256([]byte(t1))
	if len(h1) != 32 || !bytes.Equal(h1, sum[:]) {
		t.Fatalf("hash = %x, want sha256 of the rendered text (%x)", h1, sum)
	}
}

func TestRenderNDA_RequiredClauses_Present(t *testing.T) {
	j := ndaJobEntity()
	text, _ := render(t, j)
	for _, want := range []string{j.ID.String(), "5.000.000 đồng", "phạt vi phạm và bồi thường thiệt hại", "Điều 418", "Điều 387",
		"nda-v1", "BẢN DEMO", "NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ.", "Phạm vi bảo mật bổ sung:", j.NDAExtraTerms} {
		if !strings.Contains(text, want) {
			t.Errorf("text lacks %q", want)
		}
	}
	if strings.Contains(text, "\r") {
		t.Error("text contains \\r")
	}
	for i, line := range strings.Split(text, "\n") {
		if strings.HasSuffix(line, " ") || strings.HasSuffix(line, "\t") {
			t.Errorf("line %d ends with whitespace: %q", i+1, line)
		}
	}
	if !strings.HasSuffix(text, "\n") || strings.HasSuffix(text, "\n\n") {
		t.Errorf("text must end with exactly one newline, ends with %q", text[len(text)-3:])
	}
}

func TestRenderNDA_NoExtraTerms_OmitsSection(t *testing.T) {
	j := ndaJobEntity()
	j.NDAExtraTerms = ""
	text, _ := render(t, j)
	if strings.Contains(text, "Phạm vi bảo mật bổ sung") {
		t.Errorf("empty extra terms must drop the section:\n%s", text)
	}
	if !strings.HasSuffix(text, "rò rỉ.\n") {
		t.Errorf("text must end with clause 6 and one newline, ends with %q", text[len(text)-12:])
	}
}

func TestRenderNDA_CRLFAndTrailingSpaces_SameHash(t *testing.T) {
	win, lf := ndaJobEntity(), ndaJobEntity()
	lf.ID = win.ID
	win.NDAExtraTerms = "Không chia sẻ mã nguồn.  \r\nKhông đăng ảnh."
	lf.NDAExtraTerms = "Không chia sẻ mã nguồn.\nKhông đăng ảnh."
	_, hw := render(t, win)
	_, hl := render(t, lf)
	if !bytes.Equal(hw, hl) {
		t.Fatal("CRLF + trailing spaces and plain LF must hash the same")
	}
}

func TestRenderNDA_TitleChange_SameHash(t *testing.T) {
	j := ndaJobEntity()
	_, before := render(t, j)
	j.Title, j.Description, j.Summary = "Another title entirely", "Another description", "Another summary"
	if _, after := render(t, j); !bytes.Equal(before, after) {
		t.Fatal("title, description and summary are not part of the NDA text (Q3)")
	}
}

func TestRenderNDA_BindingTerms_ChangeHash(t *testing.T) {
	base := ndaJobEntity()
	_, h := render(t, base)
	for name, mutate := range map[string]func(*entity.Job){
		"job id":      func(j *entity.Job) { j.ID = uuid.New() },
		"penalty":     func(j *entity.Job) { j.NDAPenaltyVND = 6_000_000 },
		"extra terms": func(j *entity.Job) { j.NDAExtraTerms = "Điều khoản khác." },
	} {
		j := *base
		mutate(&j)
		if _, got := render(t, &j); bytes.Equal(got, h) {
			t.Errorf("changing %s must change the hash", name)
		}
	}
}

func TestCanonicalText_Cases(t *testing.T) {
	for in, want := range map[string]string{
		"a\r\nb":            "a\nb\n",
		"a\rb":              "a\nb\n",
		"a  \t\nb \t\n\n\n": "a\nb\n",
		"a\n\nb":            "a\n\nb\n",
		"":                  "\n",
		"x\n":               "x\n",
	} {
		if got := canonicalText(in); got != want {
			t.Errorf("canonicalText(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestFormatVND_Bounds(t *testing.T) {
	for in, want := range map[int64]string{
		0:             "0 đồng",
		999:           "999 đồng",
		1_000:         "1.000 đồng",
		100_000:       "100.000 đồng",
		5_000_000:     "5.000.000 đồng",
		2_000_000_000: "2.000.000.000 đồng",
	} {
		if got := formatVND(in); got != want {
			t.Errorf("formatVND(%d) = %q, want %q", in, got, want)
		}
	}
}
