package usecase

import (
	"encoding/hex"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// ADR-014 template-mode NDAs: render, golden hashes, article validation.

// templateGoldenHash pins the text of each template rendered with its default articles for
// the job below. Signatures store only the hash: a wording change is a new template code.
var templateGoldenHash = map[string]string{
	"general-v2":  "99c9690c4885b044e242b200325e3d93a1bb355e810e4c51d1cf2066f1b9a857",
	"software-v1": "85ba371661f73f884eccff4d81fc0d190f16dd7adcbf13fe86743f5543546cae",
	"game-v1":     "8560f62f8ed89dbcfba4b4b03c1d3a27e297a4d008d63d0b574682001037ec0e",
	"uiux-v1":     "302a541a4a4dc5242b70aeb12378a8ec4340359f43879b86cdcbb151779b41b8",
}

func templateJob(code string) *entity.Job {
	t, _ := ndaTemplateByCode(code)
	return &entity.Job{ID: uuid.MustParse("11111111-2222-3333-4444-555555555555"), Visibility: "nda",
		NDAMode: ndaModeTemplate, NDATemplate: code, NDAPenaltyVND: 5_000_000, NDAArticles: t.Articles}
}

func TestRenderNDA_EachV2Template_Golden(t *testing.T) {
	for _, tpl := range NDATemplates() {
		text, hash := render(t, templateJob(tpl.Code))
		if got := hex.EncodeToString(hash); got != templateGoldenHash[tpl.Code] {
			t.Errorf("%s text changed — do not edit a published template; add a new code instead\nhash = %s, pinned %q\ntext:\n%s",
				tpl.Code, got, templateGoldenHash[tpl.Code], text)
		}
	}
}

func TestRenderNDA_V2_DemoLabelJobIDPenaltyAndNumberedArticles(t *testing.T) {
	text, _ := render(t, templateJob("software-v1"))
	for _, want := range []string{
		"BẢN DEMO: chưa được luật sư xem, không dùng cho giao dịch thật.",
		"Job: 11111111-2222-3333-4444-555555555555 trên Prova.",
		"Bên A (bên tiết lộ)", "Bên B (bên nhận)",
		"Điều 1. Thông tin mật",
		"chịu phạt vi phạm 5.000.000 đồng",
		"Prova lưu mã SHA-256",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("text lacks %q:\n%s", want, text)
		}
	}
	if strings.Contains(text, penaltyToken) {
		t.Errorf("penalty token left in the text")
	}
}

func TestNDATemplates_AllHaveLockedPenaltyAndProvaLog(t *testing.T) {
	tpls := NDATemplates()
	if len(tpls) != 4 || tpls[0].Code != "general-v2" {
		t.Fatalf("templates = %v", tpls)
	}
	for _, tpl := range tpls {
		var penalty, log bool
		for _, a := range tpl.Articles {
			if a.Locked && strings.Contains(a.Body, penaltyToken) {
				penalty = true
			}
			if a.Locked && strings.Contains(a.Body, "Prova ghi lại") {
				log = true
			}
			if !a.Locked && strings.Contains(a.Body, penaltyToken) {
				t.Errorf("%s: an editable article holds the penalty token", tpl.Code)
			}
		}
		if !penalty || !log || len(tpl.Articles) > maxNDAArticles {
			t.Errorf("%s: locked penalty %v, locked Prova log %v, %d articles", tpl.Code, penalty, log, len(tpl.Articles))
		}
		if _, hash := render(t, templateJob(tpl.Code)); len(hash) != 32 {
			t.Errorf("%s: no hash", tpl.Code)
		}
	}
}

// NDATemplates hands out copies: a caller editing them cannot change the served templates.
func TestNDATemplates_ReturnsCopies(t *testing.T) {
	NDATemplates()[0].Articles[0].Body = "edited"
	if NDATemplates()[0].Articles[0].Body == "edited" {
		t.Fatal("NDATemplates returned the shared slice")
	}
}

