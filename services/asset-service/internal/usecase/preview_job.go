package usecase

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"path"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	imaging "github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/officeclient"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/officedoc"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/pdfclient"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// previewModerationTTL: how long ai-service may fetch a page thumbnail for moderation.
const previewModerationTTL = time.Hour

// PreviewJob is the asset-worker side of previews (PE-1 Part C): candidate scan, render,
// moderation results, the publish receipt, supersede and the sweep. Every write is a
// compare-and-set on the attempt this job claimed, so a stale or re-queued job writes nothing.
type PreviewJob struct {
	worker   *WorkerUsecase // decrypts sealed originals (withOriginal) with its limits
	assets   repository.AssetRepository
	previews repository.PreviewRepository
	store    ObjectStore
	media    string // asset-media bucket
	enabled  bool
	now      func() time.Time

	// Evidence signs the P1_RENDER receipt at publish (nil = EVIDENCE_ENABLED off).
	Evidence *EvidenceUsecase
	// Keys revokes page keys when a preview is superseded (nil in tests that do not care).
	Keys PreviewKeyRevoker
	// RetryAfter: a page waiting this long for its verdict is sent to moderation again.
	RetryAfter time.Duration
	// StuckAfter: a scan or render not finished after this is queued again (3 attempts at most).
	StuckAfter time.Duration

	pdf   PDFRenderer // WithPDF (Part D)
	pdfOn bool

	office   OfficeRenderer // WithOffice (PE-2)
	officeOn bool

	sites   SiteStore // WithSite (PE-2 Part B)
	siteBkt string
	siteOn  bool
	// SiteMaxFiles and SiteMaxBytes cap a packaged site (site.MaxFiles, site.MaxBytes; tests lower them).
	SiteMaxFiles int
	SiteMaxBytes int64
}

// OfficeRenderer is office-renderer as asset-worker sees it (officeclient.Client).
type OfficeRenderer interface {
	Convert(ctx context.Context, typ string, file []byte) (*officeclient.Result, error)
}

// WithOffice sets the renderer and PREVIEW_OFFICE_ENABLED. Off (or PDF previews off): a queued
// office preview fails RENDERER_OFF.
func (j *PreviewJob) WithOffice(r OfficeRenderer, enabled bool) *PreviewJob {
	j.office, j.officeOn = r, enabled
	return j
}

// PDFRenderer is pdf-renderer as asset-worker sees it (pdfclient.Client).
type PDFRenderer interface {
	Render(ctx context.Context, pdf []byte, pages int) (*pdfclient.Result, error)
}

// WithPDF sets the renderer and PREVIEW_PDF_ENABLED. Off: a queued pdf preview fails RENDERER_OFF.
func (j *PreviewJob) WithPDF(r PDFRenderer, enabled bool) *PreviewJob {
	j.pdf, j.pdfOn = r, enabled
	return j
}

// NewPreviewJob constructs a PreviewJob; with enabled false every message is acked unread.
func NewPreviewJob(w *WorkerUsecase, assets repository.AssetRepository, previews repository.PreviewRepository, store ObjectStore, mediaBucket string, enabled bool) *PreviewJob {
	return &PreviewJob{worker: w, assets: assets, previews: previews, store: store, media: mediaBucket, enabled: enabled, now: time.Now,
		RetryAfter: 5 * time.Minute, StuckAfter: 15 * time.Minute}
}

func previewObject(previewID uuid.UUID, attempt int, name string) string {
	return fmt.Sprintf("previews/%s/%d/%s", previewID, attempt, name)
}

func previewLabel(assetID uuid.UUID) string { return "PROVA PREVIEW · " + assetID.String()[:8] }

