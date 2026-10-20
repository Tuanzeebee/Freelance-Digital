package websocket

import (
	"errors"
	"fmt"
	"runtime"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// fakeConn records writes. Like a real websocket it allows one writer at a time: overlap is set
// when a second write starts before the first returns.
type fakeConn struct {
	got     [][]byte
	fail    bool
	onWrite func() // runs at the start of each write
	writing atomic.Int32
	overlap atomic.Bool
}

func (f *fakeConn) WriteMessage(_ int, data []byte) error {
	if f.writing.Add(1) > 1 {
		f.overlap.Store(true)
	}
	defer f.writing.Add(-1)
	if f.onWrite != nil {
		f.onWrite()
	}
	runtime.Gosched() // widen the window a concurrent write would land in
	if f.fail {
		return errors.New("gone")
	}
	f.got = append(f.got, data)
	return nil
}

// Broadcast copies its targets before writing. A socket whose handler exits in that window (its
// Unregister returns, gofiber pools the wrapper for the next connection, maybe another account's)
// must not be written: each fake's write unregisters the other, as that handler would.
func TestBroadcast_ConnUnregisteredMidBroadcast_NotWritten(t *testing.T) {
	h := NewHub()
	a, b := &fakeConn{}, &fakeConn{}
	a.onWrite = func() { h.Unregister("u", b) }
	b.onWrite = func() { h.Unregister("u", a) }
	for _, c := range []*fakeConn{a, b} {
		if err := h.Register("u", c); err != nil {
			t.Fatal(err)
		}
	}
	h.Broadcast("u", []byte("x"))
	if got := len(a.got) + len(b.got); got != 1 {
		t.Fatalf("%d writes, want 1: the connection unregistered first must not be written", got)
	}
}

func TestUnregister_WriteInFlight_WaitsForIt(t *testing.T) {
	h := NewHub()
	started, release := make(chan struct{}), make(chan struct{})
	c := &fakeConn{}
	c.onWrite = func() { close(started); <-release }
	if err := h.Register("u", c); err != nil {
		t.Fatal(err)
	}
	go h.Broadcast("u", []byte("first"))
	<-started

	unregistered := make(chan struct{})
	go func() { h.Unregister("u", c); close(unregistered) }()
	select {
	case <-unregistered:
		t.Fatal("Unregister returned while a write to the connection was still in flight")
	case <-time.After(50 * time.Millisecond):
	}
	close(release)
	select {
	case <-unregistered:
	case <-time.After(time.Second):
		t.Fatal("Unregister did not return after the write finished")
	}

	c.onWrite = nil
	h.Broadcast("u", []byte("second"))
	if len(c.got) != 1 {
		t.Fatalf("connection got %d writes, want only the one in flight before Unregister", len(c.got))
	}
}

func TestRegister_EleventhConnection_ErrTooManyConnections(t *testing.T) {
	h := NewHub()
	for i := 0; i < MaxConnsPerUser; i++ {
		if err := h.Register("u", &fakeConn{}); err != nil {
			t.Fatalf("connection %d: %v", i+1, err)
		}
	}
	extra := &fakeConn{}
	if err := h.Register("u", extra); !errors.Is(err, ErrTooManyConnections) {
		t.Fatalf("connection %d: got %v, want ErrTooManyConnections", MaxConnsPerUser+1, err)
	}
	h.Broadcast("u", []byte("x"))
	if h.Connections("u") != MaxConnsPerUser || len(extra.got) != 0 {
		t.Fatalf("the refused connection must not be kept: %d conns, %d writes", h.Connections("u"), len(extra.got))
	}
	if err := h.Register("other", &fakeConn{}); err != nil {
		t.Fatalf("the cap is per account: %v", err)
	}
}

// Run with -race: Register, Unregister and Broadcast share the map, and concurrent Broadcasts
// share each connection.
func TestBroadcast_ConcurrentWithRegister_RaceFree(t *testing.T) {
	h := NewHub()
	shared := &fakeConn{}
	if err := h.Register("u", shared); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	for i := 0; i < 8; i++ {
		wg.Add(2)
		go func() {
			defer wg.Done()
			for j := 0; j < 50; j++ {
				c := &fakeConn{}
				_ = h.Register("u", c)
				h.Unregister("u", c)
			}
		}()
		go func(i int) {
			defer wg.Done()
			for j := 0; j < 50; j++ {
				h.Broadcast("u", []byte(fmt.Sprintf("%d-%d", i, j)))
			}
		}(i)
	}
	wg.Wait()
	if shared.overlap.Load() {
		t.Fatal("two Broadcasts wrote to one connection at the same time")
	}
	if len(shared.got) != 8*50 {
		t.Fatalf("shared connection got %d messages, want %d", len(shared.got), 8*50)
	}
}

func TestBroadcast_OnlyReachesTheUsersConnections(t *testing.T) {
	h := NewHub()
	a1, a2, b := &fakeConn{}, &fakeConn{}, &fakeConn{}
	h.Register("user-a", a1)
	h.Register("user-a", a2)
	h.Register("user-b", b)

	h.Broadcast("user-a", []byte("hello"))

	if len(a1.got) != 1 || len(a2.got) != 1 {
		t.Fatalf("both user-a conns must receive: %d %d", len(a1.got), len(a2.got))
	}
	if len(b.got) != 0 {
		t.Fatal("user-b must not receive user-a notifications")
	}
}

func TestBroadcast_NoConnections_IsSilent(t *testing.T) {
	NewHub().Broadcast("nobody", []byte("x")) // must not panic
}

func TestBroadcast_EvictsDeadConnections(t *testing.T) {
	h := NewHub()
	dead := &fakeConn{fail: true}
	h.Register("u", dead)
	h.Broadcast("u", []byte("x"))
	if h.Connections("u") != 0 {
		t.Fatal("dead connection must be evicted")
	}
}

func TestUnregister_DropsConnection(t *testing.T) {
	h := NewHub()
	c := &fakeConn{}
	h.Register("u", c)
	h.Unregister("u", c)
	h.Broadcast("u", []byte("x"))
	if len(c.got) != 0 {
		t.Fatal("unregistered connection must not receive")
	}
}
