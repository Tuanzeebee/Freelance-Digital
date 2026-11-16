package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/netip"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

// TopicPaymentCompleted is published by payment-service on fdasmart.events.
const TopicPaymentCompleted = "payment.completed"

// Download policy (spec v2 §8.1): short-lived, few-use links.
const (
	downloadTTL     = 5 * time.Minute
	downloadMaxUses = 3
)

var (
	// ErrForbidden means the caller is authenticated but not allowed (403).
	ErrForbidden = errors.New("forbidden")
	// ErrNotSealed means the original is not stored yet (409).
	ErrNotSealed = errors.New("original not available yet")
)

// TokenStore issues and redeems download tokens (redisx.DownloadTokens).
type TokenStore interface {
	Issue(ctx context.Context, g redisx.DownloadGrant, ttl time.Duration) (string, error)
	Redeem(ctx context.Context, token string, maxUses int) (*redisx.DownloadGrant, error)
}

// TrafficStore counts marketplace traffic (redisx.Tracker).
type TrafficStore interface {
	Hit(ctx context.Context, day, assetID, event, viewer string) error
	Snapshot(ctx context.Context, day string) ([]redisx.Traffic, error)
}

// CommerceUsecase covers what happens around a sale: ownership proof,
// entitlements, downloads and seller analytics.
type CommerceUsecase struct {
	assets       repository.AssetRepository
	store        ObjectStore
	buckets      Buckets
	kek          []byte
	tokens       TokenStore
	traffic      TrafficStore
	explorerBase string
	now          func() time.Time
	// Cache is the marketplace page cache, cleared when an exclusive sale
	// takes an asset off sale; nil = none.
	Cache PageCache
}

// NewCommerceUsecase constructs a CommerceUsecase.
func NewCommerceUsecase(assets repository.AssetRepository, store ObjectStore, buckets Buckets, kek []byte,
	tokens TokenStore, traffic TrafficStore, explorerBase string) *CommerceUsecase {
	return &CommerceUsecase{assets: assets, store: store, buckets: buckets, kek: kek, tokens: tokens,
		traffic: traffic, explorerBase: strings.TrimRight(explorerBase, "/"), now: time.Now}
}

// visible loads an asset the viewer may see: its owner, or anyone if LISTED.
func visible(ctx context.Context, assets repository.AssetRepository, viewer *uuid.UUID, id uuid.UUID) (*entity.Asset, error) {
	a, err := assets.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if (viewer == nil || *viewer != a.OwnerID) && a.SaleStatus != entity.SaleListed {
		return nil, repository.ErrNotFound
	}
	return a, nil
}

// Ownership is the DB projection of on-chain ownership (spec v2 §8.3). The
// frontend verifies it independently with verifyOwnership() — asset-service
// never calls an RPC in the request path.
type Ownership struct {
	Registered         bool       `json:"registered"`
	ChainID            int64      `json:"chain_id,omitempty"`
	Contract           string     `json:"contract,omitempty"`
	OnchainAssetID     string     `json:"onchain_asset_id,omitempty"`
	ContentHash        string     `json:"content_hash,omitempty"`
	OwnerWallet        string     `json:"owner_wallet,omitempty"`
	TxHash             string     `json:"tx_hash,omitempty"`
	RegisteredAt       *time.Time `json:"registered_at,omitempty"`
	ExplorerTxURL      string     `json:"explorer_tx_url,omitempty"`
	ExplorerAddressURL string     `json:"explorer_address_url,omitempty"`
}