func TestRenderNDA_EditedArticle_ChangesHash_CRLFDoesNot(t *testing.T) {
	base := templateJob("general-v2")
	_, h0 := render(t, base)

	edited := templateJob("general-v2")
	edited.NDAArticles = append([]entity.NDAArticle(nil), edited.NDAArticles...)
	edited.NDAArticles[0].Body += " Kể cả mã nguồn."
	if _, h := render(t, edited); hex.EncodeToString(h) == hex.EncodeToString(h0) {
		t.Fatal("editing an article did not change the hash")
	}

	crlf := templateJob("general-v2")
	crlf.NDAArticles = append([]entity.NDAArticle(nil), crlf.NDAArticles...)
	crlf.NDAArticles[0].Body = strings.ReplaceAll(crlf.NDAArticles[0].Body, ", ", ",\r\n") + "   "
	lf := templateJob("general-v2")
	lf.NDAArticles = append([]entity.NDAArticle(nil), lf.NDAArticles...)
	lf.NDAArticles[0].Body = strings.ReplaceAll(lf.NDAArticles[0].Body, ", ", ",\n")
	_, hc := render(t, crlf)
	_, hl := render(t, lf)
	if hex.EncodeToString(hc) != hex.EncodeToString(hl) {
		t.Fatal("CRLF and trailing blanks changed the hash")
	}
}

func TestRenderNDA_FileModeAndUnknownTemplate_Error(t *testing.T) {
	if _, _, err := RenderNDA(&entity.Job{NDAMode: ndaModeFile}); err == nil {
		t.Error("a file-mode NDA rendered text")
	}
	if _, _, err := RenderNDA(&entity.Job{NDAMode: ndaModeTemplate, NDATemplate: "nope"}); err == nil {
		t.Error("an unknown template rendered")
	}
}

// templateInput is a publishable nda job in template mode with the template's own articles.
func templateInput(code string) JobInput {
	tpl, _ := ndaTemplateByCode(code)
	in := validInput("tpl")
	in.Visibility, in.Summary, in.NDAPenaltyVND = visNDA, "Ứng dụng giao hàng", 5_000_000
	in.NDAMode, in.NDATemplate = ndaModeTemplate, code
	in.NDAArticles = append([]entity.NDAArticle(nil), tpl.Articles...)
	return in
}

func fieldsOrNone(t *testing.T, err error) map[string]string {
	t.Helper()
	var ve *ValidationError
	if err == nil {
		return map[string]string{}
	}
	if !errors.As(err, &ve) {
		t.Fatalf("err = %v, want a ValidationError", err)
	}
	return ve.Fields
}

func TestValidate_TemplateMode_DefaultArticlesPublish(t *testing.T) {
	if err := ValidatePublish(templateInput("uiux-v1"), time.Now()); err != nil {
		t.Fatalf("ValidatePublish = %v", err)
	}
}

