package usecase

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/metrics"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/storage"
)

// bundleURLTTL bounds how long ai-service may fetch a staging bundle.
const bundleURLTTL = 15 * time.Minute

// Scanner is the antivirus surface (filescan.Clamd).
type Scanner interface {
	Scan(ctx context.Context, r io.Reader) (filescan.Result, error)
}

// WorkerUsecase runs asset-worker jobs: verify an uploaded bundle (hash,
// guards, dup, ClamAV, preview) and, after detection, seal the original with
// envelope encryption. Every step fails closed: an infrastructure error is
// retried, never skipped.
type WorkerUsecase struct {
	assets  repository.AssetRepository
	store   ObjectStore
	scanner Scanner
	buckets Buckets
	limits  ZipLimits
	kek     []byte
	// EvidenceEnabled: after sealing, enqueue asset.evidence (PE-1 Part B, EVIDENCE_ENABLED).
	EvidenceEnabled bool
	// PreviewEnabled: sealing a new version supersedes the parent's previews (PE-1 Part C, D-17 C-4).
	PreviewEnabled bool
	// Backoff between in-process retries of transient failures.
	Backoff []time.Duration
	// TempDir holds decrypted originals while they are read ("" = the OS default).
	TempDir string
}

// NewWorkerUsecase constructs a WorkerUsecase.
func NewWorkerUsecase(assets repository.AssetRepository, store ObjectStore, scanner Scanner,
	buckets Buckets, limits ZipLimits, kek []byte) *WorkerUsecase {
	return &WorkerUsecase{
		assets: assets, store: store, scanner: scanner, buckets: buckets, limits: limits, kek: kek,
		// Spec v2 §7.1: 5 attempts, 2s → 60s. After that the message is
		// requeued once, then parked in the DLQ; the sweep times it out.
		Backoff: []time.Duration{2 * time.Second, 8 * time.Second, 30 * time.Second, 60 * time.Second},
	}
}

type jobPayload struct {
	AssetID string `json:"asset_id"`
}

// retry runs fn until it succeeds, fails permanently, or backoff runs out.
func (w *WorkerUsecase) retry(ctx context.Context, fn func() error) error {
	err := fn()
	for _, d := range w.Backoff {
		if err == nil || errors.Is(err, queue.ErrPermanent) {
			return err
		}
		log.Printf("worker: transient failure, retry in %s: %v", d, err)
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(d):
		}
		err = fn()
	}
	return err
}

func (w *WorkerUsecase) job(ctx context.Context, payload []byte, fn func(context.Context, *entity.Asset) error) error {
	var p jobPayload
	id, err := parseEvent(payload, &p, func() string { return p.AssetID })
	if err != nil {
		return err
	}
	return w.retry(ctx, func() error {
		a, err := w.assets.GetByID(ctx, id)
		if errors.Is(err, repository.ErrNotFound) {
			return fmt.Errorf("%w: %w", queue.ErrPermanent, err) // deleted meanwhile
		}
		if err != nil {
			return err
		}
		return fn(ctx, a)
	})
}

// Process handles asset.process: PENDING → DETECTING (+ asset.uploaded), or
// → UPLOAD_FAILED / REJECTED with a machine-readable reason.
func (w *WorkerUsecase) Process(ctx context.Context, payload []byte) error {
	if err := w.job(ctx, payload, w.process); err != nil {
		return fmt.Errorf("WorkerUsecase.Process: %w", err)
	}
	return nil
}

