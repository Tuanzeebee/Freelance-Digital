package usecase

import (
	"path"
	"slices"
	"strings"

	imaging "github.com/Tuanzeebee/Freelance-Digital/packages/go-imaging"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/site"
)

// NormalizeEntry turns a zip entry name into the name previews use (spec §8): backslashes become
// slashes, empty and "." segments go; absolute names, drive letters, "..", NUL and directories
// are refused. The result is never used as an object key (keys carry ids and numbers only).
func NormalizeEntry(raw string) (string, bool) {
	if raw == "" || strings.ContainsRune(raw, 0) {
		return "", false
	}
	s := strings.ReplaceAll(raw, `\`, "/")
	if strings.HasPrefix(s, "/") || strings.HasSuffix(s, "/") || (len(s) >= 2 && s[1] == ':') {
		return "", false
	}
	var parts []string
	for _, seg := range strings.Split(s, "/") {
		switch seg {
		case "", ".":
			continue
		case "..":
			return "", false
		}
		parts = append(parts, seg)
	}
	if len(parts) == 0 {
		return "", false
	}
	return strings.Join(parts, "/"), true
}

// PreviewOption is one strategy the stored file tree offers (GET /preview-options).
type PreviewOption struct {
	Strategy    string         `json:"strategy"`
	Count       int            `json:"count"`
	SourcePaths []string       `json:"source_paths"` // normalised, at most MaxPreviewCandidates
	Skipped     map[string]int `json:"skipped,omitempty"`
	Reason      string         `json:"reason,omitempty"` // "none_found" when Count is 0
}

var imageExts = []string{".png", ".jpg", ".jpeg", ".webp"}

// officeExts are the Office types of PE-2 (D-23 Q4); the worker confirms them from the bytes.
var officeExts = []string{".pptx", ".docx", ".xlsx", ".odp", ".odt", ".ppt", ".doc"}

// DetectOptions lists preview candidates from the stored tree by extension and size, without
// opening the bundle; the worker confirms the real type from the bytes when it renders. Names
// are taken in raw byte order, so of two names equal but for case the first wins and the other
// is counted as a collision.
func DetectOptions(tree []PreviewEntry) []PreviewOption {
	sorted := slices.Clone(tree)
	slices.SortFunc(sorted, func(a, b PreviewEntry) int { return strings.Compare(a.Path, b.Path) })
	img := PreviewOption{Strategy: entity.PreviewImages, SourcePaths: []string{}, Skipped: map[string]int{}}
	wf := PreviewOption{Strategy: entity.PreviewWorkflow, SourcePaths: []string{}, Skipped: map[string]int{}}
	pdf := PreviewOption{Strategy: entity.PreviewPDF, SourcePaths: []string{}, Skipped: map[string]int{}}
	office := PreviewOption{Strategy: entity.PreviewOffice, SourcePaths: []string{}, Skipped: map[string]int{}}
	seen := map[*PreviewOption]map[string]bool{&img: {}, &wf: {}, &pdf: {}, &office: {}}
	var names []string
	for _, e := range sorted {
		if name, ok := NormalizeEntry(e.Path); ok {
			names = append(names, name)
		}
		ext := strings.ToLower(path.Ext(e.Path))
		opt, limit := &img, int64(imaging.MaxBytes)
		switch {
		case slices.Contains(imageExts, ext):
		case ext == ".json":
			opt, limit = &wf, entity.MaxWorkflowBytes
		case ext == ".pdf":
			opt, limit = &pdf, entity.MaxPDFBytes
		case slices.Contains(officeExts, ext):
			opt, limit = &office, entity.MaxOfficeBytes
		default:
			continue
		}
		name, ok := NormalizeEntry(e.Path)
		key := strings.ToLower(name)
		switch {
		case !ok:
			opt.Skipped["unsafe_name"]++
		case e.Size == 0:
			opt.Skipped["empty"]++
		case e.Size > limit:
			opt.Skipped["too_large"]++
		case seen[opt][key]:
			opt.Skipped["name_collision"]++
		default:
			seen[opt][key] = true
			opt.Count++
			if len(opt.SourcePaths) < entity.MaxPreviewCandidates {
				opt.SourcePaths = append(opt.SourcePaths, name)
			}
		}
	}
	// site (PE-2 Part B): directories holding an index.html, shallowest first
	roots := site.Roots(names)
	sites := PreviewOption{Strategy: entity.PreviewSite, Count: len(roots), SourcePaths: roots[:min(len(roots), entity.MaxPreviewCandidates)]}
	if sites.SourcePaths == nil {
		sites.SourcePaths = []string{}
	}
	for _, o := range []*PreviewOption{&img, &wf, &pdf, &office, &sites} {
		if o.Count == 0 {
			o.Reason = "none_found"
		}
		if len(o.Skipped) == 0 {
			o.Skipped = nil
		}
	}
	return []PreviewOption{img, wf, pdf, office, sites}
}
