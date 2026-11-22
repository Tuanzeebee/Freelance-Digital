package oauthsrv

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/zitadel/oidc/v3/pkg/oidc"
)

// The httptest certificate is valid for example.com, so documents live there.
const cimdID = "https://example.com/oauth/client.json"

var publicIP = net.ParseIP("93.184.215.14")

type cimdFixture struct {
	srv     *httptest.Server
	store   *memStore
	res     *CIMDResolver
	hits    atomic.Int32
	dialed  []string
	mu      sync.Mutex
	handler http.HandlerFunc
	now     time.Time
	ips     func() []net.IP
}

func doc(id string) string {
	return fmt.Sprintf(`{"client_id":%q,"client_name":"Claude","redirect_uris":["https://claude.ai/api/mcp/auth_callback"],"token_endpoint_auth_method":"none"}`, id)
}

func newCIMD(t *testing.T) *cimdFixture {
	t.Helper()
	f := &cimdFixture{store: newMemStore(), now: time.Unix(1700000000, 0)}
	f.ips = func() []net.IP { return []net.IP{publicIP} }
	f.handler = func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "max-age=600")
		_, _ = w.Write([]byte(doc(cimdID)))
	}
	f.srv = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.hits.Add(1)
		f.mu.Lock()
		h := f.handler
		f.mu.Unlock()
		h(w, r)
	}))
	t.Cleanup(f.srv.Close)
	pool := x509.NewCertPool()
	pool.AddCert(f.srv.Certificate())
	f.res = &CIMDResolver{
		Store: f.store,
		TLS:   &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS12},
		Now:   func() time.Time { return f.now },
		LookupIP: func(context.Context, string) ([]net.IP, error) {
			return f.ips(), nil
		},
		Dial: func(ctx context.Context, network, addr string) (net.Conn, error) {
			f.mu.Lock()
			f.dialed = append(f.dialed, addr)
			f.mu.Unlock()
			return (&net.Dialer{}).DialContext(ctx, network, f.srv.Listener.Addr().String())
		},
	}
	return f
}

func (f *cimdFixture) set(h http.HandlerFunc) {
	f.mu.Lock()
	f.handler = h
	f.mu.Unlock()
}

func TestCIMD_Valid_CachedWithClampedTTL(t *testing.T) {
	f := newCIMD(t)
	c, err := f.res.Resolve(context.Background(), cimdID)
	if err != nil {
		t.Fatal(err)
	}
	if c.Name != "Claude" || c.Kind != "cimd" || c.TTLSeconds != 600 {
		t.Fatalf("client %+v", c)
	}
	if f.dialed[0] != "93.184.215.14:443" {
		t.Fatalf("dialed %v", f.dialed)
	}
	if _, err := f.res.Resolve(context.Background(), cimdID); err != nil || f.hits.Load() != 1 {
		t.Fatalf("second resolve fetched again: hits %d err %v", f.hits.Load(), err)
	}
}

func TestCIMD_PrivateIP_Refused(t *testing.T) {
	for _, ip := range []string{"10.0.0.1", "172.17.0.1", "192.168.1.1", "100.64.0.1", "169.254.169.254",
		"127.0.0.1", "fd00::1", "::ffff:127.0.0.1", "::1", "0.0.0.0", "224.0.0.1", "fe80::1"} {
		t.Run(ip, func(t *testing.T) {
			f := newCIMD(t)
			f.ips = func() []net.IP { return []net.IP{net.ParseIP(ip)} }
			if _, err := f.res.Resolve(context.Background(), cimdID); !errors.Is(err, ErrCIMDFetch) {
				t.Fatalf("err %v", err)
			}
			if f.hits.Load() != 0 || len(f.dialed) != 0 {
				t.Fatal("connected to a disallowed address")
			}
		})
	}
}

func TestCIMD_OnePrivateAmongPublic_Refused(t *testing.T) {
	f := newCIMD(t)
	f.ips = func() []net.IP { return []net.IP{publicIP, net.ParseIP("10.1.1.1")} }
	if _, err := f.res.Resolve(context.Background(), cimdID); !errors.Is(err, ErrCIMDFetch) {
		t.Fatalf("err %v", err)
	}
}