func (w *WorkerUsecase) process(ctx context.Context, a *entity.Asset) error {
	if a.Status != entity.StatusPending {
		return nil // already processed (redelivery)
	}
	s, err := w.assets.GetUploadSession(ctx, a.ID)
	if err != nil {
		return err
	}
	size, err := w.store.Size(ctx, w.buckets.Staging, s.ObjectKey)
	if errors.Is(err, storage.ErrNotFound) {
		return w.reject(ctx, a, entity.StatusUploadFailed, "MISSING_OBJECT")
	}
	if err != nil {
		return err
	}
	if size != s.DeclaredSize {
		return w.reject(ctx, a, entity.StatusUploadFailed, fmt.Sprintf("SIZE_MISMATCH: declared %d, got %d", s.DeclaredSize, size))
	}

	obj, err := w.store.Open(ctx, w.buckets.Staging, s.ObjectKey)
	if err != nil {
		return err
	}
	defer obj.Close()

	if s.DeclaredSHA256 != "" {
		h := sha256.New()
		if _, err := io.Copy(h, obj); err != nil {
			return err
		}
		if hex.EncodeToString(h.Sum(nil)) != s.DeclaredSHA256 {
			return w.reject(ctx, a, entity.StatusUploadFailed, "CHECKSUM_MISMATCH")
		}
	}

	info, err := InspectZipReader(obj, size, w.limits)
	if errors.Is(err, ErrInvalidZip) {
		return w.reject(ctx, a, entity.StatusUploadFailed, "INVALID_BUNDLE: "+err.Error())
	}
	if err != nil {
		return err
	}

	existing, err := w.assets.GetByContentHash(ctx, info.ContentHash)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return err
	}
	if existing != nil && existing.ID != a.ID {
		return w.reject(ctx, a, entity.StatusRejected, dupReason(a, existing))
	}

	if _, err := obj.Seek(0, io.SeekStart); err != nil {
		return err
	}
	res, err := w.scanner.Scan(ctx, obj)
	if errors.Is(err, filescan.ErrSizeLimit) {
		return w.reject(ctx, a, entity.StatusUploadFailed, "SCAN_LIMIT")
	}
	if err != nil {
		metrics.ScanErrors.Inc()
		return err
	}
	if res.Infected {
		metrics.Infected.Inc()
		log.Printf("SECURITY: scanner finding %q in asset %s (owner %s)", res.Signature, a.ID, a.OwnerID)
		if res.Heuristic() { // encrypted archive, macros, limits: unscannable, not proven malware
			return w.reject(ctx, a, entity.StatusUploadFailed, "HEURISTIC: "+res.Signature)
		}
		return w.reject(ctx, a, entity.StatusUploadFailed, "MALWARE: "+res.Signature)
	}

	preview, err := json.Marshal(info.Preview)
	if err != nil {
		return fmt.Errorf("%w: preview: %w", queue.ErrPermanent, err)
	}
	bundleURL, err := w.store.PresignGetInternal(ctx, w.buckets.Staging, s.ObjectKey, bundleURLTTL)
	if err != nil {
		return err
	}
	fileCount := info.FileCount
	_, err = move(ctx, w.assets, a.ID, entity.StatusDetecting, repository.Transition{
		Cause: "worker", ContentHash: &info.ContentHash, SizeBytes: &info.SizeBytes,
		FileCount: &fileCount, Preview: preview,
		Events: []repository.OutboxEvent{uploadedEvent(a, info.ContentHash, bundleURL)},
	})
	if errors.Is(err, repository.ErrDuplicateHash) {
		// Lost a race with an identical upload that committed first.
		existing, gerr := w.assets.GetByContentHash(ctx, info.ContentHash)
		if gerr != nil {
			return gerr
		}
		return w.reject(ctx, a, entity.StatusRejected, dupReason(a, existing))
	}
	return err
}

// uploadedEvent asks ai-service to run detection on the staged bundle.
func uploadedEvent(a *entity.Asset, contentHash, bundleURL string) repository.OutboxEvent {
	evt := map[string]any{
		"event_id": uuid.NewString(), "asset_id": a.ID, "owner_id": a.OwnerID,
		"seller_wallet": a.SellerWallet, "content_hash": contentHash, "bundle_url": bundleURL,
	}
	if a.ParentAssetID != nil {
		evt["parent_asset_id"] = a.ParentAssetID
	}
	return repository.OutboxEvent{Exchange: repository.ExchangeAssetEvents, RoutingKey: TopicAssetUploaded, Payload: evt}
}

// dupReason follows ADR-002 §2.2a: a rejection always names the evidence.
func dupReason(a, existing *entity.Asset) string {
	if existing.OwnerID == a.OwnerID {
		return "DUPLICATE_SELF: " + existing.ID.String()
	}
	return "DUPLICATE_EXACT: " + existing.ID.String()
}

// reject ends the pipeline for a bundle and drops its staging object.
func (w *WorkerUsecase) reject(ctx context.Context, a *entity.Asset, to, reason string) error {
	if _, err := move(ctx, w.assets, a.ID, to, repository.Transition{Cause: "worker", Detail: reason, StatusReason: &reason}); err != nil {
		return err
	}
	return w.dropStaging(ctx, a)
}

