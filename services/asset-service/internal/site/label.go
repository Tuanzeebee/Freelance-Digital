package site

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base32"
	"encoding/binary"
	"errors"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
)

// A session label is the first DNS label of a session's host, <label>.<PREVIEW_SITE_DOMAIN>
// (spec 4.2): base32(preview_id[16] ‖ publication[4] ‖ expires[4] ‖ nonce[4] ‖ HMAC-SHA256(key, …)[:8]),
// lower case, 58 characters (a DNS label holds 63). asset-service makes it, preview-gateway reads
// it; only they hold the key. Every session is its own origin, so pages of two sessions never share
// storage, and a label stops when the preview's publication moves or it expires. The random nonce
// keeps two sessions of one preview opened in the same second apart; a 64-bit tag is enough for a
// bearer that lives 15 minutes and is only checked online.

// LabelLen is the length of every label.
const LabelLen = 58

var labelEncoding = base32.StdEncoding.WithPadding(base32.NoPadding)

var (
	// ErrLabel: not a label made with this key (wrong length, alphabet or MAC).
	ErrLabel = errors.New("site: invalid session label")
	// ErrExpired: a genuine label past its time.
	ErrExpired = errors.New("site: session label expired")
)

// Grant is what a valid label says.
type Grant struct {
	PreviewID   uuid.UUID
	Publication uint32
	Expires     time.Time
}

func labelMAC(key, payload []byte) []byte {
	m := hmac.New(sha256.New, key)
	m.Write([]byte("prova-site-label-v2\x00"))
	m.Write(payload)
	return m.Sum(nil)[:8]
}

// NewLabel makes the label of a session.
func NewLabel(key []byte, previewID uuid.UUID, publication uint32, expires time.Time) string {
	raw := make([]byte, 0, 36)
	raw = append(raw, previewID[:]...)
	raw = binary.BigEndian.AppendUint32(raw, publication)
	raw = binary.BigEndian.AppendUint32(raw, uint32(expires.Unix())) // #nosec G115 -- seconds fit uint32 until 2106
	raw = append(raw, make([]byte, 4)...)
	_, _ = rand.Read(raw[24:28]) // never fails (crypto/rand panics instead)
	raw = append(raw, labelMAC(key, raw)...)
	return strings.ToLower(labelEncoding.EncodeToString(raw))
}

// ParseLabel checks a label (any case: hosts are case-insensitive) in constant time and returns
// what it grants; ErrExpired once now reaches its expiry.
func ParseLabel(key []byte, label string, now time.Time) (Grant, error) {
	if len(label) != LabelLen {
		return Grant{}, ErrLabel
	}
	raw, err := labelEncoding.DecodeString(strings.ToUpper(label))
	if err != nil || len(raw) != 36 || !hmac.Equal(raw[28:], labelMAC(key, raw[:28])) {
		return Grant{}, ErrLabel
	}
	g := Grant{PreviewID: uuid.UUID(raw[:16]), Publication: binary.BigEndian.Uint32(raw[16:20]),
		Expires: time.Unix(int64(binary.BigEndian.Uint32(raw[20:24])), 0)}
	if !now.Before(g.Expires) {
		return Grant{}, ErrExpired
	}
	return g, nil
}

// CleanPath turns the escaped path of a gateway request into the name of a shipped file: "/" and
// directories mean their index.html. Encoded dots, slashes, backslashes and NUL, "..", ".", empty
// segments and anything Drop would leave out are refused, so a request can only name a file the
// worker could have shipped.
func CleanPath(escaped string) (string, bool) {
	low := strings.ToLower(escaped)
	for _, bad := range []string{"%2e", "%2f", "%5c", "%00"} {
		if strings.Contains(low, bad) {
			return "", false
		}
	}
	p, err := url.PathUnescape(escaped)
	if err != nil || strings.ContainsAny(p, "\\\x00") || strings.Contains(p, "//") {
		return "", false
	}
	p = strings.TrimPrefix(p, "/")
	if p == "" || strings.HasSuffix(p, "/") {
		p += "index.html"
	}
	for _, seg := range strings.Split(p, "/") {
		if seg == "" || seg == "." || seg == ".." {
			return "", false
		}
	}
	if Drop(p) != "" {
		return "", false
	}
	return p, true
}
