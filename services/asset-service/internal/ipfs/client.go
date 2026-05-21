package ipfs

import "context"

// Client uploads file bytes to IPFS and returns the resulting CID.
type Client interface {
	Add(ctx context.Context, data []byte) (cid string, err error)
}