// Ownership returns the on-chain projection of an asset.
func (u *CommerceUsecase) Ownership(ctx context.Context, viewer *uuid.UUID, id uuid.UUID) (*Ownership, error) {
	a, err := visible(ctx, u.assets, viewer, id)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.Ownership: %w", err)
	}
	if a.Status != entity.StatusRegistered {
		return &Ownership{}, nil
	}
	var att Attestation
	_ = json.Unmarshal(a.Attestation, &att) // chain + contract the asset was registered against
	return &Ownership{
		Registered: true, ChainID: att.ChainID, Contract: att.Contract, OnchainAssetID: a.OnchainAssetID,
		ContentHash: "0x" + a.ContentHash, OwnerWallet: a.SellerWallet, TxHash: a.TxHash, RegisteredAt: a.RegisteredAt,
		ExplorerTxURL: u.explorerBase + "/tx/" + a.TxHash, ExplorerAddressURL: u.explorerBase + "/address/" + a.SellerWallet,
	}, nil
}

// paymentCompleted is the Ke_hoach M19–M21 §10 contract (subset).
type paymentCompleted struct {
	EventID      string  `json:"event_id"`
	OrderID      string  `json:"order_id"`
	BuyerID      string  `json:"buyer_id"`
	AssetID      string  `json:"asset_id"`
	AssetVersion int     `json:"asset_version"`
	PaymentRail  string  `json:"payment_rail"`
	AmountVND    *int64  `json:"amount_vnd"`
	AmountWei    *string `json:"amount_wei"`
	PaidAt       string  `json:"paid_at"`
	// ADR-050 license snapshot; absent for orders placed before it.
	LicenseTier     string     `json:"license_tier"`
	LicenseSlots    *int       `json:"license_slots"`
	ProjectName     string     `json:"project_name"`
	TermsVersion    string     `json:"terms_version"`
	TermsAcceptedAt *time.Time `json:"terms_accepted_at"`
}

var decimalRe = regexp.MustCompile(`^[0-9]{1,78}$`)

// GrantFromPayment turns payment.completed into a download right. One
// entitlement per order, however often the event is delivered.
func (u *CommerceUsecase) GrantFromPayment(ctx context.Context, payload []byte) error {
	var evt paymentCompleted
	assetID, err := parseEvent(payload, &evt, func() string { return evt.AssetID })
	if err != nil {
		return fmt.Errorf("CommerceUsecase.GrantFromPayment: %w", err)
	}
	orderID, err1 := uuid.Parse(evt.OrderID)
	buyerID, err2 := uuid.Parse(evt.BuyerID)
	paidAt, err3 := time.Parse(time.RFC3339, evt.PaidAt)
	if err := errors.Join(err1, err2, err3); err != nil {
		return fmt.Errorf("CommerceUsecase.GrantFromPayment: %w: %w", queue.ErrPermanent, err)
	}
	g := repository.Grant{AssetID: assetID, AccountID: buyerID, OrderID: orderID,
		AssetVersion: evt.AssetVersion, PaidAt: paidAt, RevenueWei: "0"}
	// Branch on the rail, never infer it from which amount is set.
	switch evt.PaymentRail {
	case "FIAT_QR":
		if evt.AmountVND == nil || *evt.AmountVND < 0 {
			return fmt.Errorf("CommerceUsecase.GrantFromPayment: %w: FIAT_QR without amount_vnd", queue.ErrPermanent)
		}
		g.RevenueVND = *evt.AmountVND
	case "ONCHAIN_WALLET":
		if evt.AmountWei == nil || !decimalRe.MatchString(*evt.AmountWei) {
			return fmt.Errorf("CommerceUsecase.GrantFromPayment: %w: ONCHAIN_WALLET without amount_wei", queue.ErrPermanent)
		}
		g.RevenueWei = *evt.AmountWei
	default:
		return fmt.Errorf("CommerceUsecase.GrantFromPayment: %w: unknown payment_rail %q", queue.ErrPermanent, evt.PaymentRail)
	}
	a, err := u.assets.GetByID(ctx, assetID)
	if err != nil {
		return fmt.Errorf("CommerceUsecase.GrantFromPayment: %w", err)
	}
	if g.License, err = grantLicense(a, evt); err != nil {
		return fmt.Errorf("CommerceUsecase.GrantFromPayment: %w", err)
	}
	if g.License.Exclusive {
		delisted := exclusiveDelisted(a, u.now())
		g.Delisted = &delisted
	}
	granted, err := u.assets.GrantEntitlement(ctx, g)
	if err != nil {
		return fmt.Errorf("CommerceUsecase.GrantFromPayment: %w", err)
	}
	if granted && g.License.Exclusive && u.Cache != nil {
		logErr("list cache invalidate", u.Cache.Invalidate(ctx))
	}
	if !granted {
		log.Printf("payment.completed order %s already granted", orderID)
	}
	return nil
}

