package filescan

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"path"
	"strings"
)

// Reject is why Inspect refused a file. The values double as the
// reject_reason stored by job-service.
type Reject string

const (
	RejectNone    Reject = ""
	RejectType    Reject = "type_mismatch"
	RejectArchive Reject = "archive"
	RejectMacro   Reject = "macro"
	RejectActive  Reject = "active_content"
)

// Verdict is the result of Inspect. Detail is for logs and tests only; never
// return it to the client (it can echo attacker-chosen entry names).
type Verdict struct {
	MIME   string
	Reject Reject
	Detail string
}

// ZipLimits bound what a zip (or docx) may declare and actually inflate to.
type ZipLimits struct {
	MaxFiles            int
	MaxTotal, MaxMember int64
}

var DefaultZipLimits = ZipLimits{MaxFiles: 1000, MaxTotal: 200 << 20, MaxMember: 50 << 20}

// mimeByExt is the upload allowlist: extension -> the MIME the content must sniff as.
var mimeByExt = map[string]string{
	".pdf":  "application/pdf",
	".png":  "image/png",
	".jpg":  "image/jpeg",
	".jpeg": "image/jpeg",
	".webp": "image/webp",
	".docx": "application/zip",
	".zip":  "application/zip",
}

var (
	executableExt = setOf(".exe", ".dll", ".scr", ".com", ".bat", ".cmd", ".ps1", ".vbs", ".vbe", ".js", ".jse",
		".wsf", ".wsh", ".hta", ".jar", ".msi", ".apk", ".lnk", ".sh", ".app", ".dmg")
	archiveExt = setOf(".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".cab", ".iso")
	// pdfActive are PDF names that run code or smuggle files. /OpenAction is
	// deliberately absent: ordinary PDFs use it to set the initial zoom.
	pdfActive = []string{"/JavaScript", "/Launch", "/EmbeddedFile", "/RichMedia"}
)

func setOf(items ...string) map[string]bool {
	m := make(map[string]bool, len(items))
	for _, s := range items {
		m[s] = true
	}
	return m
}

func extOf(name string) string { return strings.ToLower(path.Ext(name)) }

// AllowedExt reports whether name has an extension job attachments may use.
func AllowedExt(name string) bool {
	_, ok := mimeByExt[extOf(name)]
	return ok
}

// Inspect checks one uploaded attachment before it is sent to ClamAV: the
// extension must be on the allowlist, the sniffed content type must match it,
// and zip/docx/pdf get structural checks. name is used as given; callers
// clean it first (CleanFilename).
func Inspect(name string, data []byte, lim ZipLimits) Verdict {
	mime := http.DetectContentType(data)
	ext := extOf(name)
	want, ok := mimeByExt[ext]
	if !ok {
		return Verdict{MIME: mime, Reject: RejectType, Detail: fmt.Sprintf("extension %q not allowed", ext)}
	}
	if base, _, _ := strings.Cut(mime, ";"); base != want {
		return Verdict{MIME: mime, Reject: RejectType, Detail: fmt.Sprintf("content is %s, %s expects %s", mime, ext, want)}
	}
	v := Verdict{MIME: mime}
	switch ext {
	case ".zip", ".docx":
		zr, detail := checkZip(data, lim)
		if detail != "" {
			v.Reject, v.Detail = RejectArchive, detail
		} else if ext == ".docx" {
			v.Reject, v.Detail = checkDocx(zr)
		}
	case ".pdf":
		if tok := pdfActiveToken(data); tok != "" {
			v.Reject, v.Detail = RejectActive, "pdf contains "+tok
		}
	}
	return v
}

// checkZip applies the shared zip rules and returns a non-empty detail on
// the first violation.
func checkZip(data []byte, lim ZipLimits) (*zip.Reader, string) {
	// Any NewReader error (corrupt, or ErrInsecurePath for ../ names) is a reject.
	zr, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, "open: " + err.Error()
	}
	if len(zr.File) > lim.MaxFiles {
		return nil, fmt.Sprintf("%d entries exceed %d", len(zr.File), lim.MaxFiles)
	}
	var declared int64
	for _, f := range zr.File {
		if unsafeEntryName(f.Name) {
			return nil, fmt.Sprintf("unsafe entry name %q", f.Name)
		}
		if f.Flags&0x1 != 0 {
			return nil, fmt.Sprintf("encrypted entry %q", f.Name)
		}
		// Extraction on Windows/Python drops trailing dots and spaces, so
		// "evil.exe." and "evil.exe " are executables too.
		if e := extOf(strings.TrimRight(f.Name, ". ")); executableExt[e] || archiveExt[e] {
			return nil, fmt.Sprintf("forbidden entry type %q", f.Name)
		}
		// A directory is what the name says ("x/"), never what the attributes
		// say, and it declares no data. Compressed size may be non-zero: some
		// archivers (Java) deflate empty directories to a few bytes.
		if isDirName(f.Name) && f.UncompressedSize64 != 0 {
			return nil, fmt.Sprintf("directory entry %q declares %d bytes", f.Name, f.UncompressedSize64)
		}
		// Compare in uint64: a forged header >= 2^63 would wrap negative as int64.
		if f.UncompressedSize64 > uint64(lim.MaxMember) {
			return nil, fmt.Sprintf("entry %q declares %d bytes", f.Name, f.UncompressedSize64)
		}
		declared += int64(f.UncompressedSize64) // #nosec G115 -- bounded by MaxMember above
		if declared > lim.MaxTotal {
			return nil, fmt.Sprintf("declared total exceeds %d", lim.MaxTotal)
		}
	}
	// Headers can lie about sizes, so cap what actually inflates too.
	var total int64
	for _, f := range zr.File {
		if isDirName(f.Name) {
			continue // File.Open never reads a "x/" payload, so there is nothing to inflate
		}
		rc, err := f.Open()
		if err != nil {
			return nil, fmt.Sprintf("open %q: %v", f.Name, err)
		}
		n, err := io.Copy(io.Discard, io.LimitReader(rc, lim.MaxMember+1))
		rc.Close()
		if err != nil {
			return nil, fmt.Sprintf("read %q: %v", f.Name, err)
		}
		if n > lim.MaxMember {
			return nil, fmt.Sprintf("entry %q inflates beyond %d bytes", f.Name, lim.MaxMember)
		}
		total += n
		if total > lim.MaxTotal {
			return nil, fmt.Sprintf("archive inflates beyond %d bytes", lim.MaxTotal)
		}
	}
	return zr, ""
}

