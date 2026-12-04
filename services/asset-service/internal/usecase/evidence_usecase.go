package usecase

import (
	"context"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/google/uuid"

	goauth "github.com/Tuanzeebee/Freelance-Digital/packages/go-auth"
	imaging "github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// TopicAssetEvidence → asset-worker: re-open a sealed original and sign its receipts (PE-1 Part B).
const TopicAssetEvidence = "asset.evidence"

// Catalogue file check rules (owner decision B-4).
const (
	catalogueMinFileBytes = 64 // smaller files are skipped
	catalogueCommonOwners = 5  // a hash in assets of this many owners is boilerplate
	sweepEvidenceBatch    = 20 // backfill per sweep tick (B-5)
)

// versionReporter is the optional part of a Scanner that names its signature database.
type versionReporter interface {
	Version(ctx context.Context) (string, error)
}

// EvidenceUsecase issues the signed receipts of a sealed asset: L1 (the stored file still
// decrypts and re-hashes to content_hash) and L2 (archive, malware, catalogue, similarity).
// Infrastructure trouble is retried and never becomes a receipt; a failed check is a finding to
// show and never changes the asset (spec §6).
type EvidenceUsecase struct {
	worker   *WorkerUsecase
	assets   repository.AssetRepository
	evidence repository.EvidenceRepository
	key      ed25519.PrivateKey
	kid      string
	build    string
	now      func() time.Time
}

// NewEvidenceUsecase returns an EvidenceUsecase signing with key (asset-worker only).
func NewEvidenceUsecase(worker *WorkerUsecase, assets repository.AssetRepository, ev repository.EvidenceRepository,
	key ed25519.PrivateKey, build string) *EvidenceUsecase {
	return &EvidenceUsecase{worker: worker, assets: assets, evidence: ev, key: key, build: build,
		kid: goauth.ReceiptKeyID(key.Public().(ed25519.PublicKey)),
		now: func() time.Time { return time.Now().UTC().Truncate(time.Second) }}
}

// Handle processes asset.evidence.
func (u *EvidenceUsecase) Handle(ctx context.Context, payload []byte) error {
	var p jobPayload
	id, err := parseEvent(payload, &p, func() string { return p.AssetID })
	if err != nil {
		return fmt.Errorf("EvidenceUsecase.Handle: %w", err)
	}
	if err := u.worker.retry(ctx, func() error { return u.issue(ctx, id) }); err != nil {
		return fmt.Errorf("EvidenceUsecase.Handle: %w", err)
	}
	return nil
}

// Sweep enqueues sealed assets that have no L1 receipt for their current hash and on-chain id.
func (u *EvidenceUsecase) Sweep(ctx context.Context) (int, error) {
	ids, err := u.evidence.MissingEvidence(ctx, sweepEvidenceBatch)
	if err != nil {
		return 0, fmt.Errorf("EvidenceUsecase.Sweep: %w", err)
	}
	for _, id := range ids {
		if err := u.assets.Enqueue(ctx, jobEvent(TopicAssetEvidence, id)); err != nil {
			return 0, fmt.Errorf("EvidenceUsecase.Sweep: %w", err)
		}
	}
	return len(ids), nil
}

func hasReceipt(list []entity.Receipt, level, hash, dedupe string) bool {
	for _, r := range list {
		if r.Level == level && r.ContentHash == hash && r.Dedupe == dedupe {
			return true
		}
	}
	return false
}

func (u *EvidenceUsecase) issue(ctx context.Context, id uuid.UUID) error {
	a, err := u.assets.GetByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return fmt.Errorf("%w: %w", queue.ErrPermanent, err)
	}
	if err != nil {
		return err
	}
	if a.OriginalKey == "" || a.ContentHash == "" {
		return fmt.Errorf("%w: asset %s has no sealed original", queue.ErrPermanent, id)
	}
	have, err := u.evidence.List(ctx, id)
	if err != nil {
		return err
	}
	needL1 := !hasReceipt(have, entity.LevelIntegrity, a.ContentHash, a.OnchainAssetID)
	needL2 := !hasReceipt(have, entity.LevelChecks, a.ContentHash, "")
	if !needL1 && !needL2 {
		return nil // redelivery: nothing to re-scan
	}

	var res IntegrityChecked
	info, err := u.worker.inspectOriginal(ctx, a, &res)
	if err != nil {
		return err // storage, KEK or scanner trouble is ours: retry, never a finding
	}
	at := u.now()
	sub := evidence.Subject{AssetID: a.ID.String(), Version: a.Version, ContentHash: a.ContentHash, Onchain: onchainOf(a)}
	integrity := newCheck("integrity", "originality", "code_safety", "authorship")
	integrity.Evidence, integrity.PerformedAt = "rescan", &at
	integrity.Coverage, integrity.NotChecked = entity.CoverageFull, []string{}
	if !res.DecryptOK || !res.HashMatches || info == nil {
		integrity.Status = entity.CheckFailed
		metrics.EvidenceIntegrityFailed.Inc()
		log.Printf("SECURITY: sealed original of asset %s no longer matches its content hash (decrypt %v, hash %v)",
			a.ID, res.DecryptOK, res.HashMatches)
		if needL1 {
			_, err := u.append(ctx, a, entity.LevelIntegrity, a.OnchainAssetID, nil, sub, []entity.Check{integrity}, nil)
			return err
		}
		return nil
	}

	root := evidence.FileRoot(info.Files)
	sub.FileRoot, sub.FileCount, sub.SizeBytes = hex.EncodeToString(root[:]), len(info.Files), info.SizeBytes
	integrity.Status = entity.CheckPassed
	integrity.Checked = map[string]int64{"files": int64(len(info.Files)), "bytes": info.SizeBytes}
	if err := u.evidence.SaveFiles(ctx, a.ID, info.Files); err != nil {
		return err
	}
	if needL1 {
		if _, err := u.append(ctx, a, entity.LevelIntegrity, a.OnchainAssetID, root[:], sub, []entity.Check{integrity}, nil); err != nil {
			return err
		}
	}
	if !needL2 {
		return nil
	}
	checks, err := u.uploadChecks(ctx, a, info, &res, at)
	if err != nil {
		return err
	}
	_, err = u.append(ctx, a, entity.LevelChecks, "", root[:], sub, append(checks, similarityCheck(a.DetectionReport)), nil)
	return err
}

