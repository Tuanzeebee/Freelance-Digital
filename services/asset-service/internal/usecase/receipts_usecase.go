package usecase

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"log"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
)

// EvidenceReader is the read side of the evidence tables the report and the public receipts use.
type EvidenceReader interface {
	List(ctx context.Context, assetID uuid.UUID) ([]entity.Receipt, error)
	ReceiptAnchors(ctx context.Context, assetID uuid.UUID) (map[uuid.UUID]*entity.ReceiptAnchor, error)
	CatalogueMatches(ctx context.Context, assetID, ownerID uuid.UUID, minSize int64, commonOwners int) (entity.CatalogueStats, error)
}

// SetEvidence turns on receipt-backed reports (EVIDENCE_ENABLED). keys are the published receipt
// keys; a receipt that does not verify against them is never used.
func (u *MarketUsecase) SetEvidence(r EvidenceReader, keys map[string]ed25519.PublicKey, explorerBase string) {
	u.evidence, u.evidenceKeys, u.explorerBase = r, keys, strings.TrimRight(explorerBase, "/")
}

// receiptScheme tells a third party how to check the receipts with nothing but this response.
const receiptScheme = "jws = compact EdDSA (Ed25519), header {alg:EdDSA, typ:prova-evidence+jwt, kid}, " +
	"kid = first 16 hex of sha256(public key), keys at GET /api/v1/assets/receipt-keys; " +
	"event_hash = sha256(prev_hash || sha256(jws)); anchor: leaf = sha256(0x00 || event_hash), " +
	"node = sha256(0x01 || left || right), odd node promoted; the anchor tx data is the merkle root"

// ReceiptsView is GET /assets/:id/receipts: everything needed to check the receipts without Prova.
type ReceiptsView struct {
	Scheme   string          `json:"scheme"`
	Receipts []PublicReceipt `json:"receipts"`
}

// PublicReceipt is one receipt exactly as signed and chained, with its anchoring proof.
type PublicReceipt struct {
	ID        string         `json:"id"`
	Level     string         `json:"level"`
	Seq       int            `json:"seq"`
	JWS       string         `json:"jws"`
	PrevHash  string         `json:"prev_hash"`
	EventHash string         `json:"event_hash"`
	CreatedAt time.Time      `json:"created_at"`
	Anchor    *ReceiptAnchor `json:"anchor"` // null until batched
}

// ReceiptAnchor is where a receipt's event hash sits in an anchored Merkle root.
type ReceiptAnchor struct {
	Status      string      `json:"status"` // pending | anchored | failed
	MerkleRoot  string      `json:"merkle_root"`
	LeafIndex   int         `json:"leaf_index"`
	LeafCount   int         `json:"leaf_count"`
	Proof       []ProofNode `json:"proof"`
	ChainID     int64       `json:"chain_id,omitempty"`
	TxHash      string      `json:"tx_hash,omitempty"`
	BlockNumber int64       `json:"block_number,omitempty"`
	AnchoredBy  string      `json:"anchored_by,omitempty"`
	ExplorerURL string      `json:"explorer_url,omitempty"`
}

// ProofNode is a sibling hash; Side is where it sits ("left" | "right").
type ProofNode struct {
	Hash string `json:"hash"`
	Side string `json:"side"`
}

// JWK is one published receipt key (RFC 8037 OKP).
type JWK struct {
	Kid string `json:"kid"`
	Kty string `json:"kty"`
	Crv string `json:"crv"`
	X   string `json:"x"`
}

// ReceiptKeys lists the published keys, rotated-out ones included; empty with evidence off.
func (u *MarketUsecase) ReceiptKeys() []JWK {
	out := []JWK{}
	for kid, k := range u.evidenceKeys {
		out = append(out, JWK{Kid: kid, Kty: "OKP", Crv: "Ed25519", X: base64.RawURLEncoding.EncodeToString(k)})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Kid < out[j].Kid })
	return out
}

// Receipts returns an asset's receipts in chain order with their proofs. Who may read them follows
// the report. The payloads hold the bundle hash, file root and counts, never account ids or
// per-file hashes.
func (u *MarketUsecase) Receipts(ctx context.Context, viewer *uuid.UUID, moderator bool, id uuid.UUID) (*ReceiptsView, error) {
	a, err := u.reportable(ctx, viewer, moderator, id)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Receipts: %w", err)
	}
	out := &ReceiptsView{Scheme: receiptScheme, Receipts: []PublicReceipt{}}
	if u.evidence == nil {
		return out, nil
	}
	list, anchors, err := u.receiptRows(ctx, a.ID)
	if err != nil {
		return nil, fmt.Errorf("MarketUsecase.Receipts: %w", err)
	}
	for _, r := range list {
		p := PublicReceipt{ID: r.ID.String(), Level: r.Level, Seq: r.Seq, JWS: r.JWS, PrevHash: hex.EncodeToString(r.PrevHash),
			EventHash: hex.EncodeToString(r.EventHash), CreatedAt: r.CreatedAt}
		if an := anchors[r.ID]; an != nil {
			p.Anchor = u.anchorView(an)
		}
		out.Receipts = append(out.Receipts, p)
	}
	return out, nil
}

