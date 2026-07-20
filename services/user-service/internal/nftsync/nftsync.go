// Package nftsync is the TEMPORARY §6.1 fallback that fills
// portfolio_items(nft_owned) by polling a public chain API every few minutes
// until the Module 13 indexer ships.
//
// TODO(M13): DELETE this package when the indexer publishes nft.transferred —
// the two must never run side by side (02 spec §12: duplicate writes).
package nftsync

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"time"

	"github.com/google/uuid"
)

// OwnedNFT is one token a wallet currently holds.
type OwnedNFT struct {
	Contract string
	TokenID  string
	Title    string
	ImageURL string
}

// Fetcher lists a wallet's NFTs from an external source.
type Fetcher interface {
	OwnedNFTs(ctx context.Context, address string, chainID int64) ([]OwnedNFT, error)
}

// GlacierFetcher reads ERC-721 balances from AvaCloud's public Glacier API
// (Avalanche C-Chain, D1: Fuji 43113 / mainnet 43114). No API key required
// for light rate limits — fine for a dev fallback, not for production scale.
type GlacierFetcher struct {
	BaseURL string // default https://glacier-api.avax.network
	Client  *http.Client
}

type glacierResp struct {
	Erc721TokenBalances []struct {
		Address  string `json:"address"`
		TokenID  string `json:"tokenId"`
		Name     string `json:"name"`
		Metadata struct {
			ImageURI string `json:"imageUri"`
		} `json:"metadata"`
	} `json:"erc721TokenBalances"`
	NextPageToken string `json:"nextPageToken"`
}

// OwnedNFTs pages through balances:listErc721 (max 5 pages defensively).
func (g *GlacierFetcher) OwnedNFTs(ctx context.Context, address string, chainID int64) ([]OwnedNFT, error) {
	base := g.BaseURL
	if base == "" {
		base = "https://glacier-api.avax.network"
	}
	client := g.Client
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}

	var out []OwnedNFT
	pageToken := ""
	for page := 0; page < 5; page++ {
		u := fmt.Sprintf("%s/v1/chains/%d/addresses/%s/balances:listErc721?pageSize=100", base, chainID, url.PathEscape(address))
		if pageToken != "" {
			u += "&pageToken=" + url.QueryEscape(pageToken)
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
		if err != nil {
			return nil, fmt.Errorf("nftsync: %w", err)
		}
		resp, err := client.Do(req)
		if err != nil {
			return nil, fmt.Errorf("nftsync: %w", err)
		}
		body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
		_ = resp.Body.Close()
		if err != nil {
			return nil, fmt.Errorf("nftsync: read: %w", err)
		}
		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("nftsync: glacier status %d", resp.StatusCode)
		}
		var doc glacierResp
		if err := json.Unmarshal(body, &doc); err != nil {
			return nil, fmt.Errorf("nftsync: decode: %w", err)
		}
		for _, t := range doc.Erc721TokenBalances {
			out = append(out, OwnedNFT{
				Contract: t.Address, TokenID: t.TokenID,
				Title: t.Name, ImageURL: t.Metadata.ImageURI,
			})
		}
		if doc.NextPageToken == "" {
			break
		}
		pageToken = doc.NextPageToken
	}
	return out, nil
}

// Wallet is the minimal linked-wallet view the syncer needs.
type Wallet struct {
	AccountID uuid.UUID
	Address   string
	ChainID   int64
}

// Deps decouples the syncer from repository/usecase types.
type Deps struct {
	Fetch Fetcher
	// ListWallets pages the linked wallets to poll.
	ListWallets func(ctx context.Context, limit, offset int) ([]Wallet, error)
	// Upsert writes one owned NFT (idempotent).
	Upsert func(ctx context.Context, accountID uuid.UUID, contract, tokenID string, chainID int64, title, imageURL string) error
}

// Syncer polls every Interval. It is deliberately dumb: full refresh of
// additions only (no removal detection) — good enough for a dev fallback.
type Syncer struct {
	deps     Deps
	interval time.Duration
}

// NewSyncer builds a Syncer (default interval 5m per §6.1).
func NewSyncer(deps Deps, interval time.Duration) *Syncer {
	if interval <= 0 {
		interval = 5 * time.Minute
	}
	return &Syncer{deps: deps, interval: interval}
}

// Run blocks until ctx is done. Call in a goroutine.
func (s *Syncer) Run(ctx context.Context) {
	log.Printf("nftsync: fallback ACTIVE every %s — remove when the M13 indexer ships", s.interval)
	ticker := time.NewTicker(s.interval)
	defer ticker.Stop()
	s.SyncOnce(ctx) // first pass immediately
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.SyncOnce(ctx)
		}
	}
}

// SyncOnce walks all linked wallets once and upserts their NFTs.
func (s *Syncer) SyncOnce(ctx context.Context) {
	const pageSize = 200
	for offset := 0; ; offset += pageSize {
		wallets, err := s.deps.ListWallets(ctx, pageSize, offset)
		if err != nil {
			log.Printf("nftsync: list wallets: %v", err)
			return
		}
		if len(wallets) == 0 {
			return
		}
		for _, w := range wallets {
			nfts, err := s.deps.Fetch.OwnedNFTs(ctx, w.Address, w.ChainID)
			if err != nil {
				log.Printf("nftsync: fetch %s: %v", w.Address, err)
				continue
			}
			for _, n := range nfts {
				if err := s.deps.Upsert(ctx, w.AccountID, n.Contract, n.TokenID, w.ChainID, n.Title, n.ImageURL); err != nil {
					log.Printf("nftsync: upsert %s/%s: %v", n.Contract, n.TokenID, err)
				}
			}
		}
		if len(wallets) < pageSize {
			return
		}
	}
}
