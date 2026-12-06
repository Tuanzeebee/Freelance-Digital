package usecase

import (
	"context"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// autoOn sets the seller's standing publish confirmation (upload form) on a stored preview.
func (f *previewJobFixture) autoOn(p *entity.Preview) {
	f.previews.mu.Lock()
	defer f.previews.mu.Unlock()
	f.previews.byID[p.ID].AutoPublish = true
}

// receipts counts the P1_RENDER receipt jobs queued for a preview.
func (f *previewJobFixture) receipts(id uuid.UUID) int {
	n := 0
	for _, e := range f.previews.events {
		if e.RoutingKey != TopicAssetPreview {
			continue
		}
		if m, ok := e.Payload.(map[string]any); ok && m["action"] == PreviewActionReceipt && m["preview_id"] == id.String() {
			n++
		}
	}
	return n
}

func TestAutoPublish_Workflow_PublishedWhenReady_WithReceipt(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, [][2]string{{"flow.json", string(secretWorkflow())}})
	p := f.preview(a, entity.PreviewWorkflow, entity.PreviewQueued, "flow.json")
	f.autoOn(p)
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewReady || !got.Published || got.Labels != entity.LabelsNames {
		t.Fatalf("%+v %v", got, err)
	}
	if got.PreviewHash != previewHashGraph(got.PublicGraph) || len(got.PublicGraph) == 0 {
		t.Fatalf("published graph %q hash %s", got.PublicGraph, got.PreviewHash)
	}
	if got.AutoPublish {
		t.Fatal("the confirmation must be spent by the publish")
	}
	if f.receipts(p.ID) != 1 {
		t.Fatalf("receipts %d", f.receipts(p.ID))
	}
}

func TestAutoPublish_Off_StaysForReview(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, [][2]string{{"flow.json", string(secretWorkflow())}})
	got, err := f.run(t, f.preview(a, entity.PreviewWorkflow, entity.PreviewQueued, "flow.json"), PreviewActionRender)
	if err != nil || got.Status != entity.PreviewReady || got.Published || f.receipts(got.ID) != 0 {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestAutoPublish_Pages_PublishedWhenTheLastVerdictLands(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.rendered(t, 2)
	f.autoOn(p)
	if got := f.verdict(t, p, p.Pages[0], "nsfw"); got.Published {
		t.Fatal("published with a page still pending")
	}
	got := f.verdict(t, p, p.Pages[1], "safe")
	var approved []entity.PreviewPage
	for _, g := range got.Pages {
		if g.Status == entity.PageApproved {
			approved = append(approved, g)
		}
	}
	if got.Status != entity.PreviewReady || !got.Published || got.PreviewHash != previewHashPages(approved) || len(approved) != 1 {
		t.Fatalf("%+v", got)
	}
	if f.receipts(p.ID) != 1 {
		t.Fatalf("receipts %d", f.receipts(p.ID))
	}
}

func TestAutoPublish_Pages_AllRejected_NothingPublished(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.rendered(t, 1)
	f.autoOn(p)
	got := f.verdict(t, p, p.Pages[0], "nsfw")
	if got.Status != entity.PreviewFailed || got.Published {
		t.Fatalf("%+v", got)
	}
}

func TestAutoPublish_Site_PublishedWhenPackaged(t *testing.T) {
	f := newPreviewJobFixture(t)
	_, p := f.sitePreview(t, siteBundle(), "dist/")
	f.autoOn(p)
	got, err := f.run(t, p, PreviewActionRender)
	if err != nil || got.Status != entity.PreviewReady || !got.Published || got.PreviewHash != previewHashGraph(got.Graph) || got.Publication != 1 {
		t.Fatalf("%+v %v", got, err)
	}
}

func TestAutoPublish_OnlyOnce_AManualUnpublishSticks(t *testing.T) {
	f := newPreviewJobFixture(t)
	a := f.sealedBundle(t, [][2]string{{"flow.json", string(secretWorkflow())}})
	p := f.preview(a, entity.PreviewWorkflow, entity.PreviewQueued, "flow.json")
	f.autoOn(p)
	if got, err := f.run(t, p, PreviewActionRender); err != nil || !got.Published {
		t.Fatalf("%+v %v", got, err)
	}
	if _, err := f.previews.Unpublish(context.Background(), p.ID); err != nil {
		t.Fatal(err)
	}
	f.job.autoPublish(context.Background(), p.ID) // a later READY (re-render, redelivery) must not undo the seller's choice
	if got, _ := f.previews.Get(context.Background(), p.ID); got.Published {
		t.Fatal("published again after the seller hid it")
	}
}

func TestAutoPublish_ManualPublishSpendsTheFlag(t *testing.T) {
	f := newPreviewFixture(t, true)
	p := f.create(t, entity.PreviewImages, "")
	f.previews.mu.Lock()
	f.previews.byID[p.ID].AutoPublish = true
	f.previews.byID[p.ID].Status = entity.PreviewReady
	f.previews.mu.Unlock()
	if _, err := f.previews.Publish(context.Background(), p.ID, p.Attempt, entity.LabelsNames, nil, "h"); err != nil {
		t.Fatal(err)
	}
	if got, _ := f.previews.Get(context.Background(), p.ID); got.AutoPublish {
		t.Fatal("a publish must clear auto_publish")
	}
}

func TestCreate_AutoPublish_Stored(t *testing.T) {
	f := newPreviewFixture(t, true)
	p, err := f.uc.Create(context.Background(), f.owner, f.asset.ID, entity.PreviewImages, "", true)
	if err != nil || !p.AutoPublish {
		t.Fatalf("%+v %v", p, err)
	}
	if got, _ := f.previews.Get(context.Background(), p.ID); !got.AutoPublish {
		t.Fatal("not stored")
	}
}
