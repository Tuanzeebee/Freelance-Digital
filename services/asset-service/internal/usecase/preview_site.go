package usecase

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"slices"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/site"
)

// SiteStore is the private asset-previews bucket as previews use it (storage.MinIO).
type SiteStore interface {
	Put(ctx context.Context, bucket, key string, r io.Reader) error
	Delete(ctx context.Context, bucket, key string) error
	DeletePrefix(ctx context.Context, bucket, prefix string) error
}

// maxDroppedListed: the manifest names at most this many dropped files; Skipped counts them all.
const maxDroppedListed = 200

// SiteManifest is what the seller reviews of a packaged site (kept in `graph`, exact bytes): the
// shipped files with the bytes served, and the files left out with why.
type SiteManifest struct {
	Root    string     `json:"root"`
	Files   []SiteFile `json:"files"`
	Dropped []SiteDrop `json:"dropped"`
}

// SiteFile is one shipped file: path under the root, size and sha256 of the bytes served, type.
type SiteFile struct {
	Path   string `json:"path"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
	Type   string `json:"type"`
}

// SiteDrop is one file under the root that is not shipped.
type SiteDrop struct {
	Path   string `json:"path"`
	Reason string `json:"reason"`
}

// Object layout in the site bucket: files of an attempt under site/<id>/<attempt>/f/, live markers
// under site/<id>/live/<publication> (B3). The gateway reads both, nothing else.
func siteAttemptPrefix(id uuid.UUID, attempt int) string {
	return fmt.Sprintf("site/%s/%d/", id, attempt)
}

func siteFileKey(id uuid.UUID, attempt int, rel string) string {
	return siteAttemptPrefix(id, attempt) + "f/" + rel
}

func siteLivePrefix(id uuid.UUID) string { return fmt.Sprintf("site/%s/live/", id) }

// WithSite sets the site bucket and PREVIEW_SITE_ENABLED. Off: a queued site preview fails
// RENDERER_OFF; the sweep still deletes site objects.
func (j *PreviewJob) WithSite(store SiteStore, bucket string, enabled bool) *PreviewJob {
	j.sites, j.siteBkt, j.siteOn = store, bucket, enabled
	if j.SiteMaxFiles == 0 {
		j.SiteMaxFiles, j.SiteMaxBytes = site.MaxFiles, site.MaxBytes
	}
	return j
}

// renderSite packages the chosen directory of the sealed bundle (PE-2 Part B, ADR-065). Nothing is
// executed: allowlisted files are copied to the site bucket with their sourceMappingURL lines
// removed, each one scanned by ClamAV; hidden files, keys, source maps and other types are left out
// and reported. The manifest the seller reviews lists every shipped file by the bytes served.
func (j *PreviewJob) renderSite(ctx context.Context, p *entity.Preview, attempt int) error {
	if !j.siteOn || j.sites == nil {
		return j.fail(ctx, p, attempt, entity.PreviewErrRendererOff, "")
	}
	m := SiteManifest{Root: p.SiteRoot, Files: []SiteFile{}, Dropped: []SiteDrop{}}
	skipped := map[string]int{}
	drop := func(rel, why string) {
		skipped[why]++
		if len(m.Dropped) < maxDroppedListed {
			m.Dropped = append(m.Dropped, SiteDrop{Path: rel, Reason: why})
		}
	}
	var total int64
	code := ""
	done, err := j.withBundle(ctx, p, attempt, func(order []string, byName map[string]*zip.File) error {
		for _, name := range order {
			rel, ok := site.Under(p.SiteRoot, name)
			if !ok {
				continue
			}
			if why := site.Drop(rel); why != "" {
				drop(rel, why)
				continue
			}
			if len(m.Files) == j.SiteMaxFiles {
				code = entity.PreviewErrSiteLimit
				return nil
			}
			b, err := readMember(byName[name], site.MaxFileBytes)
			if errors.Is(err, errTooBig) {
				drop(rel, "too_large")
				continue
			}
			if err != nil {
				return err
			}
			if site.NeedsStrip(rel) {
				b = site.StripSourceMaps(b)
			}
			if total += int64(len(b)); total > j.SiteMaxBytes {
				code = entity.PreviewErrSiteLimit
				return nil
			}
			res, err := j.worker.scanner.Scan(ctx, bytes.NewReader(b))
			if errors.Is(err, filescan.ErrSizeLimit) {
				drop(rel, "too_large")
				continue
			}
			if err != nil {
				metrics.ScanErrors.Inc()
				return err
			}
			if res.Infected {
				metrics.Infected.Inc()
				log.Printf("SECURITY: scanner finding %q in site preview %s file %q (asset %s)", res.Signature, p.ID, rel, p.AssetID)
				code = entity.PreviewErrSiteInfected
				return nil
			}
			if err := j.sites.Put(ctx, j.siteBkt, siteFileKey(p.ID, attempt, rel), bytes.NewReader(b)); err != nil {
				return err
			}
			typ, _ := site.ContentType(rel)
			m.Files = append(m.Files, SiteFile{Path: rel, Size: int64(len(b)), SHA256: sha256Hex(b), Type: typ})
		}
		return nil
	})
	if err != nil {
		j.lostClaim(ctx, p.ID, attempt) // nothing half-packaged stays behind; the message is retried
		return err
	}
	if done {
		return nil
	}
	if code == "" && !slices.ContainsFunc(m.Files, func(f SiteFile) bool { return f.Path == "index.html" }) {
		code = entity.PreviewErrSiteEmpty
	}
	if code != "" {
		j.lostClaim(ctx, p.ID, attempt)
		return j.fail(ctx, p, attempt, code, "")
	}
	b, err := json.Marshal(m)
	if err != nil {
		return err
	}
	log.Printf("preview %s: site packaged root=%q files=%d bytes=%d dropped=%v", p.ID, p.SiteRoot, len(m.Files), total, skipped)
	moved, err := j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{entity.PreviewRendering}, Attempt: attempt,
		To: entity.PreviewReady, Graph: b, OutputHash: previewHashGraph(b), Skipped: skipped})
	if err == nil && !moved {
		j.lostClaim(ctx, p.ID, attempt)
	}
	if moved {
		j.autoPublish(ctx, p.ID)
	}
	return err
}
