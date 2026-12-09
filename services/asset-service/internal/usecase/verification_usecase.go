package usecase

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

// neverChecked is listed on every report: Prova has no check for these.
var neverChecked = []string{
	"build", "runtime_behaviour", "dependency_vulnerabilities", "dependency_licences", "secrets",
	"image_originality", "document_originality", "authorship",
}

// Verification reports, check by check, what Prova knows about an asset. Who may
// read it follows the detail page; moderators may read any asset.
func (u *MarketUsecase) Verification(ctx context.Context, viewer *uuid.UUID, moderator bool, id uuid.UUID) (*entity.Verification, error) {
	a, err := u.reportable(ctx, viewer, moderator, id)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Verification: %w", err)
	}
	upload, err := u.uploadChecks(ctx, a)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Verification: %w", err)
	}
	v := &entity.Verification{
		AssetID: a.ID, ContentHash: a.ContentHash, FileCount: a.FileCount, EvidenceStatus: "unavailable",
		Checks: append(upload, similarityCheck(a.DetectionReport)), NotChecked: neverChecked, Receipts: []entity.ReceiptSummary{},
	}
	if u.evidence != nil {
		if err := u.applyReceipts(ctx, a, v, moderator); err != nil {
			return nil, fmt.Errorf("MarketUsecase.Verification: %w", err)
		}
	}
	return v, nil
}

// reportable loads an asset whose report the viewer may read: what the detail page shows, and any
// asset for moderators.
func (u *MarketUsecase) reportable(ctx context.Context, viewer *uuid.UUID, moderator bool, id uuid.UUID) (*entity.Asset, error) {
	if moderator {
		return u.assets.GetByID(ctx, id)
	}
	return u.viewable(ctx, viewer, id)
}

// uploadChecks derives the upload checks from the one record they leave: the
// worker's own move to DETECTING, written after the hash, the archive limits, the
// duplicate lookup and ClamAV all succeeded (WorkerUsecase.process). Files that
// skipped the worker (demo originals, rows older than the pipeline) have no such
// row, so nothing is claimed for them even though they have a content hash.
func (u *MarketUsecase) uploadChecks(ctx context.Context, a *entity.Asset) ([]entity.Check, error) {
	at, err := u.assets.LastTransitionAt(ctx, a.ID, entity.StatusDetecting, "worker")
	if err != nil {
		return nil, err
	}
	// Recording a hash is not checking it: nobody has re-hashed the sealed file yet.
	integrity := newCheck("integrity", "originality", "code_safety", "authorship")
	integrity.NotChecked = []string{"sealed_file_not_rehashed"}
	archive := newCheck("archive", "content_usefulness", "content_completeness")
	malware := newCheck("malware", "absence_of_unknown_malware", "absence_of_backdoors", "absence_of_harmful_logic")
	bundle := newCheck("catalogue_bundle", "absence_of_modified_copies", "absence_of_copies_outside_prova")
	files := newCheck("catalogue_files", "absence_of_edited_copies", "who_was_first", "absence_of_copies_outside_prova")

	if at != nil && a.ContentHash != "" {
		passed := func(c *entity.Check, cov entity.Coverage, evidence string, checked map[string]int64) {
			c.Status, c.Coverage, c.Evidence, c.Checked, c.PerformedAt, c.Legacy = entity.CheckPassed, cov, evidence, checked, at, true
			c.NotChecked = []string{}
		}
		passed(&archive, entity.CoverageFull, "status_history", map[string]int64{"files": int64(a.FileCount), "bytes": a.SizeBytes})
		// Partial: the engine and signature versions of that scan were not stored.
		passed(&malware, entity.CoveragePartial, "status_history", map[string]int64{"bytes": a.SizeBytes})
		malware.Tool, malware.NotChecked = map[string]string{"name": "clamav"}, []string{"signature_version_not_recorded"}
		// content_hash is UNIQUE in the database, so this one still holds today.
		passed(&bundle, entity.CoverageFull, "database_constraint", map[string]int64{"bundle_hash": 1})
	}
	return []entity.Check{integrity, archive, malware, bundle, files}, nil
}

// similarityCheck turns a stored detection report into a check. Only a known
// verdict with at least one compared file can pass, and the coverage stays
// partial while the reference holds no Prova asset.
func similarityCheck(report json.RawMessage) entity.Check {
	c := newCheck("similarity_reference", "originality", "comparison_with_prova_assets", "comparison_with_the_web", "code_safety")
	d := entity.ParseDetection(report)
	passing, known := map[string]bool{
		"PASS": true, "NOT_COVERED": true,
		"REGISTER_FLAGGED": false, "PENDING_REVIEW": false, "NEW_VERSION": false, "REJECT": false, "SELF_DUPLICATE": false,
	}[d.Verdict]
	if !known { // no report, an ERROR, or a verdict this version does not know
		return c
	}
	c.Evidence, c.Legacy, c.Skipped, c.Reference = "detection_report", d.Legacy, d.Skipped, d.Reference
	c.Tool = map[string]string{"name": "prova-similarity"}
	c.Checked = map[string]int64{"files": max(d.Compared, 0), "of_files": max(d.Total, d.Compared, 0), "similar_files": max(d.Suspects, 0)}
	c.NotChecked = []string{"prova_catalogue"}

	inCatalogue, _ := d.Reference["contains_prova_assets"].(bool)
	switch {
	case d.Compared <= 0:
		c.Coverage = entity.CoverageNone
	case d.Full && inCatalogue:
		c.Coverage, c.NotChecked = entity.CoverageFull, []string{}
	default:
		c.Coverage = entity.CoveragePartial
	}
	switch {
	case !passing || d.Suspects > 0:
		c.Status = entity.CheckAttention
	case d.Compared <= 0:
		c.Status = entity.CheckNotCovered
	default:
		c.Status = entity.CheckPassed
	}
	return c
}

// newCheck starts every check as "not run": anything better has to be earned.
func newCheck(id string, doesNotProve ...string) entity.Check {
	return entity.Check{
		ID: id, Status: entity.CheckNotRun, Coverage: entity.CoverageNone, Evidence: "none",
		Checked: map[string]int64{}, Skipped: map[string]int64{}, NotChecked: []string{"whole_check"}, DoesNotProve: doesNotProve,
	}
}
