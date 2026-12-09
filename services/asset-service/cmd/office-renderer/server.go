package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/officedoc"
)

const (
	maxPDF   = 10 << 20 // pdf-renderer's input limit
	lastPage = 25       // the PE-1 page rule min(5, max(1, floor(pages/5))) saturates at 25 pages
)

// profile is written into every fresh LibreOffice profile: no macro runs (very high security and
// execution disabled), no link is followed, no active content (OLE, DDE) is loaded. The container
// has no network either; tests check behaviour, not these settings.
const profile = `<?xml version="1.0" encoding="UTF-8"?>
<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableMacrosExecution" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="BlockUntrustedRefererLinks" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableActiveContent" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="DisableOLEAutomation" oor:op="fuse"><value>true</value></prop></item>
<item oor:path="/org.openoffice.Office.Writer/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Office.Calc/Content/Update"><prop oor:name="Link" oor:op="fuse"><value>2</value></prop></item>
<item oor:path="/org.openoffice.Office.Common/Misc"><prop oor:name="UseLocking" oor:op="fuse"><value>false</value></prop></item>
</oor:items>
`

// server converts one document at a time; each runs in a fresh directory and profile, in its own
// process group, and everything is killed and removed afterwards.
type server struct {
	soffice  string
	workDir  string
	profile  string // registrymodifications.xcu of every document
	deadline time.Duration
	// oomEvents is the container's cgroup memory.events: when the kernel kills soffice.bin for
	// memory, oosplash still exits normally, and only the oom_kill counter shows it.
	oomEvents string
	busy      chan struct{} // capacity 1

	mu    sync.Mutex
	build string // "LibreOffice 26.8.3.1"; empty until prepare succeeded
}

func newServer(soffice, workDir string, deadline time.Duration) *server {
	return &server{soffice: soffice, workDir: workDir, profile: profile, deadline: deadline, oomEvents: "/sys/fs/cgroup/memory.events", busy: make(chan struct{}, 1)}
}

// childEnv is the whole environment of LibreOffice: nothing of the parent reaches it.
func childEnv(dir string) []string {
	return []string{"HOME=" + dir, "TMPDIR=" + filepath.Join(dir, "tmp"), "PATH=/usr/bin:/bin", "LANG=C.UTF-8", "SAL_USE_VCLPLUGIN=svp"}
}

// prepare asks LibreOffice for its version (also proves it starts); /health is 503 until then.
func (s *server) prepare() error {
	dir, err := s.newDir()
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, s.soffice, "--version") // #nosec G204 -- fixed binary, no input
	cmd.Env, cmd.Dir = childEnv(dir), dir
	inGroup(cmd)
	out, err := cmd.Output()
	killGroup(cmd)
	if err != nil {
		return fmt.Errorf("office-renderer: soffice --version: %w", err)
	}
	f := strings.Fields(string(out))
	if len(f) < 2 {
		return fmt.Errorf("office-renderer: soffice --version: %q", out)
	}
	s.mu.Lock()
	s.build = f[0] + " " + f[1]
	s.mu.Unlock()
	return nil
}

func (s *server) version() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.build
}

func (s *server) routes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		if s.version() == "" {
			http.Error(w, "not ready", http.StatusServiceUnavailable)
			return
		}
		_, _ = io.WriteString(w, "ok")
	})
	mux.HandleFunc("/convert", s.convert)
	return mux
}

func fail(w http.ResponseWriter, code string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusUnprocessableEntity)
	_ = json.NewEncoder(w).Encode(map[string]string{"code": code})
}

func (s *server) convert(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "POST only", http.StatusMethodNotAllowed)
		return
	}
	typ := r.URL.Query().Get("type")
	if officedoc.Filter(typ) == "" {
		http.Error(w, "type: pptx docx xlsx odp odt ppt doc", http.StatusBadRequest)
		return
	}
	select {
	case s.busy <- struct{}{}:
		defer func() { <-s.busy }()
	default:
		http.Error(w, "busy", http.StatusServiceUnavailable)
		return
	}
	if s.version() == "" {
		http.Error(w, "not ready", http.StatusServiceUnavailable)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, officedoc.MaxBytes))
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		http.Error(w, "file over 20 MiB", http.StatusRequestEntityTooLarge)
		return
	}
	if err != nil {
		http.Error(w, "read error", http.StatusBadRequest)
		return
	}
	// Second check of the type (asset-worker checked first): LibreOffice only sees confirmed bytes.
	if err := officedoc.Check(typ, body); err != nil {
		log.Printf("office-renderer: type=%s bytes=%d refused=%s", typ, len(body), officedoc.Code(err))
		fail(w, officedoc.Code(err))
		return
	}
	start := time.Now()
	pdf, code := s.run(r.Context(), typ, body)
	log.Printf("office-renderer: type=%s bytes=%d code=%s wall_ms=%d", typ, len(body), code, time.Since(start).Milliseconds())
	if code != "" {
		fail(w, code)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("X-Renderer-Build", s.version())
	_, _ = w.Write(pdf)
}

