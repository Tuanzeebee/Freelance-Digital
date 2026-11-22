package oauthsrv

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/zitadel/oidc/v3/pkg/oidc"

	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/user-service/internal/repository"
)

// CIMD limits (spec §6.4).
const (
	cimdMaxBody     = 64 << 10
	cimdMaxURL      = 512
	cimdMinTTL      = 5 * time.Minute
	cimdMaxTTL      = 24 * time.Hour
	cimdDefaultTTL  = time.Hour
	cimdStaleWindow = 24 * time.Hour
)

// ErrCIMDFetch is any failure to fetch or accept a Client ID Metadata Document.
var ErrCIMDFetch = errors.New("client metadata document unavailable")

// IsCIMDClientID reports whether a client_id is a metadata document URL: https with a path.
func IsCIMDClientID(id string) bool {
	return strings.HasPrefix(id, "https://") && cimdURLError(id) == nil
}

func cimdURLError(id string) error {
	if len(id) > cimdMaxURL {
		return errors.New("url too long")
	}
	u, err := url.Parse(id)
	if err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.Fragment != "" || strings.Contains(id, "#") {
		return errors.New("not an https url")
	}
	if p := u.Port(); p != "" && p != "443" {
		return errors.New("port must be 443")
	}
	if u.Path == "" || u.Path == "/" {
		return errors.New("path required")
	}
	return nil
}

// cimdDoc is the part of a metadata document Prova reads; jwks and jwks_uri are ignored.
type cimdDoc struct {
	ClientID                string   `json:"client_id"`
	ClientName              string   `json:"client_name"`
	RedirectURIs            []string `json:"redirect_uris"`
	GrantTypes              []string `json:"grant_types"`
	ResponseTypes           []string `json:"response_types"`
	TokenEndpointAuthMethod string   `json:"token_endpoint_auth_method"`
	ClientURI               string   `json:"client_uri"`
	// Not in the CIMD draft; ChatGPT lists every method it can use here.
	TokenEndpointAuthMethodsSupported []string `json:"token_endpoint_auth_methods_supported"`
}

type cimdCall struct {
	wg  sync.WaitGroup
	c   *entity.OAuthClient
	ttl time.Duration
	err error
}

// CIMDResolver fetches, validates and caches Client ID Metadata Documents behind an SSRF
// guard: https on 443 only, the host resolved once and every address checked, the
// connection made to the checked address, no redirects, small timeouts and body.
type CIMDResolver struct {
	Store    ClientStore
	LookupIP func(ctx context.Context, host string) ([]net.IP, error)
	Dial     func(ctx context.Context, network, addr string) (net.Conn, error)
	TLS      *tls.Config
	Now      func() time.Time

	mu       sync.Mutex
	inflight map[string]*cimdCall
	httpOnce sync.Once
	http     *http.Client
}

func (r *CIMDResolver) now() time.Time {
	if r.Now != nil {
		return r.Now()
	}
	return time.Now()
}

// Resolve returns the client for a metadata-document client_id, from cache when fresh.
func (r *CIMDResolver) Resolve(ctx context.Context, clientID string) (*entity.OAuthClient, error) {
	if err := cimdURLError(clientID); err != nil {
		return nil, fmt.Errorf("CIMDResolver.Resolve: %v: %w", err, ErrCIMDFetch)
	}
	cached, err := r.Store.ClientByClientID(ctx, clientID)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return nil, fmt.Errorf("CIMDResolver.Resolve: %w", err)
	}
	if cached != nil && cached.Kind != entity.OAuthClientCIMD {
		return nil, fmt.Errorf("CIMDResolver.Resolve: client id taken: %w", ErrCIMDFetch)
	}
	now := r.now()
	if cached != nil && cached.FetchedAt != nil && now.Before(cached.FetchedAt.Add(time.Duration(cached.TTLSeconds)*time.Second)) {
		return cached, nil
	}
	fresh, err := r.fetchOnce(ctx, clientID)
	if err != nil {
		if cached != nil && cached.FetchedAt != nil &&
			now.Before(cached.FetchedAt.Add(time.Duration(cached.TTLSeconds)*time.Second+cimdStaleWindow)) {
			return cached, nil // ponytail: stale-on-error up to 24 h past the TTL
		}
		return nil, fmt.Errorf("CIMDResolver.Resolve: %w", err)
	}
	return fresh, nil
}

