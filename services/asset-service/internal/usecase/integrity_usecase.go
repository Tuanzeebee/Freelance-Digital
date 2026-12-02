package usecase

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// Module 06 integration (ADR-006 Q11): dispute-service asks for a fresh,
// machine-checkable look at what buyers actually download — the sealed
// original — and decides with its deterministic rules on the answer.
const (
	TopicDisputeAnalysisRequested = "dispute.analysis_requested"
	TopicIntegrityChecked         = "asset.integrity_checked"
)

// IntegrityChecked is asset.integrity_checked. Every field is a fact the
// worker re-derived itself, never something a party claimed.
type IntegrityChecked struct {
	EventID       string    `json:"event_id"`
	SchemaVersion int       `json:"schema_version"`
	CaseID        string    `json:"case_id"`
	AssetID       string    `json:"asset_id"`
	Available     bool      `json:"available"`     // a sealed original exists to check
	DecryptOK     bool      `json:"decrypt_ok"`    // ciphertext authenticated: not modified since sealing
	ArchiveOK     bool      `json:"archive_ok"`    // opens as a zip within the upload limits
	HashMatches   bool      `json:"hash_matches"`  // canonical hash == content_hash verified at listing
	ExpectedHash  string    `json:"expected_hash"` // content_hash
	ActualHash    string    `json:"actual_hash"`   // recomputed (empty if not computable)
	ScanOK        bool      `json:"scan_ok"`       // the scanner could read the whole file; heuristic results (Heuristics.Encrypted.*, Heuristics.Limits.*) come back true with Malware=false
	Malware       bool      `json:"malware"`       // ClamAV with today's signatures
	Signature     string    `json:"signature"`     // malware signature, if any
	CheckedAt     time.Time `json:"checked_at"`
}

// CheckIntegrity handles dispute.analysis_requested. Infrastructure trouble
// (storage, scanner, unwrapping the DEK — a KEK problem is ours, not
// evidence against the seller) is retried and never reported as a finding.
func (w *WorkerUsecase) CheckIntegrity(ctx context.Context, payload []byte) error {
	var p struct {
		CaseID  string `json:"case_id"`
		AssetID string `json:"asset_id"`
	}
	id, err := parseEvent(payload, &p, func() string { return p.AssetID })
	if err != nil {
		return fmt.Errorf("WorkerUsecase.CheckIntegrity: %w", err)
	}
	if _, err := uuid.Parse(p.CaseID); err != nil {
		return fmt.Errorf("WorkerUsecase.CheckIntegrity: %w: bad case_id", queue.ErrPermanent)
	}
	err = w.retry(ctx, func() error {
		res := IntegrityChecked{EventID: uuid.NewString(), SchemaVersion: 1, CaseID: p.CaseID, AssetID: id.String()}
		a, err := w.assets.GetByID(ctx, id)
		switch {
		case errors.Is(err, repository.ErrNotFound):
		case err != nil:
			return err
		case a.OriginalKey != "":
			if _, err := w.inspectOriginal(ctx, a, &res); err != nil {
				return err
			}
		}
		res.CheckedAt = time.Now().UTC()
		return w.assets.Enqueue(ctx, repository.OutboxEvent{Exchange: repository.ExchangePlatformEvents,
			RoutingKey: TopicIntegrityChecked, Payload: res})
	})
	if err != nil {
		return fmt.Errorf("WorkerUsecase.CheckIntegrity: %w", err)
	}
	return nil
}

// inspectOriginal decrypts the sealed original to a temp file (bundles reach
// hundreds of MB) and re-runs the listing checks on it. It also returns what the
// zip inspection learned (nil when the file did not decrypt or open), for the
// evidence job's file list.
func (w *WorkerUsecase) inspectOriginal(ctx context.Context, a *entity.Asset, res *IntegrityChecked) (*ZipInfo, error) {
	res.Available, res.ExpectedHash = true, a.ContentHash
	dek, err := crypto.UnwrapDEK(w.kek, a.DEKEncrypted, a.ID)
	if err != nil {
		return nil, fmt.Errorf("unwrap dek: %w", err) // key trouble is ours: retry, then DLQ
	}
	obj, err := w.store.Open(ctx, w.buckets.Originals, a.OriginalKey)
	if err != nil {
		return nil, err
	}
	defer obj.Close()
	tmp, err := os.CreateTemp("", "integrity-*.zip")
	if err != nil {
		return nil, err
	}
	defer func() { _ = tmp.Close(); _ = os.Remove(tmp.Name()) }()

	err = crypto.Decrypt(tmp, obj, dek, a.ID)
	if errors.Is(err, crypto.ErrAuth) {
		return nil, nil // the stored file was modified after sealing: DecryptOK stays false
	}
	if err != nil {
		return nil, err
	}
	res.DecryptOK = true
	size, err := tmp.Seek(0, io.SeekEnd)
	if err != nil {
		return nil, err
	}
	info, err := InspectZipReader(tmp, size, w.limits)
	switch {
	case errors.Is(err, ErrInvalidZip):
		info = nil
	case err != nil:
		return nil, err
	default:
		res.ArchiveOK, res.ActualHash = true, info.ContentHash
		res.HashMatches = info.ContentHash == a.ContentHash
	}
	if _, err := tmp.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	sr, err := w.scanner.Scan(ctx, tmp)
	switch {
	case errors.Is(err, filescan.ErrSizeLimit): // ScanOK stays false: no malware finding either way
	case err != nil:
		return nil, err
	default:
		// A heuristic (encrypted archive, macros, limits) is not scanner-confirmed
		// malware: M06 rules decide on Malware, staff still see the Signature.
		res.ScanOK, res.Malware, res.Signature = true, sr.Infected && !sr.Heuristic(), sr.Signature
		if sr.Infected {
			log.Printf("SECURITY: scanner finding %q on re-check of asset %s (case %s)", sr.Signature, a.ID, res.CaseID)
		}
	}
	return info, nil
}
