package filescan

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"io"
	"net"
	"strings"
	"testing"
)

// fakeClamd speaks enough INSTREAM to verify the framing: it reassembles the
// chunks and answers FOUND when the stream contains the EICAR marker.
func fakeClamd(t *testing.T, limit int) (addr string, got *bytes.Buffer) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	got = &bytes.Buffer{}
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			func() {
				defer conn.Close()
				cmd := make([]byte, len("zINSTREAM\x00"))
				if _, err := io.ReadFull(conn, cmd); err != nil || string(cmd) != "zINSTREAM\x00" {
					return
				}
				got.Reset()
				var size [4]byte
				for {
					if _, err := io.ReadFull(conn, size[:]); err != nil {
						return
					}
					n := binary.BigEndian.Uint32(size[:])
					if n == 0 {
						break
					}
					if _, err := io.CopyN(got, conn, int64(n)); err != nil {
						return
					}
					if limit > 0 && got.Len() > limit {
						_, _ = conn.Write([]byte("INSTREAM size limit exceeded. ERROR\x00"))
						return
					}
				}
				reply := "stream: OK\x00"
				if strings.Contains(got.String(), "EICAR-STANDARD-ANTIVIRUS-TEST-FILE") {
					reply = "stream: Win.Test.EICAR_HDB-1 FOUND\x00"
				}
				_, _ = conn.Write([]byte(reply))
			}()
		}
	}()
	return ln.Addr().String(), got
}

func TestClamd_CleanStream_OKAndFramedIntact(t *testing.T) {
	addr, got := fakeClamd(t, 0)
	payload := bytes.Repeat([]byte("clean data "), 20000) // > one 64 KiB chunk
	res, err := (&Clamd{Addr: addr}).Scan(context.Background(), bytes.NewReader(payload))
	if err != nil || res.Infected {
		t.Fatalf("want clean, got %+v %v", res, err)
	}
	if !bytes.Equal(got.Bytes(), payload) {
		t.Fatal("clamd received a different stream than was sent")
	}
}

func TestClamd_EICAR_Infected(t *testing.T) {
	addr, _ := fakeClamd(t, 0)
	eicar := `X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*`
	res, err := (&Clamd{Addr: addr}).Scan(context.Background(), strings.NewReader(eicar))
	if err != nil || !res.Infected || res.Signature != "Win.Test.EICAR_HDB-1" {
		t.Fatalf("want infected, got %+v %v", res, err)
	}
}

func TestClamd_SizeLimit_ReportedAsErrSizeLimit(t *testing.T) {
	addr, _ := fakeClamd(t, 100)
	_, err := (&Clamd{Addr: addr}).Scan(context.Background(), bytes.NewReader(make([]byte, 200<<10)))
	if !errors.Is(err, ErrSizeLimit) {
		t.Fatalf("want ErrSizeLimit, got %v", err)
	}
}

func TestClamd_Unreachable_IsError(t *testing.T) {
	if _, err := (&Clamd{Addr: "127.0.0.1:1"}).Scan(context.Background(), strings.NewReader("x")); err == nil {
		t.Fatal("want dial error")
	}
}

func TestResult_HeuristicPrefix_DetectedOnlyForHeuristics(t *testing.T) {
	if !(Result{Infected: true, Signature: "Heuristics.Encrypted.Zip"}).Heuristic() {
		t.Fatal("want heuristic")
	}
	if (Result{Infected: true, Signature: "Win.Test.EICAR_HDB-1"}).Heuristic() {
		t.Fatal("eicar is not heuristic")
	}
}
