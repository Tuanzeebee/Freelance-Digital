package usecase

import (
	"bytes"
	"context"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/pdfclient"
)

// previewFailures reads asset_preview_failures_total{strategy,code} from the process registry.
// Counters are global: tests compare before and after, never absolute values.
func previewFailures(t *testing.T, strategy, code string) float64 {
	t.Helper()
	var b bytes.Buffer
	metrics.Write(&b)
	prefix := `asset_preview_failures_total{strategy="` + strategy + `",code="` + code + `"} `
	for _, l := range strings.Split(b.String(), "\n") {
		if v, ok := strings.CutPrefix(l, prefix); ok {
			n, err := strconv.ParseFloat(v, 64)
			if err != nil {
				t.Fatal(err)
			}
			return n
		}
	}
	return 0
}

func TestPreviewJob_Fail_CountsStrategyAndCode(t *testing.T) {
	f := newPreviewJobFixture(t)
	corrupt, limit := previewFailures(t, "pdf", "PDF_CORRUPT"), previewFailures(t, "pdf", "PDF_LIMIT")
	_, p := f.pdfPreview(t, &fakePDF{err: pdfclient.ErrCorrupt}, pdfBody)
	if got, err := f.run(t, p, PreviewActionRender); err != nil || got.ErrorCode != entity.PreviewErrPDFCorrupt {
		t.Fatalf("%+v %v", got, err)
	}
	if d := previewFailures(t, "pdf", "PDF_CORRUPT") - corrupt; d != 1 {
		t.Fatalf("PDF_CORRUPT moved by %v, want 1", d)
	}
	if previewFailures(t, "pdf", "PDF_LIMIT") != limit {
		t.Fatal("another code moved")
	}
}

func TestPreviewJob_Fail_UnknownCode_CountedAsOther(t *testing.T) {
	for _, c := range []struct{ strategy, code, wantStrategy, wantCode string }{
		{"pdf", "PDF_LIMIT", "pdf", "PDF_LIMIT"},
		{"images", "MODERATION_REJECTED", "images", "MODERATION_REJECTED"},
		{"workflow", "WORKFLOW_INVALID", "workflow", "WORKFLOW_INVALID"},
		{"x", "<script>", "other", "other"},
		{"pdf", "", "pdf", "other"},
		{"images", "pdf_limit", "images", "other"},
	} {
		s, code := previewFailureLabels(c.strategy, c.code)
		if s != c.wantStrategy || code != c.wantCode {
			t.Errorf("(%q, %q) → (%q, %q), want (%q, %q)", c.strategy, c.code, s, code, c.wantStrategy, c.wantCode)
		}
	}
}

func TestPreviewJob_Fail_LostClaim_NotCounted(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, imageEntries(t, 1))
	p := f.preview(a, entity.PreviewImages, entity.PreviewRendering, "shots/00.png")
	before := previewFailures(t, "images", "INTERNAL")
	f.previews.mu.Lock()
	f.previews.byID[p.ID].Attempt = 2 // another worker claimed it
	f.previews.mu.Unlock()
	if err := f.job.fail(context.Background(), p, 1, entity.PreviewErrInternal, "lost"); err != nil {
		t.Fatal(err)
	}
	if got, _ := f.previews.Get(context.Background(), p.ID); got.Status == entity.PreviewFailed {
		t.Fatal("attempt fence did not hold")
	}
	if previewFailures(t, "images", "INTERNAL") != before {
		t.Fatal("a refused move was counted")
	}
}

func TestPreviewJob_ModerationRejectsAll_Counted(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.rendered(t, 1)
	before := previewFailures(t, "images", "MODERATION_REJECTED")
	if got := f.verdict(t, p, p.Pages[0], "nsfw"); got.ErrorCode != entity.PreviewErrModerationReject {
		t.Fatalf("%+v", got)
	}
	if d := previewFailures(t, "images", "MODERATION_REJECTED") - before; d != 1 {
		t.Fatalf("moved by %v, want 1", d)
	}
}

func TestPreviewJob_SweepExpiresSelection_Counted(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, imageEntries(t, 1))
	f.preview(a, entity.PreviewImages, entity.PreviewSelecting)
	before := previewFailures(t, "images", "SELECTION_EXPIRED")
	f.job.now = func() time.Time { return time.Now().Add(25 * time.Hour) }
	if _, err := f.job.Sweep(context.Background()); err != nil {
		t.Fatal(err)
	}
	if d := previewFailures(t, "images", "SELECTION_EXPIRED") - before; d != 1 {
		t.Fatalf("moved by %v, want 1", d)
	}
}
