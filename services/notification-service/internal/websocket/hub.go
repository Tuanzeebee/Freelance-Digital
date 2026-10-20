// Package websocket fans notifications out to connected clients per user.
package websocket

import (
	"errors"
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

// MaxConnsPerUser caps the live sockets of one account (spec D11); the handler closes the next
// one with code 4008.
const MaxConnsPerUser = 10

// ErrTooManyConnections is Register's answer once an account has MaxConnsPerUser sockets.
var ErrTooManyConnections = errors.New("websocket: too many connections for this account")

// Hub tracks live connections per user id and broadcasts payloads to them.
type Hub struct {
	mu    sync.RWMutex
	conns map[string]map[Conn]*entry
}

// entry is one registered connection. mu serialises its writes (a websocket allows one writer at
// a time, and Broadcasts may run in parallel); gone, set by Unregister under mu, stops every later
// write. gofiber pools its connection wrappers, so once the handler has unregistered and returned,
// the same wrapper may carry another account's socket.
type entry struct {
	mu   sync.Mutex
	gone bool
}

// NewHub returns an empty Hub.
func NewHub() *Hub {
	return &Hub{conns: make(map[string]map[Conn]*entry)}
}

// Register adds a connection for the user, or returns ErrTooManyConnections when the user already
// has MaxConnsPerUser.
func (h *Hub) Register(userID string, c Conn) error {
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.conns[userID]) >= MaxConnsPerUser {
		return ErrTooManyConnections
	}
	if h.conns[userID] == nil {
		h.conns[userID] = make(map[Conn]*entry)
	}
	h.conns[userID][c] = &entry{}
	return nil
}

// Unregister removes a connection; empty user buckets are dropped. It waits for a write already
// in flight on the connection, and no write starts after it returns.
func (h *Hub) Unregister(userID string, c Conn) {
	h.mu.Lock()
	e := h.conns[userID][c]
	delete(h.conns[userID], c)
	if len(h.conns[userID]) == 0 {
		delete(h.conns, userID)
	}
	h.mu.Unlock()
	if e != nil {
		e.mu.Lock()
		e.gone = true
		e.mu.Unlock()
	}
}

// Broadcast sends payload to every live connection of the user. Write errors
// evict the connection (client gone; its read loop cleans up too).
func (h *Hub) Broadcast(userID string, payload []byte) {
	type target struct {
		c Conn
		e *entry
	}
	h.mu.RLock()
	targets := make([]target, 0, len(h.conns[userID]))
	for c, e := range h.conns[userID] {
		targets = append(targets, target{c, e})
	}
	h.mu.RUnlock()

	for _, t := range targets {
		t.e.mu.Lock()
		if t.e.gone { // unregistered since the copy above: the wrapper may now be someone else's
			t.e.mu.Unlock()
			continue
		}
		err := t.c.WriteMessage(TextMessage, payload)
		t.e.mu.Unlock()
		if err != nil {
			log.Printf("ws write to %s failed, evicting: %v", userID, err)
			h.Unregister(userID, t.c)
		}
	}
}

// Connections reports how many live connections a user has (used by tests).
func (h *Hub) Connections(userID string) int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.conns[userID])
}
