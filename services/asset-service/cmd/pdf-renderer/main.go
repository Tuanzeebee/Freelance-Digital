// pdf-renderer turns a PDF into a few page JPEGs for watermarked previews (PE-1 Part D, spec §9,
// ADR-064). It runs in its own container with no secrets and no route to anything but
// asset-worker. PDFium is compiled to WASM (go-pdfium + wazero); every document is rendered in a
// child process with no filesystem, a 192 MiB guest memory cap and a 20 s deadline, which exits
// afterwards. One document at a time; a second request gets 503.
//
//	pdf-renderer            serve on PDF_LISTEN (default :8090)
//	pdf-renderer child N W  render one PDF from stdin (started by the server only)
package main

import (
	"log"
	"net/http"
	"os"
	"time"
)

func getenv(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	if len(os.Args) > 1 && os.Args[1] == "child" {
		os.Exit(childMain(os.Args[2:], os.Stdin, os.Stdout))
	}
	exe, err := os.Executable()
	if err != nil {
		log.Fatalf("pdf-renderer: %v", err)
	}
	s := newServer(exe, getenv("PDF_CACHE_DIR", "/cache/wasm"), 20*time.Second)
	go func() {
		start := time.Now()
		if err := s.prepare(); err != nil {
			log.Printf("pdf-renderer: compilation cache: %v", err)
			return
		}
		log.Printf("pdf-renderer: ready in %s (%s)", time.Since(start).Round(time.Millisecond), s.build)
	}()
	srv := &http.Server{Addr: getenv("PDF_LISTEN", ":8090"), Handler: s.routes(), ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout: 30 * time.Second, WriteTimeout: 90 * time.Second, MaxHeaderBytes: 8 << 10}
	log.Printf("pdf-renderer: listening on %s", srv.Addr)
	log.Fatal(srv.ListenAndServe())
}
