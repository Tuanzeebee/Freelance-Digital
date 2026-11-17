package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// PortfolioDeps wires PortfolioUsecase.
type PortfolioDeps struct {
	Portfolio repository.PortfolioRepository
	Profiles  repository.ProfileRepository
	Wallets   repository.WalletRepository
	Tx        repository.Tx
}

// PortfolioUsecase implements profile-3: the materialized portfolio read path
// and its event consumers. The request path never touches an RPC node (§6.1).
type PortfolioUsecase struct {
	portfolio repository.PortfolioRepository
	profiles  repository.ProfileRepository
	wallets   repository.WalletRepository
	tx        repository.Tx
	now       func() time.Time
}

// NewPortfolioUsecase builds a PortfolioUsecase.
func NewPortfolioUsecase(d PortfolioDeps) *PortfolioUsecase {
	return &PortfolioUsecase{
		portfolio: d.Portfolio, profiles: d.Profiles, wallets: d.Wallets, tx: d.Tx,
		now: func() time.Time { return time.Now().UTC() },
	}
}

// PortfolioPage is one page of a profile's portfolio plus its totals per kind,
// so every tab shows its own count and pages through its own items.
type PortfolioPage struct {
	Items  []entity.PortfolioItem `json:"items"`
	Counts map[string]int         `json:"counts"`
}

// ListPortfolio serves GET /profiles/:username/portfolio — a plain SELECT on
// the materialized table. Visibility follows §4.2 (private → 404 for others).
// kind ("" for all) filters in SQL, so a tab never misses items on later pages.
func (u *PortfolioUsecase) ListPortfolio(ctx context.Context, username string, viewerID uuid.UUID, kind string, limit, offset int) (*PortfolioPage, error) {
	switch kind {
	case "", entity.PortfolioNFTOwned, entity.PortfolioAssetSold, entity.PortfolioAssetListed, entity.PortfolioAssetRegistered:
	default:
		return nil, fmt.Errorf("%w: kind must be nft_owned, asset_sold, asset_listed or asset_registered", ErrValidation)
	}
	p, err := u.profiles.GetByUsername(ctx, strings.ToLower(strings.TrimSpace(username)))
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrProfileNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("PortfolioUsecase.ListPortfolio: %w", err)
	}
	if p.Visibility == entity.VisibilityPrivate && viewerID != p.ID {
		return nil, ErrProfileNotFound
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	if offset < 0 {
		offset = 0
	}
	items, err := u.portfolio.List(ctx, p.ID, kind, limit, offset)
	if err != nil {
		return nil, fmt.Errorf("PortfolioUsecase.ListPortfolio: %w", err)
	}
	counts, err := u.portfolio.CountByKind(ctx, p.ID)
	if err != nil {
		return nil, fmt.Errorf("PortfolioUsecase.ListPortfolio: %w", err)
	}
	page := &PortfolioPage{Items: items, Counts: map[string]int{}}
	if page.Items == nil {
		page.Items = []entity.PortfolioItem{}
	}
	// Every kind is present, zero included, so clients need no defaults.
	for _, k := range []string{entity.PortfolioNFTOwned, entity.PortfolioAssetSold, entity.PortfolioAssetListed, entity.PortfolioAssetRegistered} {
		page.Counts[k] = counts[k]
	}
	return page, nil
}

// ---- event consumers (§5; all idempotent) ----

// AssetListedEvent is the M03 contract for asset.listed / asset.delisted.
type AssetListedEvent struct {
	AssetID      uuid.UUID `json:"asset_id"`
	SellerID     uuid.UUID `json:"seller_id"`
	Title        string    `json:"title,omitempty"`
	ThumbnailURL string    `json:"thumbnail_url,omitempty"`
	At           time.Time `json:"at,omitempty"`
}

// HandleAssetListed upserts an asset_listed row for the seller.
func (u *PortfolioUsecase) HandleAssetListed(ctx context.Context, body []byte) error {
	var evt AssetListedEvent
	if err := json.Unmarshal(body, &evt); err != nil {
		return fmt.Errorf("HandleAssetListed: decode: %w", err)
	}
	if evt.AssetID == uuid.Nil || evt.SellerID == uuid.Nil {
		return fmt.Errorf("HandleAssetListed: missing asset_id/seller_id (M03 contract)")
	}
	occurred := evt.At
	if occurred.IsZero() {
		occurred = u.now()
	}
	assetID := evt.AssetID
	return u.portfolio.Insert(ctx, &entity.PortfolioItem{
		ProfileID: evt.SellerID, Kind: entity.PortfolioAssetListed,
		AssetID: &assetID, Title: evt.Title, ThumbnailURL: evt.ThumbnailURL,
		OccurredAt: &occurred,
	})
}

// HandleAssetDelisted removes the asset_listed row. Idempotent by nature.
func (u *PortfolioUsecase) HandleAssetDelisted(ctx context.Context, body []byte) error {
	var evt AssetListedEvent
	if err := json.Unmarshal(body, &evt); err != nil {
		return fmt.Errorf("HandleAssetDelisted: decode: %w", err)
	}
	if evt.AssetID == uuid.Nil || evt.SellerID == uuid.Nil {
		return fmt.Errorf("HandleAssetDelisted: missing asset_id/seller_id (M03 contract)")
	}
	return u.portfolio.DeleteAsset(ctx, evt.SellerID, evt.AssetID, entity.PortfolioAssetListed)
}

