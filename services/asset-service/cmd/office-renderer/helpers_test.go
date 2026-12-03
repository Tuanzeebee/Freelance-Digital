//go:build linux

package main

import (
	"bytes"
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
)

func call(s *server, method, target string, body []byte) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	s.routes().ServeHTTP(rec, httptest.NewRequest(method, target, bytes.NewReader(body)))
	return rec
}

func codeOf(rec *httptest.ResponseRecorder) string {
	var a struct{ Code string }
	_ = json.Unmarshal(rec.Body.Bytes(), &a)
	return a.Code
}

// alive reports whether a non-zombie process has marker in its command line.
func alive(marker string) bool {
	procs, _ := filepath.Glob("/proc/[0-9]*")
	for _, p := range procs {
		cmd, err := os.ReadFile(filepath.Join(p, "cmdline")) // #nosec G304 -- /proc in a test
		if err != nil || !bytes.Contains(cmd, []byte(marker)) {
			continue
		}
		stat, _ := os.ReadFile(filepath.Join(p, "stat")) // #nosec G304 -- /proc in a test
		if f := strings.Fields(string(stat[bytes.LastIndexByte(stat, ')')+1:])); len(f) > 0 && f[0] != "Z" {
			return true
		}
	}
	return false
}