func isDirName(name string) bool { return strings.HasSuffix(name, "/") }

// unsafeEntryName flags path traversal, absolute and backslash paths, and
// characters that make extraction tools see a different name than we do:
// control characters (C tools stop at NUL) and ':' (drive letters, NTFS
// alternate data streams such as "evil.exe:s").
func unsafeEntryName(name string) bool {
	if strings.Contains(name, "..") || strings.HasPrefix(name, "/") || strings.Contains(name, `\`) {
		return true
	}
	for i := 0; i < len(name); i++ {
		if c := name[i]; c < 0x20 || c == 0x7f || c == ':' {
			return true
		}
	}
	return false
}

// checkDocx requires the OOXML skeleton and refuses macro / OLE / ActiveX parts.
func checkDocx(zr *zip.Reader) (Reject, string) {
	var hasTypes, hasWord bool
	var macro string
	for _, f := range zr.File {
		lower := strings.ToLower(f.Name)
		base := path.Base(lower)
		hasTypes = hasTypes || f.Name == "[Content_Types].xml"
		hasWord = hasWord || strings.HasPrefix(f.Name, "word/")
		if base == "vbaproject.bin" ||
			(strings.HasPrefix(base, "oleobject") && strings.HasSuffix(base, ".bin")) ||
			strings.HasPrefix(lower, "word/activex/") {
			macro = f.Name
		}
	}
	if !hasTypes || !hasWord {
		return RejectType, "docx lacks [Content_Types].xml or word/ part"
	}
	if macro != "" {
		return RejectMacro, fmt.Sprintf("docx contains %q", macro)
	}
	return RejectNone, ""
}

// pdfActiveToken returns the first active-content name found in data, or "".
// A match must end at a PDF delimiter so that "/Launch" does not fire on
// "/Launcher" or "/EmbeddedFile" on the "/EmbeddedFiles" name tree.
func pdfActiveToken(data []byte) string {
	// ponytail: raw token search; #xx-encoded names slip past — ClamAV PDF heuristics are the backstop; real parser if bypassed in practice
	// /JS alone not matched: random hits in compressed streams; /S /JavaScript is mandatory in JS actions
	for _, tok := range pdfActive {
		for rest := data; ; {
			i := bytes.Index(rest, []byte(tok))
			if i < 0 {
				break
			}
			end := i + len(tok)
			if end == len(rest) || isPDFDelimiter(rest[end]) {
				return tok
			}
			rest = rest[end:]
		}
	}
	return ""
}

// isPDFDelimiter is true for PDF whitespace and delimiter characters, which
// are what terminates a /Name token.
func isPDFDelimiter(c byte) bool {
	return c == 0 || c == '\t' || c == '\n' || c == '\f' || c == '\r' || c == ' ' ||
		strings.IndexByte("()<>[]{}/%", c) >= 0
}
