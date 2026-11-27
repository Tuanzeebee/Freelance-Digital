package filescan

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"encoding/xml"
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
		".wsf", ".wsh", ".hta", ".jar", ".msi", ".apk", ".lnk", ".sh", ".app", ".dmg",
		".pif", ".cpl", ".reg", ".msp", ".chm", ".xll", ".url", ".scf", ".img", ".vhd", ".vhdx", ".msix", ".appx")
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
	// zip.NewReader allocates a File per central-directory record before
	// anything can count them (~200 bytes each), so bound the count first.
	if detail := zipRecordBound(data, lim.MaxFiles); detail != "" {
		return nil, detail
	}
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

// zipRecordBound refuses, without allocating, a zip whose central directory
// holds more than limit records. It mirrors archive/zip's readDirectoryEnd: the
// end record (or its zip64 record when a field holds a sentinel) declares the
// count, and the records are counted from both places the reader may start,
// because it reads records until the signature stops matching and compares
// only the low 16 bits with the declared count.
func zipRecordBound(data []byte, limit int) string {
	return ZipRecordBound(bytes.NewReader(data), int64(len(data)), limit)
}

// ZipRecordBound is zipRecordBound over an io.ReaderAt, for archives streamed from object storage:
// call it before zip.NewReader, which allocates one File per central-directory record (a few
// million tiny records fit in a bundle and exhaust memory before any entry limit applies).
// It reads the end records (at most the last 65 KiB plus 76 bytes) and walks at most limit+1
// headers from each start; nothing it allocates grows with the archive.
func ZipRecordBound(r io.ReaderAt, size int64, limit int) string {
	const eocdLen, locLen, eocd64Len = 22, 20, 56
	le := binary.LittleEndian
	tailLen := min(size, 65*1024+eocdLen)
	tail := make([]byte, tailLen)
	if _, err := r.ReadAt(tail, size-tailLen); err != nil && err != io.EOF {
		return "unreadable end of central directory"
	}
	base, end := size-tailLen, int64(-1)      // tail[i] is byte base+i
	for i := tailLen - eocdLen; i >= 0; i-- { // archive/zip searches the last 65KiB
		if string(tail[i:i+4]) == "PK\x05\x06" {
			end = i
			break
		}
	}
	if end < 0 {
		return "no end of central directory record"
	}
	e := tail[end:]
	if end+eocdLen+int64(le.Uint16(e[20:])) > tailLen {
		return "truncated end of central directory comment"
	}
	count := uint64(le.Uint16(e[10:]))
	dirSize, dirOff := uint64(le.Uint32(e[12:])), uint64(le.Uint32(e[16:]))
	endAbs := base + end
	// archive/zip's own zip64 trigger includes dirSize == 0xffff.
	if count == 0xffff || dirSize == 0xffff || dirSize == 0xffffffff || dirOff == 0xffffffff {
		var loc [locLen]byte
		locOK := endAbs >= locLen
		if locOK {
			_, err := r.ReadAt(loc[:], endAbs-locLen)
			locOK = err == nil
		}
		switch {
		case locOK && string(loc[:4]) == "PK\x06\x07" && le.Uint32(loc[4:]) == 0 && le.Uint32(loc[16:]) == 1:
			p := le.Uint64(loc[8:])
			var rec [eocd64Len]byte
			if size < eocd64Len || p > uint64(size-eocd64Len) {
				return "unreadable zip64 end of central directory"
			}
			if _, err := r.ReadAt(rec[:], int64(p)); err != nil || string(rec[:4]) != "PK\x06\x06" { // #nosec G115 -- p < size
				return "unreadable zip64 end of central directory"
			}
			count, dirSize, dirOff, endAbs = le.Uint64(rec[32:]), le.Uint64(rec[40:]), le.Uint64(rec[48:]), int64(p) // #nosec G115 -- p < size
		case count == 0xffff || dirSize == 0xffffffff || dirOff == 0xffffffff:
			return "zip64 sentinel without a zip64 end of central directory"
		}
	}
	if count > uint64(limit) {
		return fmt.Sprintf("%d entries exceed %d", count, limit)
	}
	n := countRecords(r, size, dirOff, limit)
	if dirSize <= uint64(endAbs) { // the reader's other start: a prefix implied by the end record
		n = max(n, countRecords(r, size, uint64(endAbs)-dirSize, limit))
	}
	if n > limit {
		return fmt.Sprintf("central directory holds more than %d entries", limit)
	}
	return ""
}