func (w *WorkerUsecase) dropStaging(ctx context.Context, a *entity.Asset) error {
	key := a.StagingKey
	if key == "" {
		return nil
	}
	if err := w.store.Delete(ctx, w.buckets.Staging, key); err != nil {
		return err
	}
	return w.assets.ClearStagingKey(ctx, a.ID)
}

// Finalize handles asset.finalize after detection: accepted bundles are
// encrypted into the originals bucket, rejected ones are dropped. FAILED keeps
// staging so detection can be retried.
func (w *WorkerUsecase) Finalize(ctx context.Context, payload []byte) error {
	if err := w.job(ctx, payload, w.finalize); err != nil {
		return fmt.Errorf("WorkerUsecase.Finalize: %w", err)
	}
	return nil
}

func (w *WorkerUsecase) finalize(ctx context.Context, a *entity.Asset) error {
	switch a.Status {
	case entity.StatusRejected, entity.StatusUploadFailed:
		return w.dropStaging(ctx, a)
	case entity.StatusPassed, entity.StatusHold, entity.StatusRegistering, entity.StatusRegistered:
		if a.OriginalKey != "" || a.StagingKey == "" {
			return nil // already sealed
		}
		if err := w.seal(ctx, a); err != nil {
			return err
		}
		var events []repository.OutboxEvent
		if w.EvidenceEnabled { // a duplicate (another attempt sealed) is harmless: receipts are idempotent
			events = append(events, jobEvent(TopicAssetEvidence, a.ID))
		}
		if w.PreviewEnabled && a.ParentAssetID != nil { // a new version: the parent's previews go (D-17 C-4)
			events = append(events, repository.OutboxEvent{Exchange: repository.ExchangeAssetEvents, RoutingKey: TopicAssetPreview,
				Payload: map[string]any{"event_id": uuid.NewString(), "action": PreviewActionSupersede, "asset_id": a.ParentAssetID.String(), "child_id": a.ID.String()}})
		}
		if len(events) == 0 {
			return nil
		}
		return w.assets.Enqueue(ctx, events...)
	default:
		return nil
	}
}

func (w *WorkerUsecase) seal(ctx context.Context, a *entity.Asset) error {
	src, err := w.store.Open(ctx, w.buckets.Staging, a.StagingKey)
	if err != nil {
		return err
	}
	defer src.Close()
	sealed, err := w.sealFrom(ctx, a, src)
	if err != nil || !sealed {
		return err
	}
	return w.store.Delete(ctx, w.buckets.Staging, a.StagingKey)
}

// sealFrom encrypts src as the asset's original. false: another attempt won.
func (w *WorkerUsecase) sealFrom(ctx context.Context, a *entity.Asset, src io.Reader) (bool, error) {
	dek, err := crypto.NewDEK()
	if err != nil {
		return false, err
	}
	wrapped, err := crypto.WrapDEK(w.kek, dek, a.ID)
	if err != nil {
		return false, fmt.Errorf("%w: wrap dek: %w", queue.ErrPermanent, err)
	}

	// Unique key per attempt: a concurrent redelivery can never overwrite the
	// ciphertext whose DEK won the Seal race.
	key := fmt.Sprintf("%s/%d-%s.bin", a.ID, a.Version, uuid.NewString()[:8])
	pr, pw := io.Pipe()
	go func() { pw.CloseWithError(crypto.Encrypt(pw, src, dek, a.ID)) }()
	if err := w.store.Put(ctx, w.buckets.Originals, key, pr); err != nil {
		pr.CloseWithError(err)
		return false, err
	}
	sealed, err := w.assets.Seal(ctx, a.ID, key, wrapped)
	if err != nil {
		logErr("delete unsealed original", w.store.Delete(ctx, w.buckets.Originals, key))
		return false, err
	}
	if !sealed {
		return false, w.store.Delete(ctx, w.buckets.Originals, key) // another attempt won
	}
	return true, nil
}

// Self-healing delays. A message can be lost outside our control (broker
// recreated without its queues, a consumer's queue not declared yet, ai-service
// down for long): the sweep re-sends the work. Handlers are idempotent
// (status checks + CAS), so a duplicate is harmless.
const (
	failedRetryAfter     = 15 * time.Minute // FAILED = ai-service errored; bundle kept in staging
	pendingResendAfter   = 10 * time.Minute // asset.process normally starts within seconds
	detectingResendAfter = 30 * time.Minute // detection normally answers within minutes
)