// TopicEscrowRefunded is published by escrow-service when a refund was sent.
const TopicEscrowRefunded = "escrow.refunded"

// escrowRefunded is the escrow-service contract (subset). escrow-service
// decides whether the refund undoes the purchase (dispute won by the buyer,
// full clawback); a mismatch refund of a wrong transfer does not.
type escrowRefunded struct {
	OrderID         string `json:"order_id"`
	RevokesPurchase bool   `json:"revokes_purchase"`
}

// RevokeFromRefund ends the download right of a refunded order. Delivered on
// the same queue as payment.completed, after it (outbox order).
func (u *CommerceUsecase) RevokeFromRefund(ctx context.Context, payload []byte) error {
	var evt escrowRefunded
	if err := json.Unmarshal(payload, &evt); err != nil {
		return fmt.Errorf("CommerceUsecase.RevokeFromRefund: %w: %w", queue.ErrPermanent, err)
	}
	orderID, err := uuid.Parse(evt.OrderID)
	if err != nil {
		return fmt.Errorf("CommerceUsecase.RevokeFromRefund: %w: %w", queue.ErrPermanent, err)
	}
	if !evt.RevokesPurchase {
		return nil
	}
	revoked, err := u.assets.RevokeEntitlement(ctx, orderID)
	if err != nil {
		return fmt.Errorf("CommerceUsecase.RevokeFromRefund: %w", err)
	}
	if !revoked {
		log.Printf("escrow.refunded order %s: no active entitlement to revoke", orderID)
	}
	return nil
}

// DownloadLink is a short-lived link to the decrypted original.
type DownloadLink struct {
	URL       string    `json:"url"`
	ExpiresAt time.Time `json:"expires_at"`
	MaxUses   int       `json:"max_uses"`
}

// IssueDownload checks the caller may download (owner or entitlement) and
// returns a token link. Non-owners get 403, not 404, only for LISTED assets.
func (u *CommerceUsecase) IssueDownload(ctx context.Context, accountID, id uuid.UUID) (*DownloadLink, error) {
	a, err := u.assets.GetByID(ctx, id)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.IssueDownload: %w", err)
	}
	reason := "owner"
	if a.OwnerID != accountID {
		ok, err := u.assets.HasEntitlement(ctx, id, accountID)
		if err != nil {
			return nil, fmt.Errorf("CommerceUsecase.IssueDownload: %w", err)
		}
		if !ok {
			if a.SaleStatus != entity.SaleListed {
				return nil, fmt.Errorf("CommerceUsecase.IssueDownload: %w", repository.ErrNotFound)
			}
			return nil, fmt.Errorf("CommerceUsecase.IssueDownload: %w", ErrForbidden)
		}
		reason = "entitlement"
	}
	if a.OriginalKey == "" {
		return nil, fmt.Errorf("CommerceUsecase.IssueDownload: %w", ErrNotSealed)
	}
	token, err := u.tokens.Issue(ctx, redisx.DownloadGrant{AssetID: id.String(), AccountID: accountID.String(), Reason: reason}, downloadTTL)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.IssueDownload: %w", err)
	}
	return &DownloadLink{URL: "/api/v1/downloads/" + token, ExpiresAt: u.now().Add(downloadTTL).UTC(), MaxUses: downloadMaxUses}, nil
}

// Download is an authorized, audited stream of the decrypted original.
type Download struct {
	Filename string
	Write    func(w io.Writer) error
}

var unsafeName = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

