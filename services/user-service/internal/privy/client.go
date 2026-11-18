package privy

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"time"
)

// ErrUserNotFound: Privy no longer has this user.
var ErrUserNotFound = errors.New("privy: user not found")

// Client calls Privy's server API with the app secret.
type Client struct {
	appID, secret string
	baseURL       string
	http          *http.Client
}

// NewClient builds a Client for the production Privy API.
func NewClient(appID, secret string) *Client {
	return &Client{appID: appID, secret: secret, baseURL: "https://api.privy.io", http: &http.Client{Timeout: 15 * time.Second}}
}

// DeleteUser removes a user from Privy. The DID is not logged by this package.
func (c *Client) DeleteUser(ctx context.Context, did string) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, c.baseURL+"/v1/users/"+url.PathEscape(did), nil)
	if err != nil {
		return fmt.Errorf("privy.DeleteUser: request: %w", err)
	}
	req.SetBasicAuth(c.appID, c.secret)
	req.Header.Set("privy-app-id", c.appID)
	resp, err := c.http.Do(req)
	if err != nil {
		// url.Error repeats the URL, and with it the DID.
		var urlErr *url.Error
		if errors.As(err, &urlErr) {
			err = urlErr.Err
		}
		return fmt.Errorf("privy.DeleteUser: %w", err)
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == http.StatusNotFound:
		return ErrUserNotFound
	case resp.StatusCode >= 200 && resp.StatusCode < 300:
		return nil
	}
	return fmt.Errorf("privy.DeleteUser: status %d", resp.StatusCode)
}
