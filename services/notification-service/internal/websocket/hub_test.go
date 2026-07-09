package websocket

import (
	"errors"
	"testing"
)

type fakeConn struct {
	got  [][]byte
	fail bool
}

func (f *fakeConn) WriteMessage(_ int, data []byte) error {
	if f.fail {
		return errors.New("gone")
	}
	f.got = append(f.got, data)
	return nil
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