func TestCIMD_RebindBetweenLookupAndDial_Refused(t *testing.T) {
	f := newCIMD(t)
	var calls atomic.Int32
	f.ips = func() []net.IP {
		if calls.Add(1) == 1 {
			return []net.IP{publicIP}
		}
		return []net.IP{net.ParseIP("127.0.0.1")}
	}
	if _, err := f.res.Resolve(context.Background(), cimdID); err != nil {
		t.Fatal(err)
	}
	// One lookup, and the dial went to the address that lookup returned.
	if calls.Load() != 1 || f.dialed[0] != "93.184.215.14:443" {
		t.Fatalf("lookups %d dialed %v", calls.Load(), f.dialed)
	}
}

func TestCIMD_BadDocuments_Refused(t *testing.T) {
	cases := map[string]http.HandlerFunc{
		"redirect": func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, "https://example.com/other.json", http.StatusFound)
		},
		"wrong content type": func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte(doc(cimdID)))
		},
		"body over 64KiB": func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"client_id":"` + cimdID + `","x":"` + strings.Repeat("a", 70<<10) + `"}`))
		},
		"client_id trailing slash": func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(doc(cimdID + "/")))
		},
		"private_key_jwt": func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"client_id":"` + cimdID + `","client_name":"X","redirect_uris":["https://a.com/cb"],` +
				`"token_endpoint_auth_method":"private_key_jwt","jwks_uri":"https://10.0.0.1/jwks"}`))
		},
		"custom scheme redirect": func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"client_id":"` + cimdID + `","client_name":"X","redirect_uris":["evil://cb"]}`))
		},
		"status 500": func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(500) },
		"not json": func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`[1,2]`))
		},
	}
	for name, h := range cases {
		t.Run(name, func(t *testing.T) {
			f := newCIMD(t)
			f.set(h)
			if _, err := f.res.Resolve(context.Background(), cimdID); !errors.Is(err, ErrCIMDFetch) {
				t.Fatalf("err %v", err)
			}
			if len(f.store.clients) != 0 {
				t.Fatal("cached an invalid document")
			}
		})
	}
}

// ChatGPT's document names private_key_jwt but also lists none, which Prova's metadata offers:
// accepted as a public client (PKCE, exact redirect URI), never as a confidential one.
func TestCIMD_PrivateKeyJWTWithNoneSupported_AcceptedAsPublic(t *testing.T) {
	f := newCIMD(t)
	f.set(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		_, _ = w.Write([]byte(`{"client_id":"` + cimdID + `","client_name":"ChatGPT","redirect_uris":["https://chatgpt.com/connector/oauth/x"],` +
			`"token_endpoint_auth_method":"private_key_jwt","token_endpoint_auth_methods_supported":["none","private_key_jwt"],` +
			`"grant_types":["authorization_code","refresh_token"],"response_types":["code"],"jwks_uri":"https://chatgpt.com/oauth/jwks.json"}`))
	})
	c, err := f.res.Resolve(context.Background(), cimdID)
	if err != nil {
		t.Fatal(err)
	}
	if c.Name != "ChatGPT" || (&Client{c: c}).AuthMethod() != oidc.AuthMethodNone {
		t.Fatalf("client %+v", c)
	}
}

// Claude's document also lists the jwt-bearer grant, which Prova never grants: the client is
// accepted for the code flow only. A document without authorization_code is refused.
func TestCIMD_ExtraGrantTypes_AcceptedForCodeFlowOnly(t *testing.T) {
	for name, tc := range map[string]struct {
		grants string
		ok     bool
	}{
		"claude":       {`["authorization_code","refresh_token","urn:ietf:params:oauth:grant-type:jwt-bearer"]`, true},
		"no auth code": {`["urn:ietf:params:oauth:grant-type:jwt-bearer"]`, false},
	} {
		t.Run(name, func(t *testing.T) {
			f := newCIMD(t)
			f.set(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(`{"client_id":"` + cimdID + `","client_name":"Claude","redirect_uris":["https://claude.ai/api/mcp/auth_callback"],` +
					`"grant_types":` + tc.grants + `,"response_types":["code"],"token_endpoint_auth_method":"none"}`))
			})
			_, err := f.res.Resolve(context.Background(), cimdID)
			if tc.ok != (err == nil) {
				t.Fatalf("ok %v, err %v", tc.ok, err)
			}
		})
	}
}

func TestCIMD_Timeout_Refused(t *testing.T) {
	f := newCIMD(t)
	f.set(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-time.After(7 * time.Second):
		case <-r.Context().Done():
		}
	})
	start := time.Now()
	if _, err := f.res.Resolve(context.Background(), cimdID); !errors.Is(err, ErrCIMDFetch) {
		t.Fatalf("err %v", err)
	}
	if time.Since(start) > 6*time.Second {
		t.Fatal("no timeout")
	}
}

func TestCIMD_BadURLs_RefusedWithoutFetch(t *testing.T) {
	f := newCIMD(t)
	for _, id := range []string{"http://example.com/c.json", "https://example.com", "https://example.com/",
		"https://example.com:8443/c.json", "https://u@example.com/c.json", "https://example.com/c.json#x"} {
		if _, err := f.res.Resolve(context.Background(), id); !errors.Is(err, ErrCIMDFetch) {
			t.Errorf("%s: err %v", id, err)
		}
	}
	if f.hits.Load() != 0 {
		t.Fatal("fetched a bad url")
	}
	if IsCIMDClientID("dcr_abc") || !IsCIMDClientID(cimdID) {
		t.Fatal("IsCIMDClientID")
	}
}

func TestCacheTTL_ClampedTo5mAnd24h(t *testing.T) {
	cases := map[string]time.Duration{"": time.Hour, "max-age=10": 5 * time.Minute, "public, max-age=999999": 24 * time.Hour,
		"max-age=7200": 2 * time.Hour, "no-store": time.Hour}
	for cc, want := range cases {
		if got := cacheTTL(cc); got != want {
			t.Errorf("%q = %v want %v", cc, got, want)
		}
	}
}

func TestCIMD_FetchFailsWithinStaleWindow_UsesCache(t *testing.T) {
	f := newCIMD(t)
	if _, err := f.res.Resolve(context.Background(), cimdID); err != nil {
		t.Fatal(err)
	}
	f.set(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) })
	f.now = f.now.Add(10*time.Minute + 23*time.Hour) // TTL (10 min) passed, still inside the 24 h stale window
	c, err := f.res.Resolve(context.Background(), cimdID)
	if err != nil || c.Name != "Claude" {
		t.Fatalf("c %v err %v", c, err)
	}
}

func TestCIMD_FetchFailsPastStaleWindow_InvalidClient(t *testing.T) {
	f := newCIMD(t)
	if _, err := f.res.Resolve(context.Background(), cimdID); err != nil {
		t.Fatal(err)
	}
	f.set(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(503) })
	f.now = f.now.Add(10*time.Minute + 25*time.Hour)
	if _, err := f.res.Resolve(context.Background(), cimdID); !errors.Is(err, ErrCIMDFetch) {
		t.Fatalf("err %v", err)
	}
}

func TestCIMD_TwentyConcurrentLookups_OneFetch(t *testing.T) {
	f := newCIMD(t)
	release := make(chan struct{})
	f.set(func(w http.ResponseWriter, _ *http.Request) {
		<-release
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(doc(cimdID)))
	})
	var wg sync.WaitGroup
	errs := make(chan error, 20)
	for range 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_, err := f.res.Resolve(context.Background(), cimdID)
			errs <- err
		}()
	}
	time.Sleep(200 * time.Millisecond)
	close(release)
	wg.Wait()
	close(errs)
	for err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	if f.hits.Load() != 1 {
		t.Fatalf("hits %d, want 1", f.hits.Load())
	}
}

func TestDisallowedIP_PublicAllowed(t *testing.T) {
	for _, ip := range []string{"93.184.215.14", "1.1.1.1", "2606:4700:4700::1111"} {
		if disallowedIP(net.ParseIP(ip)) {
			t.Errorf("%s refused", ip)
		}
	}
}