func sha256Hex(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

// previewHashGraph is spec §6's preview_hash of a workflow: the exact graph bytes.
func previewHashGraph(graph []byte) string {
	h := sha256.New()
	h.Write([]byte("prova-preview-v1\x00"))
	h.Write(graph)
	return hex.EncodeToString(h.Sum(nil))
}

// previewHashPages is spec §6's preview_hash of images: uint32be(n) ‖ thumb ‖ lg per page, in n order.
func previewHashPages(pages []entity.PreviewPage) string {
	h := sha256.New()
	h.Write([]byte("prova-preview-v1\x00"))
	sorted := slices.Clone(pages)
	slices.SortFunc(sorted, func(a, b entity.PreviewPage) int { return a.N - b.N })
	for _, g := range sorted {
		var n [4]byte
		binary.BigEndian.PutUint32(n[:], uint32(g.N)) // #nosec G115 -- page numbers are 1..12, set by the worker
		h.Write(n[:])
		for _, x := range []string{g.ThumbSHA256, g.LgSHA256} {
			b, _ := hex.DecodeString(x)
			h.Write(b)
		}
	}
	return hex.EncodeToString(h.Sum(nil))
}

type previewMessage struct {
	PreviewID string `json:"preview_id"`
	AssetID   string `json:"asset_id"`
	ChildID   string `json:"child_id"`
	Action    string `json:"action"`
}

// Handle runs one asset.preview message. Missing previews, stale actions and lost claims are
// acked; infrastructure errors are returned (retry); content problems end the preview FAILED.
func (j *PreviewJob) Handle(ctx context.Context, payload []byte) error {
	const op = "PreviewJob.Handle"
	if !j.enabled {
		return nil
	}
	var m previewMessage
	if err := json.Unmarshal(payload, &m); err != nil {
		return fmt.Errorf("%s: %w: %w", op, queue.ErrPermanent, err)
	}
	if m.Action == PreviewActionSupersede {
		parent, err1 := uuid.Parse(m.AssetID)
		child, err2 := uuid.Parse(m.ChildID)
		if err1 != nil || err2 != nil {
			return fmt.Errorf("%s: %w: asset_id/child_id", op, queue.ErrPermanent)
		}
		if err := j.supersede(ctx, parent, child); err != nil {
			return fmt.Errorf("%s: %w", op, err)
		}
		return nil
	}
	id, err := uuid.Parse(m.PreviewID)
	if err != nil {
		return fmt.Errorf("%s: %w: preview_id", op, queue.ErrPermanent)
	}
	p, err := j.previews.Get(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	switch m.Action {
	case PreviewActionScan:
		err = j.scan(ctx, p)
	case PreviewActionRender:
		err = j.render(ctx, p)
	case PreviewActionReceipt:
		err = j.receipt(ctx, p)
	default:
		return fmt.Errorf("%s: %w: action %q", op, queue.ErrPermanent, m.Action)
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}

// claim moves p from one of from to the working state with the next attempt; false when another
// worker or a seller/moderator action got there first.
func (j *PreviewJob) claim(ctx context.Context, p *entity.Preview, from []string, working string) (int, bool, error) {
	if !slices.Contains(from, p.Status) {
		return 0, false, nil
	}
	ok, err := j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: from, Attempt: p.Attempt, To: working, NextAttempt: true})
	return p.Attempt + 1, ok, err
}

// fail ends the claimed attempt with a code; a lost CAS means someone else decided first.
// previewFailureCodes is the closed set a failure is counted under; anything else is "other",
// so a metric label never carries an untrusted or unbounded string.
var previewFailureCodes = map[string]bool{
	entity.PreviewErrNotPreviewable: true, entity.PreviewErrSelectionInvalid: true, entity.PreviewErrSelectionExpired: true,
	entity.PreviewErrHashMismatch: true, entity.PreviewErrNoUsableImage: true, entity.PreviewErrImageTooLarge: true,
	entity.PreviewErrWorkflowInvalid: true, entity.PreviewErrWorkflowTooLarge: true, entity.PreviewErrModerationReject: true,
	entity.PreviewErrInternal: true, entity.PreviewErrPDFEncrypted: true, entity.PreviewErrPDFCorrupt: true,
	entity.PreviewErrPDFLimit: true, entity.PreviewErrRendererOff: true,
	entity.PreviewErrOfficeCorrupt: true, entity.PreviewErrOfficeEncrypted: true, entity.PreviewErrOfficeLimit: true,
	entity.PreviewErrSiteLimit: true, entity.PreviewErrSiteEmpty: true, entity.PreviewErrSiteInfected: true,
}

func previewFailureLabels(strategy, code string) (string, string) {
	switch strategy {
	case entity.PreviewImages, entity.PreviewWorkflow, entity.PreviewPDF, entity.PreviewOffice, entity.PreviewSite:
	default:
		strategy = "other"
	}
	if !previewFailureCodes[code] {
		code = "other"
	}
	return strategy, code
}

// countPreviewFailure records a preview that this process moved to FAILED.
func countPreviewFailure(strategy, code string) {
	metrics.PreviewFailures.Inc(previewFailureLabels(strategy, code))
}

func (j *PreviewJob) fail(ctx context.Context, p *entity.Preview, attempt int, code, detail string) error {
	moved, err := j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{p.Status, entity.PreviewScanning, entity.PreviewRendering},
		Attempt: attempt, To: entity.PreviewFailed, ErrorCode: code, ErrorDetail: detail})
	if moved {
		countPreviewFailure(p.Strategy, code)
	}
	return err
}

