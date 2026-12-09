// Package filescan talks to clamd (ClamAV daemon) over its INSTREAM protocol:
// "zINSTREAM\0", then chunks each prefixed by a 4-byte big-endian length,
// terminated by a zero-length chunk. Reply: "stream: OK" or
// "stream: <signature> FOUND".
package filescan

import (
	"bufio"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"net"
	"strings"
	"time"
)

// ErrSizeLimit means the stream exceeded clamd's StreamMaxLength — a property
// of the upload, not a transient failure.
var ErrSizeLimit = errors.New("filescan: stream exceeds clamd size limit")

// Result of a scan. Infected is false with an empty Signature when clean.
type Result struct {
	Infected  bool
	Signature string
}

// Heuristic reports a match from ClamAV's heuristic engine (encrypted archive,
// macro heuristics, ...) rather than a known-malware signature.
func (r Result) Heuristic() bool { return strings.HasPrefix(r.Signature, "Heuristics.") }

// Clamd scans streams via a clamd TCP endpoint.
type Clamd struct {
	Addr    string
	Timeout time.Duration
}

// Scan streams r to clamd and reports whether a signature matched.
func (c *Clamd) Scan(ctx context.Context, r io.Reader) (Result, error) {
	timeout := c.Timeout
	if timeout == 0 {
		timeout = 5 * time.Minute
	}
	d := net.Dialer{Timeout: 10 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", c.Addr)
	if err != nil {
		return Result{}, fmt.Errorf("filescan.Clamd: dial: %w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(timeout))

	if _, err := conn.Write([]byte("zINSTREAM\x00")); err != nil {
		return Result{}, fmt.Errorf("filescan.Clamd: %w", err)
	}
	buf := make([]byte, 64<<10)
	var size [4]byte
	for {
		n, rerr := r.Read(buf)
		if n > 0 {
			binary.BigEndian.PutUint32(size[:], uint32(n)) // #nosec G115 -- n ≤ len(buf) = 64KiB
			if _, err := conn.Write(size[:]); err != nil {
				return c.readReply(conn, err)
			}
			if _, err := conn.Write(buf[:n]); err != nil {
				return c.readReply(conn, err)
			}
		}
		if rerr == io.EOF {
			break
		}
		if rerr != nil {
			return Result{}, fmt.Errorf("filescan.Clamd: read input: %w", rerr)
		}
	}
	if _, err := conn.Write([]byte{0, 0, 0, 0}); err != nil {
		return c.readReply(conn, err)
	}
	return c.readReply(conn, nil)
}

// readReply parses clamd's answer. clamd closes the socket early when the
// size limit is hit, so a write error is resolved by reading its reply.
// Version returns clamd's engine and signature database version ("ClamAV 1.4.3/27843/<date>"),
// so a scan result can say which signatures it was checked against.
func (c *Clamd) Version(ctx context.Context) (string, error) {
	d := net.Dialer{Timeout: 10 * time.Second}
	conn, err := d.DialContext(ctx, "tcp", c.Addr)
	if err != nil {
		return "", fmt.Errorf("filescan.Clamd.Version: dial: %w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(30 * time.Second))
	if _, err := conn.Write([]byte("zVERSION\x00")); err != nil {
		return "", fmt.Errorf("filescan.Clamd.Version: %w", err)
	}
	line, _ := bufio.NewReader(io.LimitReader(conn, 1024)).ReadString(0)
	line = strings.TrimSpace(strings.TrimRight(line, "\x00\n"))
	if line == "" {
		return "", fmt.Errorf("filescan.Clamd.Version: empty reply")
	}
	return line, nil
}

func (c *Clamd) readReply(conn net.Conn, writeErr error) (Result, error) {
	line, err := bufio.NewReader(conn).ReadString(0)
	line = strings.TrimRight(line, "\x00\n")
	if line == "" {
		if writeErr != nil {
			return Result{}, fmt.Errorf("filescan.Clamd: write: %w", writeErr)
		}
		return Result{}, fmt.Errorf("filescan.Clamd: empty reply: %w", err)
	}
	return parseReply(line)
}

func parseReply(line string) (Result, error) {
	body := strings.TrimSpace(strings.TrimPrefix(line, "stream:"))
	switch {
	case body == "OK":
		return Result{}, nil
	case strings.HasSuffix(body, " FOUND"):
		return Result{Infected: true, Signature: strings.TrimSuffix(body, " FOUND")}, nil
	case strings.Contains(body, "size limit exceeded"):
		return Result{}, ErrSizeLimit
	default:
		return Result{}, fmt.Errorf("filescan.Clamd: unexpected reply %q", line)
	}
}