func (s *server) newDir() (string, error) {
	dir, err := os.MkdirTemp(s.workDir, "doc-")
	if err != nil {
		return "", fmt.Errorf("office-renderer: temp dir: %w", err)
	}
	if err := os.MkdirAll(filepath.Join(dir, "tmp"), 0o700); err != nil {
		return "", fmt.Errorf("office-renderer: temp dir: %w", err)
	}
	return dir, nil
}

// run converts one document; code is "" on success, else OFFICE_CORRUPT or OFFICE_LIMIT.
func (s *server) run(ctx context.Context, typ string, body []byte) ([]byte, string) {
	dir, err := s.newDir()
	if err != nil {
		log.Print(err)
		return nil, officedoc.ErrLimit.Error()
	}
	defer os.RemoveAll(dir)
	user := filepath.Join(dir, "profile", "user")
	in := filepath.Join(dir, "in."+typ)
	if err := os.MkdirAll(user, 0o700); err != nil {
		return nil, officedoc.ErrLimit.Error()
	}
	if err := os.WriteFile(filepath.Join(user, "registrymodifications.xcu"), []byte(s.profile), 0o600); err != nil {
		return nil, officedoc.ErrLimit.Error()
	}
	if err := os.WriteFile(in, body, 0o600); err != nil {
		return nil, officedoc.ErrLimit.Error()
	}
	export := fmt.Sprintf(`pdf:%s_pdf_Export:{"PageRange":{"type":"string","value":"1-%d"}}`, officedoc.Family(typ), lastPage)
	ctx, cancel := context.WithTimeout(ctx, s.deadline)
	defer cancel()
	// #nosec G204 -- fixed binary; typ is from the allowlist, the paths are ours; the untrusted
	// bytes are only in the file.
	cmd := exec.CommandContext(ctx, s.soffice, "-env:UserInstallation=file://"+filepath.Join(dir, "profile"),
		"--headless", "--invisible", "--norestore", "--nolockcheck", "--nodefault", "--nologo",
		"--infilter="+officedoc.Filter(typ), "--convert-to", export, "--outdir", dir, in)
	cmd.Env, cmd.Dir = childEnv(dir), dir
	cmd.Stdout, cmd.Stderr = io.Discard, io.Discard
	inGroup(cmd)
	cmd.Cancel = func() error { killGroup(cmd); return nil }
	cmd.WaitDelay = time.Second
	ooms := oomKills(s.oomEvents)
	runErr := cmd.Run()
	killGroup(cmd) // whatever LibreOffice left running
	if ctx.Err() != nil || (cmd.ProcessState != nil && !cmd.ProcessState.Exited()) || oomKills(s.oomEvents) > ooms {
		return nil, officedoc.ErrLimit.Error() // deadline, killed, or a process of it killed for memory
	}
	f, err := os.Open(filepath.Join(dir, "in.pdf"))
	if err != nil {
		if runErr != nil {
			log.Printf("office-renderer: soffice: %v", runErr)
		}
		return nil, officedoc.ErrCorrupt.Error()
	}
	defer f.Close()
	pdf, err := io.ReadAll(io.LimitReader(f, maxPDF+1))
	if err != nil || len(pdf) > maxPDF || !strings.HasPrefix(string(pdf[:min(len(pdf), 5)]), "%PDF-") {
		return nil, officedoc.ErrLimit.Error()
	}
	return pdf, ""
}

// oomKills reads the oom_kill counter of a cgroup memory.events file; 0 when there is none.
func oomKills(path string) int {
	b, err := os.ReadFile(path) // #nosec G304 -- fixed cgroup path (tests point it elsewhere)
	if err != nil {
		return 0
	}
	for _, line := range strings.Split(string(b), "\n") {
		if v, ok := strings.CutPrefix(line, "oom_kill "); ok {
			n, _ := strconv.Atoi(strings.TrimSpace(v))
			return n
		}
	}
	return 0
}
