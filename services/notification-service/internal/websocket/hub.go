// Package websocket fans notifications out to connected clients per user.
package websocket

import (
	"log"
	"sync"
)

// Conn is the write surface of a websocket connection (satisfied by
// *websocket.Conn from gofiber/websocket; fakes in tests).
type Conn interface {
	WriteMessage(messageType int, data []byte) error
}

// TextMessage mirrors the websocket text opcode without importing the lib here.
const TextMessage = 1

// Hub tracks live connections per user id and broadcasts payloads to them.
type Hub struct {
	mu    sync.RWMutex
	conns map[string]map[Conn]struct{}
}

// NewHub returns an empty Hub.
func NewHub() *Hub {
	return &Hub{conns: make(map[string]map[Conn]struct{})}
}

// Register adds a connection for the user.
func (h *Hub) Register(userID string, c Conn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.conns[userID] == nil {
		h.conns[userID] = make(map[Conn]struct{})
	}
	h.conns[userID][c] = struct{}{}
}

// Unregister removes a connection; empty user buckets are dropped.
func (h *Hub) Unregister(userID string, c Conn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.conns[userID], c)
	if len(h.conns[userID]) == 0 {
		delete(h.conns, userID)
	}
}

// Broadcast sends payload to every live connection of the user. Write errors
// evict the connection (client gone; its read loop cleans up too).
func (h *Hub) Broadcast(userID string, payload []byte) {
	h.mu.RLock()
	targets := make([]Conn, 0, len(h.conns[userID]))
	for c := range h.conns[userID] {
		targets = append(targets, c)
	}
	h.mu.RUnlock()

	for _, c := range targets {
		if err := c.WriteMessage(TextMessage, payload); err != nil {
			log.Printf("ws write to %s failed, evicting: %v", userID, err)
			h.Unregister(userID, c)
		}
	}
}

// Connections reports how many live connections a user has (used by tests).
func (h *Hub) Connections(userID string) int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.conns[userID])
}