// bundleEntries opens the decrypted bundle and maps normalised names to entries: raw byte order,
// the first of two names equal but for case wins (same rule as DetectOptions).
func bundleEntries(tmp *os.File, size int64) ([]string, map[string]*zip.File, error) {
	zr, err := zip.NewReader(tmp, size)
	if err != nil {
		return nil, nil, err
	}
	files := slices.Clone(zr.File)
	slices.SortFunc(files, func(a, b *zip.File) int { return strings.Compare(a.Name, b.Name) })
	byName, seen := map[string]*zip.File{}, map[string]bool{}
	var order []string
	for _, f := range files {
		name, ok := NormalizeEntry(filescan.StripFormat(f.Name))
		if !ok || seen[strings.ToLower(name)] {
			continue
		}
		seen[strings.ToLower(name)] = true
		byName[name] = f
		order = append(order, name)
	}
	return order, byName, nil
}

// readMember reads at most limit bytes of f, whatever its header claims; errTooBig past that.
func readMember(f *zip.File, limit int64) ([]byte, error) {
	if f.UncompressedSize64 > uint64(limit) { // #nosec G115 -- limit is a positive constant of the callers
		return nil, errTooBig
	}
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	b, err := io.ReadAll(io.LimitReader(rc, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(b)) > limit {
		return nil, errTooBig
	}
	return b, nil
}

var errTooBig = errors.New("member over the preview limit")

// skipReason maps an image failure to the reason the seller sees.
func skipReason(err error) string {
	switch {
	case errors.Is(err, errTooBig), errors.Is(err, imaging.ErrTooLarge):
		return "too_large"
	case errors.Is(err, imaging.ErrUnsupported):
		return "not_image"
	default:
		return "unreadable"
	}
}

// withBundle decrypts the asset's original and checks it is still the bundle the preview was
// asked for. done = true means the preview was failed here (no further work).
func (j *PreviewJob) withBundle(ctx context.Context, p *entity.Preview, attempt int, fn func(order []string, byName map[string]*zip.File) error) (bool, error) {
	a, err := j.assets.GetByID(ctx, p.AssetID)
	if errors.Is(err, repository.ErrNotFound) {
		return true, j.fail(ctx, p, attempt, entity.PreviewErrNotPreviewable, "asset gone")
	}
	if err != nil {
		return false, err
	}
	if a.ContentHash != p.ContentHash || a.OriginalKey == "" {
		return true, j.fail(ctx, p, attempt, entity.PreviewErrHashMismatch, "asset bundle changed")
	}
	mismatch := false
	err = j.worker.withOriginal(ctx, a, func(tmp *os.File, size int64) error {
		info, err := InspectZipReader(tmp, size, j.worker.limits)
		if errors.Is(err, ErrInvalidZip) || (err == nil && info.ContentHash != p.ContentHash) {
			mismatch = true
			return nil
		}
		if err != nil {
			return err
		}
		order, byName, err := bundleEntries(tmp, size)
		if err != nil {
			return err
		}
		return fn(order, byName)
	})
	if errors.Is(err, errOriginalModified) || (err == nil && mismatch) {
		log.Printf("SECURITY: sealed original of asset %s does not match preview %s", a.ID, p.ID)
		return true, j.fail(ctx, p, attempt, entity.PreviewErrHashMismatch, "")
	}
	return false, err
}

// scan renders owner-only candidate thumbnails of the bundle's images (D-17 C-3). Nothing is
// selected and nothing is sent to moderation: only the owner sees them.
func (j *PreviewJob) scan(ctx context.Context, p *entity.Preview) error {
	attempt, ok, err := j.claim(ctx, p, []string{entity.PreviewScanning}, entity.PreviewScanning)
	if err != nil || !ok {
		return err
	}
	p.Status = entity.PreviewScanning
	label := previewLabel(p.AssetID)
	var cands []entity.PreviewCandidate
	skipped := map[string]int{}
	done, err := j.withBundle(ctx, p, attempt, func(order []string, byName map[string]*zip.File) error {
		for _, name := range order {
			if !slices.Contains(imageExts, strings.ToLower(path.Ext(name))) {
				continue
			}
			if len(cands) == entity.MaxPreviewCandidates {
				skipped["over_limit"]++
				continue
			}
			data, err := readMember(byName[name], imaging.MaxBytes)
			var v imaging.Variant
			if err == nil {
				v, err = imaging.WatermarkedThumb(data, label)
			}
			if err != nil {
				skipped[skipReason(err)]++
				continue
			}
			k := len(cands)
			if err := j.store.Put(ctx, j.media, previewObject(p.ID, attempt, fmt.Sprintf("cand-%02d.jpg", k)), bytes.NewReader(v.Data)); err != nil {
				return err
			}
			cands = append(cands, entity.PreviewCandidate{K: k, SourcePath: name, W: v.W, H: v.H})
		}
		return nil
	})
	if done || err != nil {
		return err
	}
	if len(cands) == 0 {
		return j.fail(ctx, p, attempt, entity.PreviewErrNoUsableImage, "")
	}
	moved, err := j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{entity.PreviewScanning}, Attempt: attempt,
		To: entity.PreviewSelecting, Candidates: &cands, Skipped: skipped})
	if err == nil && !moved {
		j.lostClaim(ctx, p.ID, attempt)
	}
	return err
}