// uploadChecks re-derives archive, malware and the two catalogue checks from this rescan.
func (u *EvidenceUsecase) uploadChecks(ctx context.Context, a *entity.Asset, info *ZipInfo, res *IntegrityChecked, at time.Time) ([]entity.Check, error) {
	done := func(c *entity.Check, status entity.CheckStatus, cov entity.Coverage, evidence string, checked map[string]int64, notChecked ...string) {
		c.Status, c.Coverage, c.Evidence, c.Checked, c.PerformedAt = status, cov, evidence, checked, &at
		c.NotChecked = append([]string{}, notChecked...)
	}
	archive := newCheck("archive", "content_usefulness", "content_completeness")
	done(&archive, entity.CheckPassed, entity.CoverageFull, "rescan", map[string]int64{"files": int64(len(info.Files)), "bytes": info.SizeBytes})

	malware := newCheck("malware", "absence_of_unknown_malware", "absence_of_backdoors", "absence_of_harmful_logic")
	version := u.scannerVersion(ctx)
	malware.Tool = map[string]string{"name": "clamav"}
	if version != "" {
		malware.Tool["version"] = version
	}
	bytes := map[string]int64{"bytes": info.SizeBytes}
	switch {
	case !res.ScanOK:
		done(&malware, entity.CheckNotCovered, entity.CoverageNone, "rescan", map[string]int64{}, "over_scanner_size_limit")
	case res.Malware:
		done(&malware, entity.CheckFailed, entity.CoverageFull, "rescan", bytes)
		log.Printf("SECURITY: scanner finding %q on evidence rescan of asset %s", res.Signature, a.ID)
	case res.Signature != "": // heuristic: could not fully read, not a known signature
		done(&malware, entity.CheckAttention, entity.CoveragePartial, "rescan", bytes, "heuristic_match")
	case version == "":
		done(&malware, entity.CheckPassed, entity.CoveragePartial, "rescan", bytes, "signature_version_not_recorded")
	default: // B-3: every byte read and the signature database named
		done(&malware, entity.CheckPassed, entity.CoverageFull, "rescan", bytes)
	}

	// content_hash is UNIQUE in the database: no other asset on Prova has this exact bundle.
	bundle := newCheck("catalogue_bundle", "absence_of_modified_copies", "absence_of_copies_outside_prova")
	done(&bundle, entity.CheckPassed, entity.CoverageFull, "database_constraint", map[string]int64{"bundle_hash": 1})

	files := newCheck("catalogue_files", "absence_of_edited_copies", "who_was_first", "absence_of_copies_outside_prova")
	s, err := u.evidence.CatalogueMatches(ctx, a.ID, a.OwnerID, catalogueMinFileBytes, catalogueCommonOwners)
	if err != nil {
		return nil, err
	}
	checked := map[string]int64{"files": s.FilesChecked, "assets_compared": s.AssetsCompared,
		"matched_files": s.MatchedFiles, "matched_bytes": s.MatchedBytes, "common_ignored": s.CommonIgnored}
	limits := []string{"files_under_64_bytes", "common_files", "assets_without_file_list"}
	switch {
	case s.FilesChecked == 0:
		done(&files, entity.CheckNotCovered, entity.CoverageNone, "rescan", checked, limits...)
	case s.MatchedFiles > 0: // a warning with counts; never a status change, ids for moderators only (B-4)
		done(&files, entity.CheckAttention, entity.CoveragePartial, "rescan", checked, limits...)
	default:
		done(&files, entity.CheckPassed, entity.CoveragePartial, "rescan", checked, limits...)
	}
	return []entity.Check{archive, malware, bundle, files}, nil
}