// fetchOnce lets concurrent lookups of one URL share a single fetch.
func (r *CIMDResolver) fetchOnce(ctx context.Context, clientID string) (*entity.OAuthClient, error) {
	r.mu.Lock()
	if r.inflight == nil {
		r.inflight = map[string]*cimdCall{}
	}
	if c, ok := r.inflight[clientID]; ok {
		r.mu.Unlock()
		c.wg.Wait()
		return c.c, c.err
	}
	c := &cimdCall{}
	c.wg.Add(1)
	r.inflight[clientID] = c
	r.mu.Unlock()

	c.c, c.err = r.fetch(ctx, clientID)
	c.wg.Done()
	r.mu.Lock()
	delete(r.inflight, clientID)
	r.mu.Unlock()
	return c.c, c.err
}

func (r *CIMDResolver) client() *http.Client {
	r.httpOnce.Do(func() {
		dial := r.Dial
		if dial == nil {
			dial = (&net.Dialer{Timeout: 3 * time.Second}).DialContext
		}
		lookup := r.LookupIP
		if lookup == nil {
			lookup = func(ctx context.Context, host string) ([]net.IP, error) {
				return net.DefaultResolver.LookupIP(ctx, "ip", host)
			}
		}
		r.http = &http.Client{
			Timeout: 5 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
			Transport: &http.Transport{
				Proxy:                 nil,
				TLSClientConfig:       r.TLS,
				TLSHandshakeTimeout:   3 * time.Second,
				ResponseHeaderTimeout: 5 * time.Second,
				DisableKeepAlives:     true,
				DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
					host, port, err := net.SplitHostPort(addr)
					if err != nil || port != "443" {
						return nil, fmt.Errorf("cimd dial %q: %w", addr, ErrCIMDFetch)
					}
					ips, err := lookup(ctx, host)
					if err != nil || len(ips) == 0 {
						return nil, fmt.Errorf("cimd lookup %q: %w", host, ErrCIMDFetch)
					}
					for _, ip := range ips {
						if disallowedIP(ip) {
							return nil, fmt.Errorf("cimd %q resolves to a disallowed address: %w", host, ErrCIMDFetch)
						}
					}
					// Dial the address that was checked, never the name again (DNS rebinding).
					return dial(ctx, network, net.JoinHostPort(ips[0].String(), port))
				},
			},
		}
	})
	return r.http
}

