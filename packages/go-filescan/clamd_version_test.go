package filescan

import (
	"context"
	"io"
	"net"
	"testing"
)

// fakeVersion answers one zVERSION with reply.
func fakeVersion(t *testing.T, reply string) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	go func() {
		conn, err := ln.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		cmd := make([]byte, len("zVERSION\x00"))
		if _, err := io.ReadFull(conn, cmd); err != nil || string(cmd) != "zVERSION\x00" {
			return
		}
		_, _ = conn.Write([]byte(reply))
	}()
	return ln.Addr().String()
}

func TestClamdVersion_Parses(t *testing.T) {
	addr := fakeVersion(t, "ClamAV 1.4.3/27843/Mon Dec  1 09:30:00 2026\x00")
	v, err := (&Clamd{Addr: addr}).Version(context.Background())
	if err != nil || v != "ClamAV 1.4.3/27843/Mon Dec  1 09:30:00 2026" {
		t.Fatalf("%q %v", v, err)
	}
}

func TestClamdVersion_EmptyOrDown_Error(t *testing.T) {
	if _, err := (&Clamd{Addr: fakeVersion(t, "\x00")}).Version(context.Background()); err == nil {
		t.Fatal("empty reply accepted")
	}
	if _, err := (&Clamd{Addr: "127.0.0.1:1"}).Version(context.Background()); err == nil {
		t.Fatal("no daemon, no error")
	}
}