func (u *EvidenceUsecase) scannerVersion(ctx context.Context) string {
	v, ok := u.worker.scanner.(versionReporter)
	if !ok {
		return ""
	}
	s, err := v.Version(ctx)
	if err != nil {
		log.Printf("evidence: clamd version: %v", err)
		return ""
	}
	return s
}

// onchainOf names the AssetRegistry record once the asset is registered.
func onchainOf(a *entity.Asset) *evidence.Onchain {
	if a.OnchainAssetID == "" {
		return nil
	}
	var att Attestation
	_ = json.Unmarshal(a.Attestation, &att)
	return &evidence.Onchain{ChainID: att.ChainID, Contract: att.Contract, AssetID: a.OnchainAssetID}
}

// append signs the next receipt of the asset's chain; an existing one with the same key wins.
func (u *EvidenceUsecase) append(ctx context.Context, a *entity.Asset, level, dedupe string, root []byte,
	sub evidence.Subject, checks []entity.Check, render *evidence.Render) (entity.Receipt, error) {
	key := repository.ReceiptKey{Level: level, ContentHash: a.ContentHash, Dedupe: dedupe}
	r, _, err := u.evidence.Append(ctx, a.ID, key, func(prev []byte, seq int) (entity.Receipt, error) {
		at := u.now()
		jws, err := evidence.Sign(u.key, evidence.Claims{
			V: evidence.SchemaVersion, JTI: uuid.NewString(), Iss: evidence.Issuer, Iat: at.Unix(), Level: level,
			Subject: sub, Checks: checks, NotChecked: neverChecked,
			Runner: evidence.Runner{Name: "asset-worker", Build: u.build}, Prev: hex.EncodeToString(prev), Render: render,
		})
		if err != nil {
			return entity.Receipt{}, err
		}
		eh := evidence.EventHash(prev, jws)
		return entity.Receipt{ID: uuid.New(), AssetID: a.ID, Seq: seq, Level: level, ContentHash: a.ContentHash,
			FileRoot: root, Dedupe: dedupe, Kid: u.kid, JWS: jws, PrevHash: prev, EventHash: eh[:], CreatedAt: at}, nil
	})
	return r, err
}