// countRecords counts consecutive central-directory headers from off,
// stopping once past limit.
// Headers are read through one 64 KiB window, so an object-storage reader makes a handful of
// range requests, not one per header.
func countRecords(r io.ReaderAt, size int64, off uint64, limit int) int {
	buf := make([]byte, 64*1024)
	var start, filled uint64 // buf[:filled] holds bytes [start, start+filled)
	n := 0
	for ; n <= limit && off < uint64(size) && uint64(size)-off >= 46; n++ {
		if off < start || off+46 > start+filled {
			start = off
			m, err := r.ReadAt(buf[:min(uint64(len(buf)), uint64(size)-off)], int64(off)) // #nosec G115 -- off < size
			if err != nil && err != io.EOF {
				break
			}
			filled = uint64(m) // #nosec G115 -- m >= 0
			if filled < 46 {
				break
			}
		}
		h := buf[off-start:]
		if string(h[:4]) != "PK\x01\x02" {
			break
		}
		off += 46 + uint64(binary.LittleEndian.Uint16(h[28:])) + uint64(binary.LittleEndian.Uint16(h[30:])) +
			uint64(binary.LittleEndian.Uint16(h[32:]))
	}
	return n
}

// unsafeEntryName flags path traversal, absolute and backslash paths, and
// characters that make extraction tools see a different name than we do:
// control characters (C tools stop at NUL) and ':' (drive letters, NTFS
// alternate data streams such as "evil.exe:s"). Traversal is a ".." segment;
// extraction strips trailing dots and spaces, so "..." and ".. " are too,
// while "report..v2.pdf" is an ordinary name.
func unsafeEntryName(name string) bool {
	if strings.HasPrefix(name, "/") || strings.Contains(name, `\`) {
		return true
	}
	for _, seg := range strings.Split(name, "/") {
		if strings.Contains(seg, "..") && strings.TrimRight(seg, ". ") == "" {
			return true
		}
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
	for _, f := range zr.File {
		if strings.HasSuffix(strings.ToLower(f.Name), ".rels") {
			if detail := externalRel(f); detail != "" {
				return RejectActive, detail
			}
		}
	}
	return RejectNone, ""
}

// externalRelTypes are relationship types Word follows to a remote target
// when the document opens (template injection, remote OLE, frames,
// subdocuments). External hyperlinks are fine: they need a click.
var externalRelTypes = []string{"/oleobject", "/attachedtemplate", "/frame", "/subdocument"}

// maxRelsBytes caps one .rels part; real ones are a few KB.
const maxRelsBytes = 1 << 20

// externalRel returns a detail when a relationships part points one of
// externalRelTypes at an external target, or cannot be read (fail closed).
func externalRel(f *zip.File) string {
	rc, err := f.Open()
	if err != nil {
		return fmt.Sprintf("open %q: %v", f.Name, err)
	}
	raw, err := io.ReadAll(io.LimitReader(rc, maxRelsBytes+1))
	rc.Close()
	if err != nil || len(raw) > maxRelsBytes {
		return fmt.Sprintf("rels part %q unreadable or over %d bytes", f.Name, maxRelsBytes)
	}
	var rels struct {
		Rel []struct {
			Type       string `xml:"Type,attr"`
			TargetMode string `xml:"TargetMode,attr"`
		} `xml:"Relationship"`
	}
	if err := xml.Unmarshal(raw, &rels); err != nil {
		return fmt.Sprintf("rels part %q: %v", f.Name, err)
	}
	for _, r := range rels.Rel {
		if !strings.EqualFold(r.TargetMode, "External") {
			continue
		}
		for _, suffix := range externalRelTypes {
			if strings.HasSuffix(strings.ToLower(r.Type), suffix) {
				return fmt.Sprintf("%q links an external %s", f.Name, r.Type)
			}
		}
	}
	return ""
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