// AssetRegisteredEvent is asset-service's asset.registered: the asset is registered on chain.
type AssetRegisteredEvent struct {
	AssetID      uuid.UUID `json:"asset_id"`
	SellerID     uuid.UUID `json:"seller_id"`
	Title        string    `json:"title,omitempty"`
	ThumbnailURL string    `json:"thumbnail_url,omitempty"`
	TxHash       string    `json:"tx_hash,omitempty"`
	ChainID      int64     `json:"chain_id,omitempty"`
	At           time.Time `json:"at,omitempty"`
}

// HandleAssetRegistered adds an asset_registered row for the owner. Idempotent (one row per asset);
// a registration is permanent, so nothing removes it.
func (u *PortfolioUsecase) HandleAssetRegistered(ctx context.Context, body []byte) error {
	var evt AssetRegisteredEvent
	if err := json.Unmarshal(body, &evt); err != nil {
		return fmt.Errorf("HandleAssetRegistered: decode: %w", err)
	}
	if evt.AssetID == uuid.Nil || evt.SellerID == uuid.Nil {
		return fmt.Errorf("HandleAssetRegistered: missing asset_id/seller_id")
	}
	occurred := evt.At
	if occurred.IsZero() {
		occurred = u.now()
	}
	assetID := evt.AssetID
	if err := u.portfolio.Insert(ctx, &entity.PortfolioItem{
		ProfileID: evt.SellerID, Kind: entity.PortfolioAssetRegistered,
		AssetID: &assetID, Title: evt.Title, ThumbnailURL: evt.ThumbnailURL,
		TxHash: evt.TxHash, ChainID: evt.ChainID, OccurredAt: &occurred,
	}); err != nil {
		return fmt.Errorf("HandleAssetRegistered: %w", err)
	}
	return nil
}

// NFTTransferredEvent is the M13 indexer contract. Addresses are lowercase
// 0x-hex; either side may or may not belong to a platform account.
type NFTTransferredEvent struct {
	FromAddress string    `json:"from_address"`
	ToAddress   string    `json:"to_address"`
	NFTContract string    `json:"nft_contract"`
	TokenID     string    `json:"token_id"`
	ChainID     int64     `json:"chain_id"`
	TxHash      string    `json:"tx_hash,omitempty"`
	OccurredAt  time.Time `json:"occurred_at,omitempty"`
	Title       string    `json:"title,omitempty"`
	ImageURL    string    `json:"image_url,omitempty"`
}

// HandleNFTTransferred materializes ownership both ways: the receiving
// account gains an nft_owned row (idempotent — test 16), the sending account
// loses its row. Addresses without a platform account are ignored.
func (u *PortfolioUsecase) HandleNFTTransferred(ctx context.Context, body []byte) error {
	var evt NFTTransferredEvent
	if err := json.Unmarshal(body, &evt); err != nil {
		return fmt.Errorf("HandleNFTTransferred: decode: %w", err)
	}
	if evt.NFTContract == "" || evt.TokenID == "" {
		return fmt.Errorf("HandleNFTTransferred: missing nft_contract/token_id (M13 contract)")
	}
	occurred := evt.OccurredAt
	if occurred.IsZero() {
		occurred = u.now()
	}

	to := u.accountOf(ctx, evt.ToAddress)
	from := u.accountOf(ctx, evt.FromAddress)

	if to != uuid.Nil {
		if err := u.portfolio.Insert(ctx, &entity.PortfolioItem{
			ProfileID: to, Kind: entity.PortfolioNFTOwned,
			NFTContract: strings.ToLower(evt.NFTContract), TokenID: evt.TokenID,
			ChainID: evt.ChainID, TxHash: evt.TxHash,
			Title: evt.Title, ThumbnailURL: evt.ImageURL, OccurredAt: &occurred,
		}); err != nil {
			return err
		}
	}
	// A transfer between two wallets linked to the SAME account (M01 auth-8
	// multi-wallet) must not delete the row the insert above just wrote —
	// the account still owns the token, only the holding wallet changed.
	if from != uuid.Nil && from != to {
		if err := u.portfolio.DeleteNFT(ctx, from, strings.ToLower(evt.NFTContract), evt.TokenID); err != nil {
			return err
		}
	}
	return nil
}

// accountOf resolves a wallet address to its owning account (uuid.Nil when
// the address is not linked to anyone — mint/burn/external parties).
func (u *PortfolioUsecase) accountOf(ctx context.Context, address string) uuid.UUID {
	addr := strings.ToLower(strings.TrimSpace(address))
	if addr == "" || addr == "0x0000000000000000000000000000000000000000" {
		return uuid.Nil
	}
	w, err := u.wallets.GetByAddress(ctx, addr)
	if err != nil {
		if !errors.Is(err, repository.ErrNotFound) {
			log.Printf("portfolio: wallet lookup %s failed: %v", addr, err)
		}
		return uuid.Nil
	}
	return w.AccountID
}

// UpsertOwnedNFT is the §6.1 cron-fallback write path (same shape the M13
// indexer will use). TODO(M13): delete the fallback — never run both.
func (u *PortfolioUsecase) UpsertOwnedNFT(ctx context.Context, accountID uuid.UUID, contract, tokenID string, chainID int64, title, imageURL string) error {
	now := u.now()
	return u.portfolio.Insert(ctx, &entity.PortfolioItem{
		ProfileID: accountID, Kind: entity.PortfolioNFTOwned,
		NFTContract: strings.ToLower(contract), TokenID: tokenID,
		ChainID: chainID, Title: title, ThumbnailURL: imageURL, OccurredAt: &now,
	})
}