// render makes the confirmed pages (images, then moderation) or the workflow graph (READY).
func (j *PreviewJob) render(ctx context.Context, p *entity.Preview) error {
	attempt, ok, err := j.claim(ctx, p, []string{entity.PreviewQueued, entity.PreviewRendering}, entity.PreviewRendering)
	if err != nil || !ok {
		return err
	}
	p.Status = entity.PreviewRendering
	switch p.Strategy {
	case entity.PreviewWorkflow:
		return j.renderWorkflow(ctx, p, attempt)
	case entity.PreviewPDF:
		return j.renderPDF(ctx, p, attempt)
	case entity.PreviewOffice:
		return j.renderOffice(ctx, p, attempt)
	case entity.PreviewSite:
		return j.renderSite(ctx, p, attempt)
	}
	label := previewLabel(p.AssetID)
	var pages []entity.PreviewPage
	var events []repository.OutboxEvent
	skipped := map[string]int{}
	done, err := j.withBundle(ctx, p, attempt, func(_ []string, byName map[string]*zip.File) error {
		for _, name := range p.Selection {
			f, ok := byName[name]
			if !ok {
				skipped["missing"]++
				continue
			}
			data, err := readMember(f, imaging.MaxBytes)
			var thumb, large imaging.Variant
			if err == nil {
				thumb, large, err = imaging.Watermarked(data, label)
			}
			if err != nil {
				skipped[skipReason(err)]++
				continue
			}
			page, ev, err := j.storePage(ctx, p, attempt, len(pages)+1, name, data, thumb, large)
			if err != nil {
				return err
			}
			pages, events = append(pages, page), append(events, ev)
		}
		return nil
	})
	if done || err != nil {
		return err
	}
	if len(pages) == 0 {
		code := entity.PreviewErrNoUsableImage
		if skipped["too_large"] > 0 && len(skipped) == 1 {
			code = entity.PreviewErrImageTooLarge
		}
		return j.fail(ctx, p, attempt, code, "")
	}
	moved, err := j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{entity.PreviewRendering}, Attempt: attempt,
		To: entity.PreviewModerating, Pages: pages, Skipped: skipped, Events: events})
	if err == nil && !moved {
		j.lostClaim(ctx, p.ID, attempt)
	}
	return err
}