// IssueRender signs the P1_RENDER receipt of a published preview (PE-1 Part C, spec §6): asset,
// bundle version and input hash in the subject; preview hash, selected sources, outputs,
// renderer build, watermark policy and render time in the render block. One receipt per
// (preview, preview hash): publishing the same bytes again adds nothing.
func (u *EvidenceUsecase) IssueRender(ctx context.Context, p *entity.Preview) error {
	const op = "EvidenceUsecase.IssueRender"
	a, err := u.assets.GetByID(ctx, p.AssetID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	if a.ContentHash != p.ContentHash {
		return nil // superseded meanwhile; the preview is no longer shown
	}
	rendered := p.UpdatedAt
	if p.RenderedAt != nil {
		rendered = *p.RenderedAt
	}
	r := &evidence.Render{PreviewID: p.ID.String(), Strategy: p.Strategy, PreviewHash: p.PreviewHash,
		Renderer: evidence.Runner{Name: "asset-worker/preview", Build: u.build}, RenderedAt: rendered.UTC().Format(time.RFC3339)}
	switch p.Strategy {
	case entity.PreviewSite:
		// the files are shipped as they are: the manifest names them, the viewer sees an overlay
		var m SiteManifest
		if err := json.Unmarshal(p.Graph, &m); err != nil {
			return fmt.Errorf("%s: manifest: %w", op, err)
		}
		s := &evidence.Site{Root: p.SiteRoot, Files: len(m.Files), ManifestSHA256: sha256Hex(p.Graph), ConsentVersion: p.ConsentVersion}
		for _, f := range m.Files {
			s.Bytes += f.Size
		}
		r.Sources, r.Site = []evidence.RenderSource{}, s
		r.Renderer = evidence.Runner{Name: "asset-worker/site-packager", Build: u.build}
		r.Watermark = evidence.Watermark{Policy: "viewer_overlay"}
	case entity.PreviewWorkflow:
		r.Labels = p.Labels
		r.Sources = []evidence.RenderSource{{Path: firstOf(p.Selection), Size: p.SourceSize, SHA256: p.SourceSHA256}}
		r.GraphSHA256 = sha256Hex(p.PublicGraph)
		r.Watermark = evidence.Watermark{Policy: "none"}
	default:
		r.Sources = []evidence.RenderSource{}
		for _, g := range p.Pages {
			if g.Status != entity.PageApproved {
				continue
			}
			r.Sources = append(r.Sources, evidence.RenderSource{Path: g.SourcePath, Size: g.SourceSize, SHA256: g.SourceSHA256})
			r.Outputs = append(r.Outputs, evidence.RenderOutput{N: g.N, ThumbSHA256: g.ThumbSHA256, LgSHA256: g.LgSHA256})
		}
		r.Watermark = evidence.Watermark{Policy: imaging.WatermarkPolicy, Text: previewLabel(a.ID), Opacity: imaging.WatermarkOpacity,
			Pattern: imaging.WatermarkPattern, Variants: []string{"thumb", "lg"}}
	}
	switch p.Strategy {
	case entity.PreviewPDF:
		// every page comes from the one PDF; its pages were drawn by the isolated renderer
		r.Sources = []evidence.RenderSource{{Path: firstOf(p.Selection), Size: p.SourceSize, SHA256: p.SourceSHA256}}
		r.Renderer = evidence.Runner{Name: "pdf-renderer/pdfium-wasm", Build: p.RendererBuild}
	case entity.PreviewOffice:
		// one Office file, converted to a PDF by LibreOffice, whose pages pdf-renderer drew
		r.Sources = []evidence.RenderSource{{Path: firstOf(p.Selection), Size: p.SourceSize, SHA256: p.SourceSHA256}}
		r.Intermediate = &evidence.Intermediate{Format: "pdf", Size: p.IntermediateSize, SHA256: p.IntermediateSHA256}
		r.Renderer = evidence.Runner{Name: "office-renderer/libreoffice+pdf-renderer/pdfium-wasm", Build: p.RendererBuild}
	}
	sub := evidence.Subject{AssetID: a.ID.String(), Version: p.BundleVersion, ContentHash: p.ContentHash, Onchain: onchainOf(a)}
	if _, err := u.append(ctx, a, entity.LevelRender, p.ID.String()+":"+p.PreviewHash, nil, sub, []entity.Check{}, r); err != nil {
		return fmt.Errorf("%s: %w", op, err)
	}
	return nil
}