func (r *CIMDResolver) fetch(ctx context.Context, clientID string) (*entity.OAuthClient, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, clientID, nil)
	if err != nil {
		return nil, fmt.Errorf("cimd: %w", ErrCIMDFetch)
	}
	req.Header.Set("Accept", "application/json")
	resp, err := r.client().Do(req)
	if err != nil {
		return nil, fmt.Errorf("cimd fetch: %v: %w", err, ErrCIMDFetch)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("cimd status %d: %w", resp.StatusCode, ErrCIMDFetch)
	}
	if mt, _, err := mime.ParseMediaType(resp.Header.Get("Content-Type")); err != nil || mt != "application/json" {
		return nil, fmt.Errorf("cimd content type: %w", ErrCIMDFetch)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, cimdMaxBody+1))
	if err != nil || len(body) > cimdMaxBody {
		return nil, fmt.Errorf("cimd body: %w", ErrCIMDFetch)
	}
	var doc cimdDoc
	if err := json.Unmarshal(body, &doc); err != nil {
		return nil, fmt.Errorf("cimd json: %w", ErrCIMDFetch)
	}
	if doc.ClientID != clientID {
		return nil, fmt.Errorf("cimd client_id mismatch: %w", ErrCIMDFetch)
	}
	name, err := CleanClientName(doc.ClientName)
	if err != nil {
		return nil, fmt.Errorf("cimd: %v: %w", err, ErrCIMDFetch)
	}
	for _, check := range []error{validateRedirectURIs(doc.RedirectURIs), validateAuthMethod(publicAuthMethod(doc)),
		codeFlowGrant(doc.GrantTypes), validateResponseTypes(doc.ResponseTypes)} {
		if check != nil {
			return nil, fmt.Errorf("cimd: %v: %w", check, ErrCIMDFetch)
		}
	}
	ttl := cacheTTL(resp.Header.Get("Cache-Control"))
	at := r.now().UTC()
	meta, _ := json.Marshal(map[string]string{"client_uri": trimURL(doc.ClientURI)})
	c := &entity.OAuthClient{ClientID: clientID, Kind: entity.OAuthClientCIMD, Name: name, RedirectURIs: doc.RedirectURIs,
		Metadata: meta, FetchedAt: &at, TTLSeconds: int(ttl / time.Second)}
	if err := r.Store.UpsertClient(ctx, c); err != nil {
		return nil, fmt.Errorf("cimd store: %w", err)
	}
	return c, nil
}

// publicAuthMethod is the method Prova uses for the client: Prova offers only none, so a
// document naming another method is still accepted when it lists none as supported (ChatGPT).
func publicAuthMethod(d cimdDoc) string {
	if slices.Contains(d.TokenEndpointAuthMethodsSupported, string(oidc.AuthMethodNone)) {
		return string(oidc.AuthMethodNone)
	}
	return d.TokenEndpointAuthMethod
}

// codeFlowGrant accepts a document that can use the code flow; grant types Prova never grants
// (Claude lists jwt-bearer) are ignored, the client only ever gets code and refresh_token.
func codeFlowGrant(g []string) error {
	if len(g) > 0 && !slices.Contains(g, string(oidc.GrantTypeCode)) {
		return fmt.Errorf("grant_types without authorization_code: %w", ErrInvalidClientMetadata)
	}
	return nil
}

// cacheTTL reads max-age and clamps it to [5 min, 24 h]; no max-age means 1 h.
func cacheTTL(cc string) time.Duration {
	for _, part := range strings.Split(cc, ",") {
		k, v, ok := strings.Cut(strings.TrimSpace(part), "=")
		if !ok || !strings.EqualFold(k, "max-age") {
			continue
		}
		n, err := strconv.Atoi(strings.Trim(v, `"`))
		if err != nil {
			break
		}
		return min(max(time.Duration(n)*time.Second, cimdMinTTL), cimdMaxTTL)
	}
	return cimdDefaultTTL
}

var disallowedNets = func() []*net.IPNet {
	var out []*net.IPNet
	for _, c := range []string{"0.0.0.0/8", "100.64.0.0/10", "192.0.0.0/24", "192.0.2.0/24", "198.18.0.0/15",
		"198.51.100.0/24", "203.0.113.0/24", "240.0.0.0/4", "64:ff9b::/96", "2001:db8::/32"} {
		_, n, _ := net.ParseCIDR(c)
		out = append(out, n)
	}
	return out
}()

// disallowedIP refuses every address that is not public unicast: loopback, private
// (RFC 1918, ULA), link-local (cloud metadata included), CGNAT, multicast, unspecified,
// documentation and reserved ranges, NAT64, and IPv4-mapped forms of all of them.
func disallowedIP(ip net.IP) bool {
	if v4 := ip.To4(); v4 != nil {
		ip = v4
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() ||
		ip.IsInterfaceLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() || ip.Equal(net.IPv4bcast) {
		return true
	}
	for _, n := range disallowedNets {
		if n.Contains(ip) {
			return true
		}
	}
	return false
}
