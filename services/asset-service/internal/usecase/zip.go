package usecase

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"path"
	"sort"
	"strings"
	"unicode/utf8"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/evidence"
)

// ErrInvalidZip wraps every validation failure of an uploaded bundle so the
// handler can map the whole family to 400.
var ErrInvalidZip = errors.New("invalid zip bundle")

// ZipLimits guards against zip bombs. Defaults mirror module3's zip_scan.py
// so the HTTP gate and the detection engine reject the same bundles.
type ZipLimits struct {
	MaxDeclaredBytes int64 // total uncompressed size declared by the archive
	MaxMemberBytes   int64 // uncompressed size per member
	MaxFiles         int   // number of file entries
}

// ZipInfo is what InspectZip learned about a valid bundle.
type ZipInfo struct {
	// ContentHash is the canonical SHA-256 (hex) of the bundle: entries sorted
	// by name, hashing name + length + content only — zip metadata such as
	// timestamps, ordering, and compression level do not affect it.
	ContentHash string
	FileCount   int
	SizeBytes   int64 // total uncompressed bytes actually read
	Preview     Preview
	// Files lists every entry the content hash covers, in canonical order (raw names).
	Files []evidence.FileEntry
}

// Preview is the buyer-facing summary of a bundle (spec v2 §7.3): the file
// tree, a size-capped README and a language histogram — never source code.
type Preview struct {
	Tree      []PreviewEntry `json:"tree"`
	Readme    *PreviewReadme `json:"readme,omitempty"`
	Languages map[string]int `json:"languages"`
}

// PreviewEntry is one file of the tree.
type PreviewEntry struct {
	Path string `json:"path"`
	Size int64  `json:"size"`
}

// PreviewReadme is the shallowest README found, truncated to MaxReadmeBytes.
type PreviewReadme struct {
	Path string `json:"path"`
	Text string `json:"text"`
}

// MaxReadmeBytes caps the README excerpt in the preview.
const MaxReadmeBytes = 20 << 10

var zipMagic = []byte{'P', 'K', 0x03, 0x04}

// InspectZip validates an in-memory bundle (see InspectZipReader).
func InspectZip(data []byte, limits ZipLimits) (*ZipInfo, error) {
	return InspectZipReader(bytes.NewReader(data), int64(len(data)), limits)
}

