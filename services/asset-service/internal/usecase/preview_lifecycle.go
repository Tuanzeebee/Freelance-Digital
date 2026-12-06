package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// TopicImageModeratedPreview: ai-service's verdict for a preview page (kind "preview").
const TopicImageModeratedPreview = "image.moderated.preview"

const (
	previewMaxAttempts    = 3
	previewSelectionTTL   = 24 * time.Hour
	previewViewsRetention = 90 * 24 * time.Hour // D-17 C-2
	previewSweepBatch     = 100
)

// PreviewKeyRevoker drops every page key of a preview (D-17 C-1); redisx.PreviewKeys.
type PreviewKeyRevoker interface {
	RevokeAll(ctx context.Context, previewID uuid.UUID) error
}

// HandleModerated applies image.moderated.preview. safe ⇒ approved, nsfw ⇒ rejected and its bytes
// deleted, anything else leaves the page pending for the sweep (fail-closed). When the last page
// is decided the preview becomes READY (≥ 1 approved) or FAILED: MODERATION_REJECTED. Verdicts for
// another attempt, or a preview no longer MODERATING, change nothing.
func (j *PreviewJob) HandleModerated(ctx context.Context, payload []byte) error {
	const op = "PreviewJob.HandleModerated"
	if !j.enabled {
		return nil
	}
	var evt struct {
		RefID    string `json:"ref_id"`
		ParentID string `json:"parent_id"`
		Verdict  string `json:"verdict"`
	}
	if err := json.Unmarshal(payload, &evt); err != nil {
		return fmt.Errorf("%s: %w: %w", op, queue.ErrPermanent, err)
	}
	pageID, err1 := uuid.Parse(evt.RefID)
	previewID, err2 := uuid.Parse(evt.ParentID)
	if err1 != nil || err2 != nil {
		return fmt.Errorf("%s: %w: bad ref_id/parent_id", op, queue.ErrPermanent)
	}
	status := map[string]string{"safe": entity.PageApproved, "nsfw": entity.PageRejected}[evt.Verdict]
	if status == "" {
		return nil
	}
	p, err := j.previews.Get(ctx, previewID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	var page *entity.PreviewPage
	for i := range p.Pages {
		if p.Pages[i].ID == pageID {
			page = &p.Pages[i]
		}
	}
	if page == nil {
		return nil // a page of an older attempt
	}
	rejected := false // set only when the repository applies the FAILED finish
	changed, err := j.previews.DecidePage(ctx, p.ID, p.Attempt, pageID, status, func(pages []entity.PreviewPage) repository.PreviewFinish {
		var approved []entity.PreviewPage
		for _, g := range pages {
			if g.Status == entity.PageApproved {
				approved = append(approved, g)
			}
		}
		if len(approved) == 0 {
			rejected = true
			return repository.PreviewFinish{To: entity.PreviewFailed, ErrorCode: entity.PreviewErrModerationReject}
		}
		return repository.PreviewFinish{To: entity.PreviewReady, OutputHash: previewHashPages(approved)}
	})
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if rejected {
		countPreviewFailure(p.Strategy, entity.PreviewErrModerationReject)
	}
	if changed && status == entity.PageRejected {
		j.deletePage(ctx, p.ID, p.Attempt, page.N)
	}
	if changed {
		j.autoPublish(ctx, p.ID)
	}
	return nil
}

// autoPublish publishes a READY preview the seller already confirmed in the upload form
// (auto_publish), with names labels, under the same rules as a manual publish: READY at its
// attempt, its current hash, the P1_RENDER receipt queued. Publishing spends the flag, so a later
// READY never undoes an unpublish. A failure is logged: the preview stays for the edit page.
func (j *PreviewJob) autoPublish(ctx context.Context, id uuid.UUID) {
	p, err := j.previews.Get(ctx, id)
	if err != nil || !p.AutoPublish || p.Published || p.Status != entity.PreviewReady {
		logErr("auto-publish preview: load", err)
		return
	}
	public, previewHash, err := publishPayload(p, entity.LabelsNames)
	if err != nil {
		logErr("auto-publish preview: payload", err)
		return
	}
	// ponytail: no killSite here: at READY no owner review session of this publication is open yet.
	_, err = j.previews.Publish(ctx, p.ID, p.Attempt, entity.LabelsNames, public, previewHash, previewEvent(PreviewActionReceipt, p))
	logErr("auto-publish preview", err)
}

func (j *PreviewJob) deletePage(ctx context.Context, previewID uuid.UUID, attempt, n int) {
	for _, size := range []string{"thumb", "lg"} {
		logErr("delete preview page", j.store.Delete(ctx, j.media, previewObject(previewID, attempt, fmt.Sprintf("%02d-%s.jpg", n, size))))
	}
}

// receipt issues the P1_RENDER receipt of what the seller published (spec §6), when evidence is on.
func (j *PreviewJob) receipt(ctx context.Context, p *entity.Preview) error {
	if j.Evidence == nil || !p.Published || p.Status != entity.PreviewReady || p.PreviewHash == "" {
		return nil
	}
	return j.Evidence.IssueRender(ctx, p)
}

// supersede fails every live preview of the parent once a new version of it (same owner) is
// sealed, and revokes their keys (D-17 C-4). Nothing re-renders.
func (j *PreviewJob) supersede(ctx context.Context, parentID, childID uuid.UUID) error {
	parent, err := j.assets.GetByID(ctx, parentID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	child, err := j.assets.GetByID(ctx, childID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if child.ParentAssetID == nil || *child.ParentAssetID != parent.ID || child.OwnerID != parent.OwnerID || child.OriginalKey == "" {
		log.Printf("preview supersede ignored: %s is not a sealed version of %s by the same owner", childID, parentID)
		return nil
	}
	list, err := j.previews.ListByAsset(ctx, parent.ID)
	if err != nil {
		return err
	}
	for _, p := range list {
		if p.Status == entity.PreviewFailed || p.Status == entity.PreviewDisabled {
			continue
		}
		ok, err := j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{p.Status}, Attempt: p.Attempt,
			To: entity.PreviewFailed, ErrorCode: entity.PreviewErrSuperseded, ErrorDetail: "version " + fmt.Sprint(child.Version)})
		if err != nil {
			return err
		}
		if !ok {
			return fmt.Errorf("preview %s changed meanwhile: retry", p.ID)
		}
		if j.Keys != nil {
			if err := j.Keys.RevokeAll(ctx, p.ID); err != nil {
				return err
			}
		}
		if p.Strategy == entity.PreviewSite && j.sites != nil { // its session labels stop at once
			if err := j.sites.DeletePrefix(ctx, j.siteBkt, siteLivePrefix(p.ID)); err != nil {
				return err
			}
		}
	}
	return nil
}

// Sweep re-asks moderation for pages waiting longer than RetryAfter, re-queues or fails stuck
// work, expires selections, deletes objects nobody may see any more and old view rows.
func (j *PreviewJob) Sweep(ctx context.Context) (int, error) {
	const op = "PreviewJob.Sweep"
	if !j.enabled {
		return 0, nil
	}
	now := j.now()
	done, err := j.previews.RequeuePages(ctx, now.Add(-j.RetryAfter), now, previewSweepBatch, func(pp repository.PendingPage) (repository.OutboxEvent, error) {
		url, err := j.store.PresignGetInternal(ctx, j.media, previewObject(pp.PreviewID, pp.Page.Attempt, fmt.Sprintf("%02d-thumb.jpg", pp.Page.N)), previewModerationTTL)
		if err != nil {
			return repository.OutboxEvent{}, err
		}
		return platformEvent(TopicImageModerate, map[string]any{
			"event_id": uuid.NewString(), "kind": "preview", "ref_id": pp.Page.ID, "parent_id": pp.PreviewID, "image_url": url, "occurred_at": now.UTC(),
		}), nil
	})
	if err != nil {
		return done, fmt.Errorf("%s: %w", op, err)
	}

	stuck, err := j.previews.Stale(ctx, []string{entity.PreviewScanning, entity.PreviewQueued, entity.PreviewRendering}, now.Add(-j.StuckAfter), previewSweepBatch)
	if err != nil {
		return done, fmt.Errorf("%s: %w", op, err)
	}
	for _, p := range stuck {
		if p.Attempt >= previewMaxAttempts {
			var moved bool
			moved, err = j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{p.Status}, Attempt: p.Attempt,
				To: entity.PreviewFailed, ErrorCode: entity.PreviewErrInternal, ErrorDetail: "stopped after 3 attempts"})
			if moved {
				countPreviewFailure(p.Strategy, entity.PreviewErrInternal)
			}
		} else {
			action := PreviewActionRender
			if p.Status == entity.PreviewScanning {
				action = PreviewActionScan
			}
			_, err = j.previews.Touch(ctx, p.ID, p.Status, p.Attempt, previewEvent(action, p))
		}
		if err != nil {
			return done, fmt.Errorf("%s: %w", op, err)
		}
		done++
	}

	expired, err := j.previews.Stale(ctx, []string{entity.PreviewSelecting}, now.Add(-previewSelectionTTL), previewSweepBatch)
	if err != nil {
		return done, fmt.Errorf("%s: %w", op, err)
	}
	for _, p := range expired {
		moved, err := j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{entity.PreviewSelecting}, Attempt: p.Attempt,
			To: entity.PreviewFailed, ErrorCode: entity.PreviewErrSelectionExpired})
		if err != nil {
			return done, fmt.Errorf("%s: %w", op, err)
		}
		if moved {
			countPreviewFailure(p.Strategy, entity.PreviewErrSelectionExpired)
		}
		done++
	}

	purges, err := j.previews.PurgeJobs(ctx, previewSweepBatch)
	if err != nil {
		return done, fmt.Errorf("%s: %w", op, err)
	}
	for _, pj := range purges {
		for attempt := pj.From; attempt <= pj.To; attempt++ {
			if err := j.purgeAttempt(ctx, pj.ID, attempt); err != nil {
				return done, fmt.Errorf("%s: %w", op, err)
			}
		}
		if pj.All && j.sites != nil { // a site's live markers go with its last attempt
			if err := j.sites.DeletePrefix(ctx, j.siteBkt, siteLivePrefix(pj.ID)); err != nil {
				return done, fmt.Errorf("%s: %w", op, err)
			}
		}
		if err := j.previews.MarkPurged(ctx, pj.ID, pj.To+1); err != nil {
			return done, fmt.Errorf("%s: %w", op, err)
		}
		done++
	}

	n, err := j.previews.DeleteViewsBefore(ctx, now.Add(-previewViewsRetention))
	if err != nil {
		return done, fmt.Errorf("%s: %w", op, err)
	}
	return done + int(n), nil
}

// purgeAttempt deletes every object an attempt can have written (keys are deterministic).
func (j *PreviewJob) purgeAttempt(ctx context.Context, previewID uuid.UUID, attempt int) error {
	for k := 0; k < entity.MaxPreviewCandidates; k++ {
		if err := j.store.Delete(ctx, j.media, previewObject(previewID, attempt, fmt.Sprintf("cand-%02d.jpg", k))); err != nil {
			return err
		}
	}
	for n := 1; n <= entity.MaxPreviewImages; n++ {
		for _, size := range []string{"thumb", "lg"} {
			if err := j.store.Delete(ctx, j.media, previewObject(previewID, attempt, fmt.Sprintf("%02d-%s.jpg", n, size))); err != nil {
				return err
			}
		}
	}
	if j.sites != nil {
		return j.sites.DeletePrefix(ctx, j.siteBkt, siteAttemptPrefix(previewID, attempt))
	}
	return nil
}
