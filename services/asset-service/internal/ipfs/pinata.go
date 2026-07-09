package ipfs

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"time"
)

const pinataPinURL = "https://api.pinata.cloud/pinning/pinFileToIPFS"

type pinataClient struct {
	jwt  string
	http *http.Client
}

// NewPinata returns a Client backed by Pinata's pinning API.
func NewPinata(jwt string) Client {
	return &pinataClient{
		jwt:  jwt,
		http: &http.Client{Timeout: 60 * time.Second},
	}
}

func (p *pinataClient) Add(ctx context.Context, data []byte) (string, error) {
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	fw, err := mw.CreateFormFile("file", "bundle.zip")
	if err != nil {
		return "", fmt.Errorf("ipfs.Add: form: %w", err)
	}
	if _, err := fw.Write(data); err != nil {
		return "", fmt.Errorf("ipfs.Add: write: %w", err)
	}
	if err := mw.Close(); err != nil {
		return "", fmt.Errorf("ipfs.Add: close form: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, pinataPinURL, &body)
	if err != nil {
		return "", fmt.Errorf("ipfs.Add: request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+p.jwt)
	req.Header.Set("Content-Type", mw.FormDataContentType())

	resp, err := p.http.Do(req)
	if err != nil {
		return "", fmt.Errorf("ipfs.Add: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		msg, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return "", fmt.Errorf("ipfs.Add: pinata status %d: %s", resp.StatusCode, msg)
	}

	var out struct {
		IpfsHash string `json:"IpfsHash"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&out); err != nil {
		return "", fmt.Errorf("ipfs.Add: decode: %w", err)
	}
	if out.IpfsHash == "" {
		return "", fmt.Errorf("ipfs.Add: pinata returned empty CID")
	}
	return out.IpfsHash, nil
}

type noopClient struct{}

// NewNoop returns a Client that skips pinning and yields an empty CID. Used in
// local dev when PINATA_JWT is not configured.
func NewNoop() Client { return noopClient{} }

func (noopClient) Add(context.Context, []byte) (string, error) { return "", nil }
