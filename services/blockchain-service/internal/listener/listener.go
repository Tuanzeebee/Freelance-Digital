package listener

import "context"

// Listener subscribes to on-chain events (AssetRegistered, Transferred) and
// publishes them to the internal event bus.
type Listener interface {
	Start(ctx context.Context) error
	Stop() error
}
