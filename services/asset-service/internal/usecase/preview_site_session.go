package usecase

import (
	"context"
	"errors"
	"fmt"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/site"
)

const (
	siteSessionTTL        = 15 * time.Minute
	siteSessionDailyQuota = 30 // per signed-in viewer, D-23 R-3; owners and moderators reviewing are not counted
)

// ErrSiteQuota: the viewer opened 30 site sessions in the last 24 hours (429).
var ErrSiteQuota = errors.New("site session quota reached")

// WithSiteSessions adds what POST .../site-session needs: the site bucket (live markers), the label
// key shared with preview-gateway only, and the session URL template ("https://*.provaspace.me/",
// the star replaced by the label).
func (u *PreviewUsecase) WithSiteSessions(store SiteStore, bucket string, key []byte, urlTemplate string) *PreviewUsecase {
	u.siteStore, u.siteBkt, u.siteKey, u.siteURL = store, bucket, key, urlTemplate
	return u
}

// killSite deletes every live marker of a site preview: labels issued for it stop at once. Labels
// carry the publication, and markers are written again by the next session.
func (u *PreviewUsecase) killSite(ctx context.Context, p *entity.Preview) error {
	if p.Strategy != entity.PreviewSite || u.siteStore == nil {
		return nil
	}
	return u.siteStore.DeletePrefix(ctx, u.siteBkt, siteLivePrefix(p.ID))
}

// SiteSession opens a 15-minute session on a site preview for a signed-in viewer (PE-2 Part B): a
// URL whose first DNS label names the preview, its publication and the expiry, signed with the key
// preview-gateway checks. Buyers get published sites (30 sessions a day); the owner and moderators
// also get READY ones they review. Every request is logged with its outcome, never an IP.
func (u *PreviewUsecase) SiteSession(ctx context.Context, viewer uuid.UUID, moderator bool, assetID, previewID uuid.UUID) (string, time.Time, error) {
	const op = "PreviewUsecase.SiteSession"
	if !u.enabled || u.siteStore == nil {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, repository.ErrNotFound)
	}
	a, private, err := u.access(ctx, &viewer, moderator, assetID)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, err)
	}
	p, err := u.previews.Get(ctx, previewID)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, err)
	}
	if p.AssetID != a.ID || p.ContentHash != a.ContentHash || p.Strategy != entity.PreviewSite || p.Status != entity.PreviewReady {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, repository.ErrNotFound)
	}
	if u.off(entity.PreviewSite) {
		logErr("site view", u.previews.AddSiteView(ctx, p.ID, viewer, "refused_flag"))
		return "", time.Time{}, fmt.Errorf("%s: %w: site previews are off", op, repository.ErrNotFound)
	}
	if !private && !p.Published {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, repository.ErrNotFound)
	}
	if !private {
		n, err := u.previews.CountSiteSessions(ctx, viewer, u.now().Add(-24*time.Hour))
		if err != nil {
			return "", time.Time{}, fmt.Errorf("%s: %w", op, err)
		}
		if n >= siteSessionDailyQuota {
			logErr("site view", u.previews.AddSiteView(ctx, p.ID, viewer, "refused_quota"))
			return "", time.Time{}, fmt.Errorf("%s: %w", op, ErrSiteQuota)
		}
	}
	// the marker says which attempt this publication serves; then the preview is read again, so a
	// publish, unpublish or disable that ran meanwhile never leaves a live label or marker behind
	marker := siteLivePrefix(p.ID) + strconv.Itoa(p.Publication)
	if err := u.siteStore.Put(ctx, u.siteBkt, marker, strings.NewReader(strconv.Itoa(p.Attempt))); err != nil {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, err)
	}
	again, err := u.previews.Get(ctx, p.ID)
	if err != nil || again.Publication != p.Publication || again.Attempt != p.Attempt || again.Status != entity.PreviewReady ||
		(!private && !again.Published) {
		if derr := u.siteStore.Delete(ctx, u.siteBkt, marker); derr != nil {
			log.Printf("site session %s: stale marker %s not removed: %v", p.ID, marker, derr)
		}
		return "", time.Time{}, fmt.Errorf("%s: %w: preview changed", op, repository.ErrNotFound)
	}
	if err := u.previews.AddSiteView(ctx, p.ID, viewer, "opened"); err != nil {
		return "", time.Time{}, fmt.Errorf("%s: %w", op, err)
	}
	exp := u.now().Add(siteSessionTTL).Truncate(time.Second)
	label := site.NewLabel(u.siteKey, p.ID, uint32(p.Publication), exp) // #nosec G115 -- publication counts publishes, never negative
	return strings.Replace(u.siteURL, "*", label, 1), exp, nil
}