// InspectZipReader validates a bundle against limits and, in one pass over the
// entries, computes its canonical content hash and preview. It reads through
// io.ReaderAt so large bundles stream from object storage instead of RAM.
func InspectZipReader(r io.ReaderAt, size int64, limits ZipLimits) (*ZipInfo, error) {
	// Sniff the real magic bytes — never trust the Content-Type header.
	head := make([]byte, len(zipMagic))
	if n, _ := r.ReadAt(head, 0); n < len(zipMagic) || !bytes.Equal(head, zipMagic) {
		return nil, fmt.Errorf("InspectZip: %w: not a zip file", ErrInvalidZip)
	}
	// zip.NewReader allocates a File per central-directory record, reading records until the
	// signature stops matching: a bundle of millions of tiny records OOM-kills the worker (and the
	// unacked job kills it again on every redelivery) before MaxFiles below is ever checked. Bound
	// the record count first, without allocating; directories are records too, hence the margin.
	if detail := filescan.ZipRecordBound(r, size, 2*limits.MaxFiles+64); detail != "" {
		return nil, fmt.Errorf("InspectZip: %w: %s", ErrInvalidZip, detail)
	}
	zr, err := zip.NewReader(r, size)
	if err != nil {
		return nil, fmt.Errorf("InspectZip: %w: %v", ErrInvalidZip, err)
	}

	var files []*zip.File
	var declared int64
	for _, f := range zr.File {
		if f.FileInfo().IsDir() {
			continue
		}
		if strings.Contains(f.Name, "..") {
			return nil, fmt.Errorf("InspectZip: %w: path traversal in %q", ErrInvalidZip, f.Name)
		}
		// Compare in uint64: a crafted header ≥ 2^63 would wrap negative as int64.
		if f.UncompressedSize64 > uint64(limits.MaxMemberBytes) {
			return nil, fmt.Errorf("InspectZip: %w: member %q exceeds %d bytes", ErrInvalidZip, f.Name, limits.MaxMemberBytes)
		}
		declared += int64(f.UncompressedSize64) // #nosec G115 -- bounded by MaxMemberBytes above
		files = append(files, f)
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("InspectZip: %w: no file entries", ErrInvalidZip)
	}
	if len(files) > limits.MaxFiles {
		return nil, fmt.Errorf("InspectZip: %w: %d files exceeds limit %d", ErrInvalidZip, len(files), limits.MaxFiles)
	}
	if declared > limits.MaxDeclaredBytes {
		return nil, fmt.Errorf("InspectZip: %w: declared size %d exceeds %d", ErrInvalidZip, declared, limits.MaxDeclaredBytes)
	}

	sort.Slice(files, func(i, j int) bool { return files[i].Name < files[j].Name })

	h := sha256.New()
	var total int64
	preview := Preview{Tree: make([]PreviewEntry, 0, len(files)), Languages: map[string]int{}}
	manifest := make([]evidence.FileEntry, 0, len(files))
	readmeDepth := -1
	for _, f := range files {
		rc, err := f.Open()
		if err != nil {
			return nil, fmt.Errorf("InspectZip: %w: open %q: %v", ErrInvalidZip, f.Name, err)
		}
		// Headers can lie about UncompressedSize64 — cap the actual read too.
		content, err := io.ReadAll(io.LimitReader(rc, limits.MaxMemberBytes+1))
		rc.Close()
		if err != nil {
			return nil, fmt.Errorf("InspectZip: %w: read %q: %v", ErrInvalidZip, f.Name, err)
		}
		if int64(len(content)) > limits.MaxMemberBytes {
			return nil, fmt.Errorf("InspectZip: %w: member %q inflates beyond %d bytes", ErrInvalidZip, f.Name, limits.MaxMemberBytes)
		}
		total += int64(len(content))
		if total > limits.MaxDeclaredBytes {
			return nil, fmt.Errorf("InspectZip: %w: bundle inflates beyond %d bytes", ErrInvalidZip, limits.MaxDeclaredBytes)
		}

		h.Write([]byte(f.Name))
		h.Write([]byte{0})
		var lenBuf [8]byte
		binary.BigEndian.PutUint64(lenBuf[:], uint64(len(content)))
		h.Write(lenBuf[:])
		h.Write(content)
		manifest = append(manifest, evidence.FileEntry{Path: f.Name, Size: int64(len(content)), SHA256: sha256.Sum256(content)})

		preview.Tree = append(preview.Tree, PreviewEntry{Path: filescan.StripFormat(f.Name), Size: int64(len(content))})
		ext := strings.TrimPrefix(strings.ToLower(path.Ext(f.Name)), ".")
		if ext == "" {
			ext = "(none)"
		}
		preview.Languages[ext]++
		if depth := strings.Count(f.Name, "/"); isReadme(f.Name) && (readmeDepth < 0 || depth < readmeDepth) {
			if text, ok := readmeText(content); ok {
				preview.Readme = &PreviewReadme{Path: filescan.StripFormat(f.Name), Text: text}
				readmeDepth = depth
			}
		}
	}

	return &ZipInfo{
		ContentHash: hex.EncodeToString(h.Sum(nil)),
		FileCount:   len(files),
		SizeBytes:   total,
		Preview:     preview,
		Files:       manifest,
	}, nil
}

func isReadme(name string) bool {
	return strings.HasPrefix(strings.ToLower(path.Base(name)), "readme")
}

// readmeText returns the README as valid UTF-8 text capped at MaxReadmeBytes
// (cut on a rune boundary); binary content is rejected.
func readmeText(content []byte) (string, bool) {
	if len(content) > MaxReadmeBytes {
		content = content[:MaxReadmeBytes]
		for len(content) > 0 && !utf8.Valid(content) {
			content = content[:len(content)-1]
		}
	}
	if !utf8.Valid(content) || bytes.IndexByte(content, 0) >= 0 {
		return "", false
	}
	return string(content), true
}
