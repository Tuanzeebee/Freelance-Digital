package websocket

// Hub manages real-time WebSocket subscriptions per user.
type Hub interface {
	Broadcast(userID string, payload []byte)
}