// storePage uploads page n of an attempt and returns it with its moderation request; source is
// the bundle member it was made from.
func (j *PreviewJob) storePage(ctx context.Context, p *entity.Preview, attempt, n int, sourcePath string, source []byte,
	thumb, large imaging.Variant) (entity.PreviewPage, repository.OutboxEvent, error) {
	thumbKey := previewObject(p.ID, attempt, fmt.Sprintf("%02d-thumb.jpg", n))
	for key, v := range map[string]imaging.Variant{thumbKey: thumb, previewObject(p.ID, attempt, fmt.Sprintf("%02d-lg.jpg", n)): large} {
		if err := j.store.Put(ctx, j.media, key, bytes.NewReader(v.Data)); err != nil {
			return entity.PreviewPage{}, repository.OutboxEvent{}, err
		}
	}
	url, err := j.store.PresignGetInternal(ctx, j.media, thumbKey, previewModerationTTL)
	if err != nil {
		return entity.PreviewPage{}, repository.OutboxEvent{}, err
	}
	page := entity.PreviewPage{ID: uuid.New(), N: n, SourcePath: sourcePath, SourceSize: int64(len(source)), SourceSHA256: sha256Hex(source),
		W: large.W, H: large.H, Status: entity.PagePending, RequestedAt: j.now().UTC(), ThumbSHA256: sha256Hex(thumb.Data), LgSHA256: sha256Hex(large.Data)}
	return page, platformEvent(TopicImageModerate, map[string]any{
		"event_id": uuid.NewString(), "kind": "preview", "ref_id": page.ID, "parent_id": p.ID, "image_url": url, "occurred_at": j.now().UTC(),
	}), nil
}

// renderPDF sends the one selected PDF to the isolated pdf-renderer (Part D, spec section 9) and
// treats its pages like bundled images: decoded again, watermarked, stored and moderated. A busy or
// unreachable renderer is retried; after the last attempt the preview fails RENDERER_OFF.
func (j *PreviewJob) renderPDF(ctx context.Context, p *entity.Preview, attempt int) error {
	if !j.pdfOn || j.pdf == nil {
		return j.fail(ctx, p, attempt, entity.PreviewErrRendererOff, "")
	}
	name, code := firstOf(p.Selection), ""
	var data []byte
	done, err := j.withBundle(ctx, p, attempt, func(_ []string, byName map[string]*zip.File) error {
		f, ok := byName[name]
		if !ok {
			code = entity.PreviewErrNotPreviewable
			return nil
		}
		b, err := readMember(f, entity.MaxPDFBytes)
		switch {
		case errors.Is(err, errTooBig):
			code = entity.PreviewErrPDFLimit
		case err != nil:
			return err
		case !bytes.HasPrefix(b, []byte("%PDF-")): // magic bytes, never the name
			code = entity.PreviewErrPDFCorrupt
		default:
			data = b
		}
		return nil
	})
	if done || err != nil {
		return err
	}
	if code != "" {
		return j.fail(ctx, p, attempt, code, "")
	}
	return j.drawPDF(ctx, p, attempt, name, data, data, "", nil)
}

