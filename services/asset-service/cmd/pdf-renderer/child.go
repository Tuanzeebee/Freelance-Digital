package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"image/jpeg"
	"io"
	"os"
	"runtime/debug"
	"strconv"
	"time"

	"github.com/klippa-app/go-pdfium"
	pdfiumerr "github.com/klippa-app/go-pdfium/errors"
	"github.com/klippa-app/go-pdfium/requests"
	"github.com/klippa-app/go-pdfium/webassembly"
	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
	"github.com/tetratelabs/wazero/experimental"
)

const (
	maxInput      = 10 << 20 // one PDF (spec §9.5)
	maxPages      = 5
	wasmMiB       = 192      // guest memory cap (spec §9.5)
	maxPageHeight = 2 * 1754 // a page fits 1240 × 3508 px, aspect kept
	// The parent kills the child at the real deadline (20 s per document, warmDeadline for the
	// cold compile of prepare). This is only a backstop and must outlast both: at 30 s the cold
	// compile failed under -race on CI, and it takes ~24 s on the A1.
	warmDeadline  = 2 * time.Minute
	childDeadline = warmDeadline + 10*time.Second
	jpegQuality   = 85
)

// Child exit codes; anything else (a signal, the parent's deadline) is PDF_LIMIT.
const (
	exitOK        = 0
	exitInternal  = 2
	exitEncrypted = 3
	exitCorrupt   = 4
	exitLimit     = 5
)

type childPage struct {
	N    int    `json:"n"`
	W    int    `json:"w"`
	H    int    `json:"h"`
	JPEG []byte `json:"jpeg"` // base64 in JSON
}

type childAnswer struct {
	Pages     []childPage `json:"pages"`
	PageCount int         `json:"page_count"`
}

// pagesFor: the first 20 % of the pages, at least 1, at most limit (D-18 D18-5).
func pagesFor(count, limit int) int {
	return min(limit, max(1, count/5))
}

// newPool starts PDFium in a WASM guest with no filesystem, no network imports, a memory cap
// and a context that closes the module when it ends (spec §9.4, §9.5).
func newPool(ctx context.Context, cacheDir string) (pdfium.Pool, error) {
	rc := wazero.NewRuntimeConfig().
		WithCoreFeatures(api.CoreFeaturesV2 | experimental.CoreFeaturesExceptionHandling).
		WithMemoryLimitPages(wasmMiB * 16). // 64 KiB pages
		WithCloseOnContextDone(true)
	if cacheDir != "" {
		cc, err := wazero.NewCompilationCacheWithDir(cacheDir)
		if err != nil {
			return nil, fmt.Errorf("newPool: %w", err)
		}
		rc = rc.WithCompilationCache(cc)
	}
	pool, err := webassembly.Init(webassembly.Config{Context: ctx, MinIdle: 0, MaxIdle: 1, MaxTotal: 1,
		FSConfig:      wazero.NewFSConfig(), // no mounts: go-pdfium's default exposes the host's /
		RuntimeConfig: rc})
	if err != nil {
		return nil, fmt.Errorf("newPool: %w", err)
	}
	return pool, nil
}

// classify: errors PDFium reports about the file are its own; anything else (a WASM trap at the
// memory cap, a closed module) means the document hit a limit.
func classify(err error) int {
	switch {
	case errors.Is(err, pdfiumerr.ErrPassword), errors.Is(err, pdfiumerr.ErrSecurity):
		return exitEncrypted
	case errors.Is(err, pdfiumerr.ErrFormat), errors.Is(err, pdfiumerr.ErrFile), errors.Is(err, pdfiumerr.ErrUnknown), errors.Is(err, pdfiumerr.ErrPage):
		return exitCorrupt
	}
	return exitLimit
}

// childMain renders one PDF read from in: `pdf-renderer child <pages> <width>`. It runs with an
// empty environment (childEnv) and exits; the parent kills it at its deadline.
func childMain(args []string, in io.Reader, out io.Writer) int {
	if len(args) != 2 {
		return exitInternal
	}
	limit, err1 := strconv.Atoi(args[0])
	width, err2 := strconv.Atoi(args[1])
	if err1 != nil || err2 != nil || limit < 1 || limit > maxPages || width < 100 || width > 2480 {
		return exitInternal
	}
	data, err := io.ReadAll(io.LimitReader(in, maxInput+1))
	if err != nil {
		return exitInternal
	}
	if len(data) > maxInput {
		return exitLimit
	}
	ctx, cancel := context.WithTimeout(context.Background(), childDeadline)
	defer cancel()
	pool, err := newPool(ctx, os.Getenv("PDF_CACHE_DIR"))
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return exitInternal
	}
	defer pool.Close()
	inst, err := pool.GetInstance(childDeadline)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return exitInternal
	}
	debug.FreeOSMemory() // the compile is done: give its memory back before parsing
	doc, err := inst.OpenDocument(&requests.OpenDocument{File: &data})
	if err != nil {
		return classify(err)
	}
	pc, err := inst.FPDF_GetPageCount(&requests.FPDF_GetPageCount{Document: doc.Document})
	if err != nil {
		return classify(err)
	}
	if pc.PageCount <= 0 {
		return exitCorrupt
	}
	ans := childAnswer{PageCount: pc.PageCount}
	for i := 0; i < pagesFor(pc.PageCount, limit); i++ {
		r, err := inst.RenderPageInPixels(&requests.RenderPageInPixels{
			Page:  requests.Page{ByIndex: &requests.PageByIndex{Document: doc.Document, Index: i}},
			Width: width, Height: maxPageHeight,
		})
		if err != nil {
			return classify(err)
		}
		var b bytes.Buffer
		err = jpeg.Encode(&b, r.Result.Image, &jpeg.Options{Quality: jpegQuality})
		size := r.Result.Image.Bounds().Size()
		r.Cleanup()
		if err != nil {
			return exitInternal
		}
		ans.Pages = append(ans.Pages, childPage{N: i + 1, W: size.X, H: size.Y, JPEG: b.Bytes()})
	}
	if err := json.NewEncoder(out).Encode(ans); err != nil {
		return exitInternal
	}
	return exitOK
}
