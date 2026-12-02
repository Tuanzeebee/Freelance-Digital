package evidence

import (
	"crypto/sha256"
	"encoding/binary"
	"sort"
)

// FileEntry is one file of a bundle as the canonical content hash sees it: the raw entry name
// (a Windows zip keeps its backslashes), the inflated size and the SHA-256 of the content.
type FileEntry struct {
	Path   string
	Size   int64
	SHA256 [32]byte
}

// fileRootTag separates file-root leaves from every other hash Prova makes.
const fileRootTag = "prova-file-v1"

// FileRoot is the Merkle root over the bundle's files (spec §5): entries sorted by raw path
// bytes, leaf input SHA-256(tag 0x00 path 0x00 uint64be(size) sha256(content)). Anyone holding
// the bundle recomputes it; the per-file hashes themselves are never published.
func FileRoot(files []FileEntry) [32]byte {
	sorted := append([]FileEntry(nil), files...)
	sort.Slice(sorted, func(i, j int) bool { return sorted[i].Path < sorted[j].Path })
	leaves := make([][]byte, len(sorted))
	for i, f := range sorted {
		h := sha256.New()
		h.Write([]byte(fileRootTag))
		h.Write([]byte{0})
		h.Write([]byte(f.Path))
		h.Write([]byte{0})
		var size [8]byte
		binary.BigEndian.PutUint64(size[:], uint64(f.Size)) // #nosec G115 -- sizes are never negative
		h.Write(size[:])
		h.Write(f.SHA256[:])
		leaves[i] = h.Sum(nil)
	}
	var root [32]byte
	if r, _ := RootAndProofs(leaves); r != nil {
		copy(root[:], r)
	}
	return root
}
