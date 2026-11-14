// Package push sends data messages to phones through the FCM HTTP v1 API (ADR-046). The OAuth2
// token is minted from the service-account key with the standard library: no Firebase SDK.
package push

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

// ErrUnregistered means FCM no longer knows the token: the app was removed or its data cleared.
var ErrUnregistered = errors.New("push token unregistered")

const scope = "https://www.googleapis.com/auth/firebase.messaging"

// FCM sends messages for one Firebase project.
type FCM struct {
	projectID, email, tokenURI string
	key                        *rsa.PrivateKey
	// SendURL is the messages:send endpoint; tests point it elsewhere.
	SendURL string
	HTTP    *http.Client
	now     func() time.Time

	mu      sync.Mutex
	access  string
	expires time.Time
}

// Load reads a service-account JSON key file.
func Load(path string) (*FCM, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("push.Load: %w", err)
	}
	return New(raw)
}

// New parses a service-account JSON key.
func New(serviceAccount []byte) (*FCM, error) {
	var sa struct {
		ProjectID   string `json:"project_id"`
		ClientEmail string `json:"client_email"`
		PrivateKey  string `json:"private_key"`
		TokenURI    string `json:"token_uri"`
	}
	if err := json.Unmarshal(serviceAccount, &sa); err != nil {
		return nil, fmt.Errorf("push.New: %w", err)
	}
	block, _ := pem.Decode([]byte(sa.PrivateKey))
	if block == nil || sa.ProjectID == "" || sa.ClientEmail == "" {
		return nil, errors.New("push.New: not a service-account key")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("push.New: %w", err)
	}
	key, ok := parsed.(*rsa.PrivateKey)
	if !ok {
		return nil, errors.New("push.New: key is not RSA")
	}
	if sa.TokenURI == "" {
		sa.TokenURI = "https://oauth2.googleapis.com/token"
	}
	return &FCM{
		projectID: sa.ProjectID, email: sa.ClientEmail, tokenURI: sa.TokenURI, key: key,
		SendURL: "https://fcm.googleapis.com/v1/projects/" + url.PathEscape(sa.ProjectID) + "/messages:send",
		HTTP:    &http.Client{Timeout: 10 * time.Second},
		now:     time.Now,
	}, nil
}

func b64(b []byte) string { return base64.RawURLEncoding.EncodeToString(b) }

// token returns a cached access token, minting a new one 5 minutes before expiry.
func (f *FCM) token(ctx context.Context) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	now := f.now()
	if f.access != "" && now.Before(f.expires.Add(-5*time.Minute)) {
		return f.access, nil
	}
	head := b64([]byte(`{"alg":"RS256","typ":"JWT"}`))
	claims, _ := json.Marshal(map[string]any{"iss": f.email, "scope": scope, "aud": f.tokenURI, "iat": now.Unix(), "exp": now.Add(time.Hour).Unix()})
	unsigned := head + "." + b64(claims)
	sum := sha256.Sum256([]byte(unsigned))
	sig, err := rsa.SignPKCS1v15(rand.Reader, f.key, crypto.SHA256, sum[:])
	if err != nil {
		return "", fmt.Errorf("push.token: %w", err)
	}
	form := url.Values{"grant_type": {"urn:ietf:params:oauth:grant-type:jwt-bearer"}, "assertion": {unsigned + "." + b64(sig)}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, f.tokenURI, strings.NewReader(form.Encode()))
	if err != nil {
		return "", fmt.Errorf("push.token: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	res, err := f.HTTP.Do(req)
	if err != nil {
		return "", fmt.Errorf("push.token: %w", err)
	}
	defer res.Body.Close()
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("push.token: status %d", res.StatusCode)
	}
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil || out.AccessToken == "" {
		return "", fmt.Errorf("push.token: bad response: %v", err)
	}
	f.access, f.expires = out.AccessToken, now.Add(time.Duration(out.ExpiresIn)*time.Second)
	return f.access, nil
}

// Send delivers a high-priority data message to one device. ErrUnregistered means the token is dead.
func (f *FCM) Send(ctx context.Context, device string, data map[string]string) error {
	access, err := f.token(ctx)
	if err != nil {
		return err
	}
	body, _ := json.Marshal(map[string]any{"message": map[string]any{
		"token":   device,
		"data":    data,
		"android": map[string]any{"priority": "HIGH", "ttl": "86400s"},
	}})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, f.SendURL, bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("push.Send: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+access)
	req.Header.Set("Content-Type", "application/json")
	res, err := f.HTTP.Do(req)
	if err != nil {
		return fmt.Errorf("push.Send: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusOK {
		return nil
	}
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if res.StatusCode == http.StatusNotFound || bytes.Contains(raw, []byte(`"UNREGISTERED"`)) {
		return ErrUnregistered
	}
	if res.StatusCode == http.StatusUnauthorized {
		f.mu.Lock()
		f.access = "" // mint a new one next time
		f.mu.Unlock()
	}
	return fmt.Errorf("push.Send: status %d", res.StatusCode)
}