func TestValidate_NDAArticles_Rules(t *testing.T) {
	cases := map[string]struct {
		edit  func(*JobInput)
		draft bool
		field string
	}{
		"locked edited": {func(in *JobInput) {
			for i := range in.NDAArticles {
				if in.NDAArticles[i].Locked {
					in.NDAArticles[i].Body = strings.Replace(in.NDAArticles[i].Body, penaltyToken, "1 đồng", 1)
					return
				}
			}
		}, true, "nda_articles[5]"},
		"locked removed": {func(in *JobInput) { in.NDAArticles = in.NDAArticles[:5] }, false, "nda_articles"},
		"locked twice":   {func(in *JobInput) { in.NDAArticles = append(in.NDAArticles, in.NDAArticles[5]) }, false, "nda_articles"},
		"too many": {func(in *JobInput) {
			for len(in.NDAArticles) <= maxNDAArticles {
				in.NDAArticles = append(in.NDAArticles, entity.NDAArticle{Title: "Thêm", Body: "Nội dung."})
			}
		}, true, "nda_articles"},
		"Cf in body":       {func(in *JobInput) { in.NDAArticles[0].Body += "\u202e" }, true, "nda_articles[0].body"},
		"title too long":   {func(in *JobInput) { in.NDAArticles[1].Title = strings.Repeat("a", maxArticleTitle+1) }, true, "nda_articles[1].title"},
		"body too long":    {func(in *JobInput) { in.NDAArticles[1].Body = strings.Repeat("a", maxArticleBody+1) }, true, "nda_articles[1].body"},
		"empty body":       {func(in *JobInput) { in.NDAArticles[2].Body = "  " }, false, "nda_articles[2]"},
		"unknown template": {func(in *JobInput) { in.NDATemplate = "legal-v9" }, true, "nda_template"},
		"unknown mode":     {func(in *JobInput) { in.NDAMode = "docx" }, true, "nda_mode"},
		"no penalty":       {func(in *JobInput) { in.NDAPenaltyVND = 0 }, false, "nda_penalty_vnd"},
	}
	for name, c := range cases {
		in := templateInput("general-v2")
		c.edit(&in)
		err := ValidatePublish(in, time.Now())
		if c.draft {
			err = ValidateDraft(in)
		}
		if _, ok := fieldsOrNone(t, err)[c.field]; !ok {
			t.Errorf("%s: fields = %v, want %q", name, fieldsOrNone(t, err), c.field)
		}
	}
}

// A draft may be saved before the client picked a template's articles, and an editable
// article may be added, removed or reordered freely.
func TestValidate_NDAArticles_DraftAndFreeEdits(t *testing.T) {
	in := templateInput("game-v1")
	in.NDAArticles = nil
	if err := ValidateDraft(in); err != nil {
		t.Errorf("draft without articles = %v", err)
	}
	in = templateInput("game-v1")
	in.NDAArticles[0], in.NDAArticles[1] = in.NDAArticles[1], in.NDAArticles[0]
	in.NDAArticles = append(in.NDAArticles, entity.NDAArticle{Title: "Bổ sung", Body: "Không chia sẻ build qua Discord."})
	if err := ValidatePublish(in, time.Now()); err != nil {
		t.Errorf("reordered + added = %v", err)
	}
}

func TestValidate_FileMode_NeedsFileNotPenalty(t *testing.T) {
	in := validInput("file")
	in.Visibility, in.Summary, in.NDAMode = visNDA, "Ứng dụng", ndaModeFile
	if _, ok := fieldsOrNone(t, ValidatePublish(in, time.Now()))["nda_file_id"]; !ok {
		t.Error("file mode without a file published")
	}
	id := uuid.New()
	in.NDAFileID = &id
	if err := ValidatePublish(in, time.Now()); err != nil {
		t.Errorf("file mode with a file and no penalty = %v", err)
	}
}

// tidy keeps only what the mode uses, so a stale field from another mode never reaches the hash.
func TestTidy_KeepsOnlyTheModesFields(t *testing.T) {
	id := uuid.New()
	in := templateInput("general-v2")
	in.NDAExtraTerms, in.NDAFileID = "old P0 terms", &id
	got := tidy(in)
	if got.NDAExtraTerms != "" || got.NDAFileID != nil || len(got.NDAArticles) == 0 {
		t.Errorf("template mode kept %q / %v", got.NDAExtraTerms, got.NDAFileID)
	}
	in.NDAMode = ndaModeFile
	got = tidy(in)
	if got.NDAPenaltyVND != 0 || got.NDAArticles != nil || got.NDATemplate != "" || got.NDAFileID == nil {
		t.Errorf("file mode = %+v", got)
	}
	in.Visibility = visPublic
	got = tidy(in)
	if got.NDAMode != "" || got.NDAFileID != nil || got.NDAPenaltyVND != 0 {
		t.Errorf("public job kept NDA fields: %+v", got)
	}
}
