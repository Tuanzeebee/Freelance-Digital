package entity

import (
	"time"

	"github.com/google/uuid"
)

// Receipt levels (spec 2026-12-01 §6).
const (
	LevelIntegrity = "L1_INTEGRITY"
	LevelChecks    = "L2_CHECKS"
	LevelRender    = "P1_RENDER"
)

// Receipt is one signed evidence record in an asset's hash chain. JWS is the only truth;
// the other fields are indexes over it.
type Receipt struct {
	ID          uuid.UUID
	AssetID     uuid.UUID
	Seq         int
	Level       string
	ContentHash string
	FileRoot    []byte
	Dedupe      string // on-chain id for L1, empty for L2, preview id for P1
	Kid         string
	JWS         string
	PrevHash    []byte // nil for seq 1
	EventHash   []byte
	CreatedAt   time.Time
}

// CatalogueStats is the byte-identical file check against other sellers' assets on Prova.
type CatalogueStats struct {
	FilesChecked   int64 // files of this asset at or above the size floor
	MatchedFiles   int64 // of those, files found in another seller's live asset
	MatchedBytes   int64
	CommonIgnored  int64 // files found in assets of commonOwners or more owners: ignored, counted
	AssetsCompared int64 // other sellers' live assets with a file list
	MatchedAssets  []uuid.UUID
}

// AnchorBatch is one Merkle root over receipt event hashes, written on chain by blockchain-service.
type AnchorBatch struct {
	ID          uuid.UUID
	MerkleRoot  []byte
	LeafCount   int
	Status      string // PENDING | ANCHORED | FAILED
	RequestedAt time.Time
	ChainID     int64
	TxHash      string
	BlockNumber int64
	AnchoredBy  string
	AnchoredAt  *time.Time
}

// ReceiptAnchor is where one receipt's event hash sits: its batch and its position in it.
type ReceiptAnchor struct {
	Batch     AnchorBatch
	LeafIndex int
	Leaves    [][]byte // every event hash of the batch, in leaf order (to rebuild the proof)
}
