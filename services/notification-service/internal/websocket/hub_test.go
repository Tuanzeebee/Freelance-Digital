package websocket

import (
	"errors"
	"fmt"
	"log"
	"os"
	"runtime"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// fakeConn records writes. Like a real websocket it allows one writer at a time: overlap is set
// when a second write starts before the first returns.
type fakeConn struct {
	got          [][]byte
	fail         bool
	onWrite      func() // runs at the start of each write
	writing      atomic.Int32
	overlap      atomic.Bool
	readDeadline time.Time
}

func (f *fakeConn) SetReadDeadline(t time.Time) error {
	f.readDeadline = t
	return nil
}

// blockLog holds the first log write until release is called; later ones are discarded. Broadcast
// logs a failed write before it evicts the connection, so this holds the eviction back.
func blockLog(t *testing.T) (logged <-chan struct{}, release func()) {
	l, r := make(chan struct{}), make(chan struct{})
	var once sync.Once
	log.SetOutput(writerFunc(func(p []byte) (int, error) {
		once.Do(func() { close(l); <-r })
		return len(p), nil
	}))
	release = sync.OnceFunc(func() { close(r) })
	t.Cleanup(func() { release(); log.SetOutput(os.Stderr) })
	return l, release
}

type writerFunc func([]byte) (int, error)

func (w writerFunc) Write(p []byte) (int, error) { return w(p) }

func waitNoConns(t *testing.T, h *Hub, user string) {
	t.Helper()
	for i := 0; i < 100 && h.Connections(user) != 0; i++ {
		time.Sleep(10 * time.Millisecond)
	}
	if n := h.Connections(user); n != 0 {
		t.Fatalf("%d connections left, want the failed one evicted", n)
	}
}

// Two Broadcasts on one connection, the first write fails. The second must not write (the socket
// is dead), and once the handler's own Unregister returns nothing may still be writing: gofiber
// pools the wrapper then, and the next socket on it may be another account's.
func TestBroadcast_ParallelWithFailedWrite_NoWriteAfterUnregister(t *testing.T) {
	h := NewHub()
	logged, releaseLog := blockLog(t)
	firstStarted, failFirst := make(chan struct{}), make(chan struct{})
	secondStarted, releaseSecond := make(chan struct{}), make(chan struct{})
	var writes atomic.Int32
	c := &fakeConn{fail: true}
	c.onWrite = func() {
		switch writes.Add(1) {
		case 1:
			close(firstStarted)
			<-failFirst
		case 2:
			close(secondStarted)
			<-releaseSecond
		}
	}
	if err := h.Register("u", c); err != nil {
		t.Fatal(err)
	}
	first, second := make(chan struct{}), make(chan struct{})
	go func() { h.Broadcast("u", []byte("first")); close(first) }()
	<-firstStarted
	go func() { h.Broadcast("u", []byte("second")); close(second) }()
	close(failFirst)
	<-logged // the first write has failed; its eviction is held back
	select {
	case <-secondStarted:
	case <-second:
	case <-time.After(time.Second):
		t.Fatal("the second Broadcast neither wrote nor returned")
	}
	releaseLog()
	waitNoConns(t, h, "u")

	h.Unregister("u", c) // the handler's deferred call on its way out
	inFlight := c.writing.Load()
	close(releaseSecond)
	<-first
	<-second
	if inFlight != 0 {
		t.Fatal("a write was still in flight on the connection after Unregister returned")
	}
	if n := writes.Load(); n != 1 {
		t.Fatalf("%d writes, want only the one that failed", n)
	}
}

// A failed write's eviction runs after the handler left and gofiber gave the same wrapper to the
// same account's next socket: that newer registration must survive.
func TestBroadcast_FailedWriteEvictedLate_NewerRegistrationSurvives(t *testing.T) {
	h := NewHub()
	logged, releaseLog := blockLog(t)
	c := &fakeConn{fail: true}
	if err := h.Register("u", c); err != nil {
		t.Fatal(err)
	}
	done := make(chan struct{})
	go func() { h.Broadcast("u", []byte("x")); close(done) }()
	<-logged // the write has failed; its eviction is held back

	h.Unregister("u", c) // the handler exits and the wrapper is pooled...
	c.fail = false
	if err := h.Register("u", c); err != nil { // ...and reused by the same account's next socket
		t.Fatal(err)
	}
	releaseLog()
	<-done

	if n := h.Connections("u"); n != 1 {
		t.Fatalf("%d connections, want the newer registration kept", n)
	}
	h.Broadcast("u", []byte("y"))
	if len(c.got) != 1 {
		t.Fatalf("the newer registration got %d writes, want 1", len(c.got))
	}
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
	// a failed write does not end the handler's read loop, and Close on a hijacked fasthttp conn
	// does nothing: the read deadline is what makes the handler return
	if dead.readDeadline.IsZero() || dead.readDeadline.After(time.Now()) {
		t.Fatalf("read deadline %v, want it set to now so the handler's read loop exits", dead.readDeadline)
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
