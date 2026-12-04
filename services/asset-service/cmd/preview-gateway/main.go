// preview-gateway serves the files of interactive site previews (PE-2 Part B, spec 4.2, ADR-065)
// at <label>.<PREVIEW_SITE_DOMAIN>, to the parent page's sandboxed iframe only. It holds the label
// key (shared with asset-service) and a MinIO user that can only read asset-previews/site/*: no
// database, Redis, queue, KEK or receipt key, and its own network with Caddy and MinIO only.
//
//	PREVIEW_SITE_LISTEN  sessions (default :8096), reached through Caddy
//	PREVIEW_ADMIN_LISTEN /health and /metrics (default :9096), not proxied
package main

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"
)

type config struct {
	enabled                  bool
	key                      []byte
	domain, parent           string
	listen, admin            string
	endpoint, access, secret string
	bucket                   string
	ssl                      bool
}

var domainRE = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$`)

func loadConfig(getenv func(string) string) (config, error) {
	get := func(k, def string) string {
		if v := getenv(k); v != "" {
			return v
		}
		return def
	}
	c := config{enabled: getenv("PREVIEW_SITE_ENABLED") == "true", listen: get("PREVIEW_SITE_LISTEN", ":8096"),
		admin: get("PREVIEW_ADMIN_LISTEN", ":9096"), endpoint: get("MINIO_ENDPOINT", "minio:9000"),
		access: getenv("MINIO_ACCESS_KEY"), secret: getenv("MINIO_SECRET_KEY"), bucket: get("MINIO_BUCKET_PREVIEWS", "asset-previews"),
		ssl: getenv("MINIO_USE_SSL") == "true", domain: strings.ToLower(getenv("PREVIEW_SITE_DOMAIN")), parent: getenv("PREVIEW_PARENT_ORIGIN")}
	if !c.enabled {
		return c, nil
	}
	key, err := hex.DecodeString(getenv("PREVIEW_SITE_KEY"))
	if err != nil || len(key) < 32 {
		return c, errors.New("PREVIEW_SITE_KEY must be at least 32 bytes, hex")
	}
	c.key = key
	if !domainRE.MatchString(c.domain) {
		return c, errors.New("PREVIEW_SITE_DOMAIN must be a domain name")
	}
	if u, err := url.Parse(c.parent); err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" ||
		u.Path != "" || u.RawQuery != "" || u.User != nil || c.parent != u.Scheme+"://"+u.Host {
		return c, errors.New("PREVIEW_PARENT_ORIGIN must be an origin such as https://provaspace.app")
	}
	if c.access == "" || c.secret == "" {
		return c, errors.New("MINIO_ACCESS_KEY and MINIO_SECRET_KEY (the read-only preview-gateway user) must be set")
	}
	return c, nil
}

// minioObjects reads the site bucket.
type minioObjects struct {
	c      *minio.Client
	bucket string
}

func (m minioObjects) Get(ctx context.Context, key string) (io.ReadCloser, int64, string, error) {
	o, err := m.c.GetObject(ctx, m.bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, 0, "", fmt.Errorf("minioObjects.Get: %w", err)
	}
	st, err := o.Stat()
	if err != nil {
		_ = o.Close()
		if minio.ToErrorResponse(err).Code == "NoSuchKey" {
			return nil, 0, "", errMissing
		}
		return nil, 0, "", fmt.Errorf("minioObjects.Get: %w", err)
	}
	return o, st.Size, `"` + st.ETag + `"`, nil
}

func main() {
	c, err := loadConfig(os.Getenv)
	if err != nil {
		log.Fatalf("preview-gateway: %v", err)
	}
	var objs objects = minioObjects{}
	if c.enabled {
		mc, err := minio.New(c.endpoint, &minio.Options{Creds: credentials.NewStaticV4(c.access, c.secret, ""), Secure: c.ssl, Region: "us-east-1"})
		if err != nil {
			log.Fatalf("preview-gateway: minio: %v", err)
		}
		objs = minioObjects{c: mc, bucket: c.bucket}
	}
	s := newServer(c.key, c.domain, c.parent, c.enabled, objs)
	admin := http.NewServeMux()
	admin.HandleFunc("/health", func(w http.ResponseWriter, _ *http.Request) { _, _ = io.WriteString(w, "ok\n") })
	admin.HandleFunc("/metrics", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/plain; version=0.0.4")
		s.writeMetrics(w)
	})
	go func() {
		a := &http.Server{Addr: c.admin, Handler: admin, ReadHeaderTimeout: 5 * time.Second}
		log.Fatal(a.ListenAndServe())
	}()
	srv := &http.Server{Addr: c.listen, Handler: s, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second,
		WriteTimeout: 60 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10}
	log.Printf("preview-gateway: listening on %s (enabled=%v, domain=%q)", srv.Addr, c.enabled, c.domain)
	log.Fatal(srv.ListenAndServe())
}