// renderOffice (PE-2, ADR-065) confirms the Office file's type from its bytes, has the isolated
// office-renderer convert it to a PDF (pages 1-25) and then draws that PDF like a pdf preview. The
// pages name the Office file as their source; the PDF in between is recorded for P1_RENDER.
func (j *PreviewJob) renderOffice(ctx context.Context, p *entity.Preview, attempt int) error {
	if !j.officeOn || j.office == nil || !j.pdfOn || j.pdf == nil {
		return j.fail(ctx, p, attempt, entity.PreviewErrRendererOff, "")
	}
	name, code := firstOf(p.Selection), ""
	typ := strings.TrimPrefix(strings.ToLower(path.Ext(name)), ".")
	var data []byte
	done, err := j.withBundle(ctx, p, attempt, func(_ []string, byName map[string]*zip.File) error {
		f, ok := byName[name]
		if !ok {
			code = entity.PreviewErrNotPreviewable
			return nil
		}
		b, err := readMember(f, entity.MaxOfficeBytes)
		switch {
		case errors.Is(err, errTooBig):
			code = entity.PreviewErrOfficeLimit
		case err != nil:
			return err
		default:
			if err := officedoc.Check(typ, b); err != nil { // the bytes, never the name
				code = officedoc.Code(err)
			} else {
				data = b
			}
		}
		return nil
	})
	if done || err != nil {
		return err
	}
	if code != "" {
		return j.fail(ctx, p, attempt, code, "")
	}
	var conv *officeclient.Result
	err = j.ask(ctx, func(e error) bool { return errors.Is(e, officeclient.ErrBusy) || errors.Is(e, officeclient.ErrDown) },
		func() (e error) { conv, e = j.office.Convert(ctx, typ, data); return e })
	switch {
	case errors.Is(err, officeclient.ErrBusy), errors.Is(err, officeclient.ErrDown):
		if attempt >= previewMaxAttempts {
			return j.fail(ctx, p, attempt, entity.PreviewErrRendererOff, err.Error())
		}
		return fmt.Errorf("renderOffice: %w", err)
	case errors.Is(err, officeclient.ErrEncrypted):
		return j.fail(ctx, p, attempt, entity.PreviewErrOfficeEncrypted, "")
	case errors.Is(err, officeclient.ErrLimit):
		return j.fail(ctx, p, attempt, entity.PreviewErrOfficeLimit, "")
	case errors.Is(err, officeclient.ErrCorrupt):
		return j.fail(ctx, p, attempt, entity.PreviewErrOfficeCorrupt, "")
	case err != nil:
		return fmt.Errorf("renderOffice: %w", err)
	}
	log.Printf("preview %s: office converted type=%s bytes=%d pdf_bytes=%d build=%q", p.ID, typ, len(data), len(conv.PDF), conv.Renderer)
	mid := &entity.PreviewPage{SourceSHA256: sha256Hex(conv.PDF), SourceSize: int64(len(conv.PDF))}
	return j.drawPDF(ctx, p, attempt, name, data, conv.PDF, conv.Renderer, mid)
}

// ask calls a renderer and, while it is busy or restarting (one document at a time, spec section
// 9.5), asks again after the worker's first two backoff waits before the message goes back.
func (j *PreviewJob) ask(ctx context.Context, transient func(error) bool, call func() error) error {
	err := call()
	for _, d := range j.worker.Backoff[:min(2, len(j.worker.Backoff))] {
		if !transient(err) {
			break
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(d):
		}
		err = call()
	}
	return err
}

