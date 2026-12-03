// office-renderer converts one seller Office file (PPTX, DOCX, XLSX, ODP, ODT, PPT, DOC) to a PDF
// of at most 25 pages with LibreOffice headless, for watermarked previews (PE-2, ADR-065). It
// runs in its own container with no secrets and no route to anything but asset-worker; the PDF
// then goes through pdf-renderer like any PDF preview. One document at a time; a second request
// gets 503.
//
//	POST /convert?type=docx   body = the file → 200 application/pdf | 422 {"code": OFFICE_*}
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
	s := newServer(getenv("SOFFICE", "/usr/bin/soffice"), getenv("OFFICE_WORK_DIR", "/work"), 60*time.Second)
	go func() {
		start := time.Now()
		if err := s.prepare(); err != nil {
			log.Printf("office-renderer: %v", err)
			return
		}
		log.Printf("office-renderer: ready in %s (%s)", time.Since(start).Round(time.Millisecond), s.version())
	}()
	srv := &http.Server{Addr: getenv("OFFICE_LISTEN", ":8095"), Handler: s.routes(), ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout: 30 * time.Second, WriteTimeout: 90 * time.Second, MaxHeaderBytes: 8 << 10}
	log.Printf("office-renderer: listening on %s", srv.Addr)
	log.Fatal(srv.ListenAndServe())
}