func (u *MarketUsecase) receiptRows(ctx context.Context, id uuid.UUID) ([]entity.Receipt, map[uuid.UUID]*entity.ReceiptAnchor, error) {
	list, err := u.evidence.List(ctx, id)
	if err != nil {
		return nil, nil, err
	}
	anchors, err := u.evidence.ReceiptAnchors(ctx, id)
	if err != nil {
		return nil, nil, err
	}
	return list, anchors, nil
}

func (u *MarketUsecase) anchorView(an *entity.ReceiptAnchor) *ReceiptAnchor {
	_, proofs := evidence.RootAndProofs(an.Leaves)
	v := &ReceiptAnchor{Status: strings.ToLower(an.Batch.Status), MerkleRoot: hex.EncodeToString(an.Batch.MerkleRoot),
		LeafIndex: an.LeafIndex, LeafCount: an.Batch.LeafCount, Proof: []ProofNode{}, ChainID: an.Batch.ChainID,
		TxHash: an.Batch.TxHash, BlockNumber: an.Batch.BlockNumber, AnchoredBy: an.Batch.AnchoredBy}
	if an.LeafIndex < len(proofs) {
		for _, s := range proofs[an.LeafIndex] {
			side := "right"
			if s.Left {
				side = "left"
			}
			v.Proof = append(v.Proof, ProofNode{Hash: hex.EncodeToString(s.Hash), Side: side})
		}
	}
	if v.TxHash != "" && u.explorerBase != "" {
		v.ExplorerURL = u.explorerBase + "/tx/" + v.TxHash
	}
	return v
}

// applyReceipts replaces derived lines with the latest verified receipts for the current bundle
// hash. A receipt that does not verify, or that names another hash, is never used.
func (u *MarketUsecase) applyReceipts(ctx context.Context, a *entity.Asset, v *entity.Verification, moderator bool) error {
	list, anchors, err := u.receiptRows(ctx, a.ID)
	if err != nil {
		return err
	}
	if a.OriginalKey != "" {
		v.EvidenceStatus = "pending"
	}
	var l1, l2 *evidence.Claims
	var l1ID, l2ID string
	for _, r := range list {
		sum := entity.ReceiptSummary{ID: r.ID.String(), Level: r.Level, Seq: r.Seq, CreatedAt: r.CreatedAt, AnchorStatus: "unanchored"}
		if an := anchors[r.ID]; an != nil {
			sum.AnchorStatus, sum.TxHash = strings.ToLower(an.Batch.Status), an.Batch.TxHash
		}
		v.Receipts = append(v.Receipts, sum)
		if r.ContentHash != a.ContentHash {
			continue
		}
		c, err := evidence.Verify(u.evidenceKeys, r.JWS)
		if err != nil || c.Subject.ContentHash != a.ContentHash || c.Subject.AssetID != a.ID.String() {
			log.Printf("SECURITY: receipt %s of asset %s does not verify; not used", r.ID, a.ID)
			continue
		}
		switch r.Level { // list is in chain order: the latest one wins
		case entity.LevelIntegrity:
			l1, l1ID = c, r.ID.String()
		case entity.LevelChecks:
			l2, l2ID = c, r.ID.String()
		}
	}
	replace := func(c *evidence.Claims, id string) {
		for _, rc := range c.Checks {
			rc.ReceiptID, rc.Legacy = id, false
			for i := range v.Checks {
				if v.Checks[i].ID == rc.ID {
					v.Checks[i] = rc
				}
			}
		}
	}
	if l1 != nil {
		replace(l1, l1ID)
		v.FileRoot = l1.Subject.FileRoot
		failed := len(l1.Checks) > 0 && l1.Checks[0].Status == entity.CheckFailed
		if l2 != nil || failed { // a failed L1 is complete evidence on its own (no L2 follows)
			v.EvidenceStatus = "available"
		}
	}
	if l2 != nil {
		replace(l2, l2ID)
	}
	if moderator {
		s, err := u.evidence.CatalogueMatches(ctx, a.ID, a.OwnerID, catalogueMinFileBytes, catalogueCommonOwners)
		if err != nil {
			return err
		}
		v.CatalogueMatches = s.MatchedAssets
	}
	return nil
}