// OpenDownload redeems a token (redisx.ErrTokenGone → 410), writes the audit
// row, and returns a writer that decrypts the original on the fly.
func (u *CommerceUsecase) OpenDownload(ctx context.Context, token, ip string) (*Download, error) {
	g, err := u.tokens.Redeem(ctx, token, downloadMaxUses)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.OpenDownload: %w", err)
	}
	assetID, err1 := uuid.Parse(g.AssetID)
	accountID, err2 := uuid.Parse(g.AccountID)
	if err := errors.Join(err1, err2); err != nil {
		return nil, fmt.Errorf("CommerceUsecase.OpenDownload: %w", redisx.ErrTokenGone)
	}
	a, err := u.assets.GetByID(ctx, assetID)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.OpenDownload: %w", err)
	}
	dek, err := crypto.UnwrapDEK(u.kek, a.DEKEncrypted, a.ID)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.OpenDownload: unwrap: %w", err)
	}
	obj, err := u.store.Open(ctx, u.buckets.Originals, a.OriginalKey)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.OpenDownload: %w", err)
	}
	var addr *netip.Addr
	if p, err := netip.ParseAddr(ip); err == nil {
		addr = &p
	}
	if err := u.assets.AuditDownload(ctx, a.ID, accountID, g.Reason, addr); err != nil {
		obj.Close()
		return nil, fmt.Errorf("CommerceUsecase.OpenDownload: %w", err)
	}
	name := strings.Trim(unsafeName.ReplaceAllString(a.Title, "-"), "-.")
	if name == "" {
		name = "asset"
	}
	return &Download{
		Filename: fmt.Sprintf("%s-v%d.zip", name, a.Version),
		Write: func(w io.Writer) error {
			defer obj.Close()
			return crypto.Decrypt(w, obj, dek, a.ID)
		},
	}, nil
}

var trackEvents = map[string]bool{"view": true, "preview_click": true, "buy_click": true}

// Track records a marketplace event on a LISTED asset. The owner's own views
// don't count. Unknown/unlisted assets are ignored silently (no oracle).
func (u *CommerceUsecase) Track(ctx context.Context, viewer *uuid.UUID, clientKey string, id uuid.UUID, event string) error {
	if !trackEvents[event] {
		return &ValidationError{"event", "must be view, preview_click or buy_click"}
	}
	a, err := u.assets.GetByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("CommerceUsecase.Track: %w", err)
	}
	if a.SaleStatus != entity.SaleListed || (viewer != nil && *viewer == a.OwnerID) {
		return nil
	}
	if err := u.traffic.Hit(ctx, u.now().UTC().Format(time.DateOnly), id.String(), event, clientKey); err != nil {
		return fmt.Errorf("CommerceUsecase.Track: %w", err)
	}
	return nil
}

// Analytics returns the owner's daily stats between from and to (YYYY-MM-DD,
// default last 30 days, at most 366 days).
func (u *CommerceUsecase) Analytics(ctx context.Context, ownerID uuid.UUID, from, to string, assetID *uuid.UUID) ([]entity.DailyStats, error) {
	end := u.now().UTC().Truncate(24 * time.Hour)
	start := end.AddDate(0, 0, -29)
	var err error
	if to != "" {
		if end, err = time.Parse(time.DateOnly, to); err != nil {
			return nil, &ValidationError{"to", "must be YYYY-MM-DD"}
		}
	}
	if from != "" {
		if start, err = time.Parse(time.DateOnly, from); err != nil {
			return nil, &ValidationError{"from", "must be YYYY-MM-DD"}
		}
	}
	if end.Before(start) || end.Sub(start) > 366*24*time.Hour {
		return nil, &ValidationError{"from", "range must be 0-366 days"}
	}
	rows, err := u.assets.OwnerStats(ctx, ownerID, start, end, assetID)
	if err != nil {
		return nil, fmt.Errorf("CommerceUsecase.Analytics: %w", err)
	}
	if rows == nil {
		rows = []entity.DailyStats{}
	}
	return rows, nil
}