// drawPDF has pdf-renderer draw the pages of pdf, watermarks and stores them and sends them to
// moderation. source is the selected bundle file (the PDF itself, or the Office file it came from);
// build and mid describe the conversion in between, if any.
func (j *PreviewJob) drawPDF(ctx context.Context, p *entity.Preview, attempt int, name string, source, pdf []byte, build string, mid *entity.PreviewPage) error {
	corrupt, limit, encrypted := entity.PreviewErrPDFCorrupt, entity.PreviewErrPDFLimit, entity.PreviewErrPDFEncrypted
	if p.Strategy == entity.PreviewOffice {
		// LibreOffice wrote this PDF: a problem with it is a problem of the Office file
		corrupt, limit, encrypted = entity.PreviewErrOfficeCorrupt, entity.PreviewErrOfficeLimit, entity.PreviewErrOfficeCorrupt
	}
	var res *pdfclient.Result
	err := j.ask(ctx, func(e error) bool { return errors.Is(e, pdfclient.ErrBusy) || errors.Is(e, pdfclient.ErrDown) },
		func() (e error) { res, e = j.pdf.Render(ctx, pdf, pdfclient.MaxPages); return e })
	switch {
	case errors.Is(err, pdfclient.ErrBusy), errors.Is(err, pdfclient.ErrDown):
		if attempt >= previewMaxAttempts {
			return j.fail(ctx, p, attempt, entity.PreviewErrRendererOff, err.Error())
		}
		return fmt.Errorf("drawPDF: %w", err)
	case errors.Is(err, pdfclient.ErrEncrypted):
		return j.fail(ctx, p, attempt, encrypted, "")
	case errors.Is(err, pdfclient.ErrLimit):
		return j.fail(ctx, p, attempt, limit, "")
	case errors.Is(err, pdfclient.ErrCorrupt):
		return j.fail(ctx, p, attempt, corrupt, "")
	case err != nil:
		return fmt.Errorf("drawPDF: %w", err)
	}
	if len(res.Pages) == 0 {
		return j.fail(ctx, p, attempt, corrupt, "no page")
	}
	log.Printf("preview %s: pdf rendered pages=%d/%d cpu_ms=%d peak_rss_kb=%d wall_ms=%d build=%q", p.ID, len(res.Pages), res.PageCount,
		res.Metrics.CPUMs, res.Metrics.PeakRSSKB, res.Metrics.WallMs, res.Renderer)
	if build == "" {
		build = res.Renderer
	} else {
		build += "; " + res.Renderer
	}
	label := previewLabel(p.AssetID)
	var pages []entity.PreviewPage
	var events []repository.OutboxEvent
	for _, pg := range res.Pages {
		// the renderer parsed hostile input: its JPEG is decoded and encoded again here
		thumb, large, err := imaging.Watermarked(pg.JPEG, label)
		if err != nil {
			j.lostClaim(ctx, p.ID, attempt) // drop the pages this attempt already uploaded
			return j.fail(ctx, p, attempt, corrupt, fmt.Sprintf("page %d: %v", pg.N, err))
		}
		page, ev, err := j.storePage(ctx, p, attempt, pg.N, name, source, thumb, large)
		if err != nil {
			return err
		}
		pages, events = append(pages, page), append(events, ev)
	}
	moved, err := j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{entity.PreviewRendering}, Attempt: attempt,
		To: entity.PreviewModerating, Pages: pages, Events: events, RendererBuild: build, Intermediate: mid,
		Source: &entity.PreviewPage{SourceSHA256: sha256Hex(source), SourceSize: int64(len(source))}})
	if err == nil && !moved {
		j.lostClaim(ctx, p.ID, attempt)
	}
	return err
}

// lostClaim: another worker, the seller or a moderator owns the preview now. The sweep may have
// purged this attempt (purged_below moved past it) before these uploads landed, and it never looks
// back, so the worker removes its own objects. ponytail: a worker that crashes after that purge still
// leaves its objects; a bucket lifecycle rule on previews/ if that ever shows up.
func (j *PreviewJob) lostClaim(ctx context.Context, id uuid.UUID, attempt int) {
	if err := j.purgeAttempt(ctx, id, attempt); err != nil {
		log.Printf("preview %s: attempt %d lost its claim, objects not removed: %v", id, attempt, err)
	}
}

func (j *PreviewJob) renderWorkflow(ctx context.Context, p *entity.Preview, attempt int) error {
	var graph Graph
	var source entity.PreviewPage
	code := ""
	done, err := j.withBundle(ctx, p, attempt, func(_ []string, byName map[string]*zip.File) error {
		f, ok := byName[firstOf(p.Selection)]
		if !ok {
			code = entity.PreviewErrNotPreviewable
			return nil
		}
		data, err := readMember(f, entity.MaxWorkflowBytes)
		if errors.Is(err, errTooBig) {
			code = entity.PreviewErrWorkflowTooLarge
			return nil
		}
		if err != nil {
			return err
		}
		source = entity.PreviewPage{SourceSHA256: sha256Hex(data), SourceSize: int64(len(data))}
		graph, err = ProjectWorkflow(data)
		switch {
		case errors.Is(err, ErrWorkflowTooLarge):
			code = entity.PreviewErrWorkflowTooLarge
		case err != nil:
			code = entity.PreviewErrWorkflowInvalid
		}
		return nil
	})
	if done || err != nil {
		return err
	}
	if code != "" {
		return j.fail(ctx, p, attempt, code, "")
	}
	b, err := json.Marshal(graph)
	if err != nil {
		return err
	}
	moved, err := j.previews.Move(ctx, repository.PreviewMove{ID: p.ID, From: []string{entity.PreviewRendering}, Attempt: attempt,
		To: entity.PreviewReady, Graph: b, OutputHash: previewHashGraph(b), Source: &source})
	if moved {
		j.autoPublish(ctx, p.ID)
	}
	return err
}

func firstOf(s []string) string {
	if len(s) == 0 {
		return ""
	}
	return s[0]
}
