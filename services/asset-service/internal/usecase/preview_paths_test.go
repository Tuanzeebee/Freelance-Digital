package usecase

import (
	"slices"
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

func TestNormalizeEntry(t *testing.T) {
	ok := map[string]string{
		`a\b.png`:        "a/b.png",
		"img/x.webp":     "img/x.webp",
		`shots\\in.jpg`:  "shots/in.jpg",
		"./flow.json":    "flow.json",
		"deep/a/b/c.png": "deep/a/b/c.png",
	}
	for in, want := range ok {
		got, valid := NormalizeEntry(in)
		if !valid || got != want {
			t.Errorf("NormalizeEntry(%q) = %q, %v; want %q", in, got, valid, want)
		}
	}
	for _, bad := range []string{"/etc/x", `\x`, `C:\x`, "c:/x", `..\x`, "a/../b", "../a", "a/..", "a\x00b", "", "/", "a/"} {
		if got, valid := NormalizeEntry(bad); valid {
			t.Errorf("NormalizeEntry(%q) accepted as %q", bad, got)
		}
	}
}

func tree(entries ...PreviewEntry) []PreviewEntry { return entries }

func option(opts []PreviewOption, strategy string) PreviewOption {
	for _, o := range opts {
		if o.Strategy == strategy {
			return o
		}
	}
	return PreviewOption{Strategy: strategy}
}

func TestDetectOptions_ByExtensionAndSize(t *testing.T) {
	opts := DetectOptions(tree(
		PreviewEntry{Path: "README.md", Size: 10},
		PreviewEntry{Path: "a.PNG", Size: 100},
		PreviewEntry{Path: `shots\b.jpeg`, Size: 100},
		PreviewEntry{Path: "c.webp", Size: 5 << 20},
		PreviewEntry{Path: "huge.jpg", Size: 5<<20 + 1},
		PreviewEntry{Path: "empty.png", Size: 0},
		PreviewEntry{Path: "x.svg", Size: 10},
		PreviewEntry{Path: "flow.json", Size: 2 << 20},
		PreviewEntry{Path: "big.json", Size: 2<<20 + 1},
		PreviewEntry{Path: "../evil.png", Size: 10},
	))
	img := option(opts, entity.PreviewImages)
	if want := []string{"a.PNG", "c.webp", "shots/b.jpeg"}; img.Count != 3 || !slices.Equal(img.SourcePaths, want) {
		t.Fatalf("images = %+v, want %v", img, want)
	}
	if img.Skipped["too_large"] != 1 || img.Skipped["unsafe_name"] != 1 || img.Skipped["empty"] != 1 {
		t.Fatalf("skipped = %v", img.Skipped)
	}
	wf := option(opts, entity.PreviewWorkflow)
	if wf.Count != 1 || !slices.Equal(wf.SourcePaths, []string{"flow.json"}) || wf.Skipped["too_large"] != 1 {
		t.Fatalf("workflow = %+v", wf)
	}
}

func TestDetectOptions_CaseCollision_FirstKeptAndReported(t *testing.T) {
	// First by raw-name bytes: "A.png" < "a.png" and "dir/a.png" < `dir\A.png` ('/' < '\').
	img := option(DetectOptions(tree(PreviewEntry{Path: "A.png", Size: 9}, PreviewEntry{Path: "a.png", Size: 9}, PreviewEntry{Path: `dir\A.png`, Size: 9}, PreviewEntry{Path: "dir/a.png", Size: 9})), entity.PreviewImages)
	if !slices.Equal(img.SourcePaths, []string{"A.png", "dir/a.png"}) || img.Skipped["name_collision"] != 2 {
		t.Fatalf("%+v", img)
	}
}

func TestDetectOptions_AtMost48Paths(t *testing.T) {
	var entries []PreviewEntry
	for i := 0; i < 60; i++ {
		entries = append(entries, PreviewEntry{Path: string(rune('a'+i%26)) + string(rune('a'+i/26)) + ".png", Size: 1})
	}
	img := option(DetectOptions(entries), entity.PreviewImages)
	if img.Count != 60 || len(img.SourcePaths) != entity.MaxPreviewCandidates {
		t.Fatalf("count %d, paths %d", img.Count, len(img.SourcePaths))
	}
}