// Rollup (asset-worker, hourly) copies today's and yesterday's Redis counters
// into asset_stats_daily, recomputes popularity and refreshes the search
// docs whose score moved. Absolute writes: re-running is harmless.
func Rollup(ctx context.Context, assets repository.AssetRepository, traffic TrafficStore, sync *SearchSync, now time.Time) error {
	today := now.UTC().Truncate(24 * time.Hour)
	for _, day := range []time.Time{today.AddDate(0, 0, -1), today} {
		snap, err := traffic.Snapshot(ctx, day.Format(time.DateOnly))
		if err != nil {
			return fmt.Errorf("Rollup: %w", err)
		}
		rows := make([]repository.DailyTraffic, 0, len(snap))
		for _, t := range snap {
			id, err := uuid.Parse(t.AssetID)
			if err != nil {
				continue
			}
			rows = append(rows, repository.DailyTraffic{AssetID: id, Day: day, Views: t.Views, Unique: t.Unique,
				PreviewClicks: t.PreviewClicks, BuyClicks: t.BuyClicks})
		}
		if err := assets.UpsertTraffic(ctx, rows); err != nil {
			return fmt.Errorf("Rollup: %w", err)
		}
	}
	changed, err := assets.RefreshPopularity(ctx)
	if err != nil {
		return fmt.Errorf("Rollup: %w", err)
	}
	for _, id := range changed {
		logErr("rollup search refresh", sync.Refresh(ctx, id))
	}
	return nil
}

// ModerationUsecase lets moderators resolve assets on HOLD (AI flagged a
// possible match that needs a human).
type ModerationUsecase struct {
	assets repository.AssetRepository
}

// NewModerationUsecase constructs a ModerationUsecase.
func NewModerationUsecase(assets repository.AssetRepository) *ModerationUsecase {
	return &ModerationUsecase{assets: assets}
}

// HoldItem is a queue entry with the evidence the moderator needs.
type HoldItem struct {
	Asset           *entity.Asset   `json:"asset"`
	DetectionReport json.RawMessage `json:"detection_report,omitempty"`
}

// Queue lists assets waiting on HOLD, oldest first.
func (m *ModerationUsecase) Queue(ctx context.Context) ([]HoldItem, error) {
	rows, err := m.assets.ListHold(ctx, 100)
	if err != nil {
		return nil, fmt.Errorf("ModerationUsecase.Queue: %w", err)
	}
	out := make([]HoldItem, len(rows))
	for i, a := range rows {
		out[i] = HoldItem{Asset: a, DetectionReport: a.DetectionReport}
	}
	return out, nil
}

// Decide approves (HOLD → PASSED, attestation requested) or rejects (HOLD →
// REJECTED with the moderator's reason). The moderator is recorded in history.
func (m *ModerationUsecase) Decide(ctx context.Context, moderatorID, id uuid.UUID, decision, reason string) (*entity.Asset, error) {
	reason = strings.TrimSpace(reason)
	if len([]rune(reason)) > 1000 {
		return nil, &ValidationError{"reason", "at most 1000 characters"}
	}
	detail := "moderator " + moderatorID.String()
	if reason != "" {
		detail += ": " + reason
	}
	var to string
	t := repository.Transition{Cause: "moderator", Detail: detail}
	switch decision {
	case "approve":
		a, err := m.assets.GetByID(ctx, id)
		if err != nil {
			return nil, fmt.Errorf("ModerationUsecase.Decide: %w", err)
		}
		to, t.Events = entity.StatusPassed, []repository.OutboxEvent{attestationRequest(a)}
	case "reject":
		if reason == "" {
			return nil, &ValidationError{"reason", "required when rejecting"}
		}
		r := "MODERATION_REJECTED: " + reason
		to, t.StatusReason = entity.StatusRejected, &r
	default:
		return nil, &ValidationError{"decision", "must be approve or reject"}
	}
	a, err := move(ctx, m.assets, id, to, t)
	if err != nil {
		return nil, fmt.Errorf("ModerationUsecase.Decide: %w", err)
	}
	return a, nil
}