// Sweep times out stuck uploads (spec v2 §3.2): DRAFT > 24h → ABANDONED
// (multipart aborted), PENDING > 24h → UPLOAD_FAILED TIMEOUT; re-sends lost
// work (PENDING > 10 min → asset.process, DETECTING > 30 min → asset.uploaded)
// and re-queues detection for FAILED assets (FAILED → DETECTING).
func (w *WorkerUsecase) Sweep(ctx context.Context, now time.Time) error {
	cutoff := now.Add(-24 * time.Hour)
	drafts, err := w.assets.ListStale(ctx, entity.StatusDraft, cutoff, 100)
	if err != nil {
		return fmt.Errorf("WorkerUsecase.Sweep: %w", err)
	}
	for _, a := range drafts {
		reason := "TIMEOUT"
		if _, err := move(ctx, w.assets, a.ID, entity.StatusAbandoned, repository.Transition{Cause: "cron", StatusReason: &reason}); err != nil {
			logErr("sweep draft", err)
			continue
		}
		if s, err := w.assets.GetUploadSession(ctx, a.ID); err == nil {
			logErr("sweep abort", w.store.AbortMultipart(ctx, w.buckets.Staging, s.ObjectKey, s.S3UploadID))
		}
	}
	pending, err := w.assets.ListStale(ctx, entity.StatusPending, cutoff, 100)
	if err != nil {
		return fmt.Errorf("WorkerUsecase.Sweep: %w", err)
	}
	for _, a := range pending {
		logErr("sweep pending", w.reject(ctx, a, entity.StatusUploadFailed, "TIMEOUT"))
	}
	// ponytail: re-sends every sweep tick while still stuck (no attempt cap);
	// cheap because the handlers skip assets that already moved on.
	pending, err = w.assets.ListStale(ctx, entity.StatusPending, now.Add(-pendingResendAfter), 100)
	if err != nil {
		return fmt.Errorf("WorkerUsecase.Sweep: %w", err)
	}
	for _, a := range pending {
		logErr("sweep resend asset.process", w.assets.Enqueue(ctx, jobEvent(TopicAssetProcess, a.ID)))
	}
	detecting, err := w.assets.ListStale(ctx, entity.StatusDetecting, now.Add(-detectingResendAfter), 100)
	if err != nil {
		return fmt.Errorf("WorkerUsecase.Sweep: %w", err)
	}
	for _, a := range detecting {
		evt, err := w.detectionRequest(ctx, a)
		if err == nil {
			err = w.assets.Enqueue(ctx, evt)
		}
		logErr("sweep resend asset.uploaded", err)
	}
	// ponytail: retries every failedRetryAfter while ai-service keeps erroring
	// (no attempt cap); add one if a bundle can fail detection forever.
	failed, err := w.assets.ListStale(ctx, entity.StatusFailed, now.Add(-failedRetryAfter), 100)
	if err != nil {
		return fmt.Errorf("WorkerUsecase.Sweep: %w", err)
	}
	for _, a := range failed {
		logErr("sweep retry detection", w.retryDetection(ctx, a))
	}
	return nil
}

func (w *WorkerUsecase) retryDetection(ctx context.Context, a *entity.Asset) error {
	evt, err := w.detectionRequest(ctx, a)
	if err != nil {
		return err
	}
	_, err = move(ctx, w.assets, a.ID, entity.StatusDetecting, repository.Transition{
		Cause: "cron", Detail: "retry detection", Events: []repository.OutboxEvent{evt},
	})
	return err
}

// detectionRequest is a fresh asset.uploaded (new presigned bundle URL) for a
// bundle still in staging.
func (w *WorkerUsecase) detectionRequest(ctx context.Context, a *entity.Asset) (repository.OutboxEvent, error) {
	s, err := w.assets.GetUploadSession(ctx, a.ID)
	if err != nil {
		return repository.OutboxEvent{}, fmt.Errorf("detectionRequest %s: %w", a.ID, err)
	}
	bundleURL, err := w.store.PresignGetInternal(ctx, w.buckets.Staging, s.ObjectKey, bundleURLTTL)
	if err != nil {
		return repository.OutboxEvent{}, fmt.Errorf("detectionRequest %s: %w", a.ID, err)
	}
	return uploadedEvent(a, a.ContentHash, bundleURL), nil
}
