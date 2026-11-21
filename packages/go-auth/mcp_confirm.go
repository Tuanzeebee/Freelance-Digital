package goauth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
)

// HeaderMCPConfirmation carries mcp-server's proof that the user accepted a cost elicitation
// (ADR-060): "<unix>.<hex HMAC-SHA256(MCP_CONFIRM_SECRET, "mcp-confirm\n" quote \n account \n unix)>".
// Only mcp-server and billing hold the secret, so a client holding the user's token cannot
// confirm a quote by itself.
const HeaderMCPConfirmation = "X-MCP-Confirmation"

// MCPConfirmMaxAge bounds how old a confirmation may be.
const MCPConfirmMaxAge = 60 * time.Second

// ErrMCPConfirmation is any missing, malformed, stale or wrong confirmation.
var ErrMCPConfirmation = errors.New("invalid mcp confirmation")

func mcpConfirmMAC(secret []byte, quoteID, accountID uuid.UUID, unix string) []byte {
	m := hmac.New(sha256.New, secret)
	m.Write([]byte("mcp-confirm\n" + quoteID.String() + "\n" + accountID.String() + "\n" + unix))
	return m.Sum(nil)
}

// SignConfirmation builds the header value for one quote and account.
func SignConfirmation(secret []byte, quoteID, accountID uuid.UUID, ts time.Time) string {
	unix := strconv.FormatInt(ts.Unix(), 10)
	return unix + "." + hex.EncodeToString(mcpConfirmMAC(secret, quoteID, accountID, unix))
}

// VerifyConfirmation checks the header for this quote and account, within MCPConfirmMaxAge.
func VerifyConfirmation(secret []byte, header string, quoteID, accountID uuid.UUID, now time.Time) error {
	unix, mac, ok := strings.Cut(header, ".")
	if !ok || len(secret) == 0 {
		return ErrMCPConfirmation
	}
	ts, err := strconv.ParseInt(unix, 10, 64)
	if err != nil {
		return ErrMCPConfirmation
	}
	if age := now.Sub(time.Unix(ts, 0)); age > MCPConfirmMaxAge || age < -MCPConfirmMaxAge {
		return ErrMCPConfirmation
	}
	got, err := hex.DecodeString(mac)
	if err != nil || !hmac.Equal(got, mcpConfirmMAC(secret, quoteID, accountID, unix)) {
		return ErrMCPConfirmation
	}
	return nil
}
