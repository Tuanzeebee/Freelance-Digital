// Package profanity masks offensive words in user text with '*' (ADR-067).
//
// It matches whole words and short phrases from vi.txt and en.txt, never substrings, so
// "class" or "assessment" are safe. Before matching it lowercases the text, puts it in NFC
// (macOS sends Vietnamese decomposed), and also tries each word with leet digits read as
// letters ("sh1t"), with stretched letters shortened ("đmmmm", "fuuuck"), and with single
// letters split by dots or spaces joined back ("đ.m", "v c l").
package profanity

import (
	"bufio"
	"embed"
	"sort"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"
)

//go:embed vi.txt en.txt
var files embed.FS

// byFirst holds every phrase, keyed by its first word.
var byFirst = load()

func load() map[string][][]string {
	out := map[string][][]string{}
	for _, name := range []string{"vi.txt", "en.txt"} {
		f, err := files.Open(name)
		if err != nil {
			panic("profanity: " + err.Error())
		}
		sc := bufio.NewScanner(f)
		for sc.Scan() {
			line := strings.TrimSpace(sc.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			words := strings.Fields(strings.ToLower(norm.NFC.String(line)))
			out[words[0]] = append(out[words[0]], words)
		}
		_ = f.Close()
	}
	return out
}

type token struct {
	start, end int // byte offsets in the NFC text
	forms      []string
}

// Mask returns s with every listed word replaced by one '*' per letter. Text without a match
// comes back unchanged; text with one comes back in NFC.
func Mask(s string) string {
	if s == "" {
		return s
	}
	text := norm.NFC.String(s)
	words, joined := tokenize(text)
	var spans [][2]int
	for i := 0; i < len(words); i++ {
		if n := matchAt(words, i); n > 0 {
			for _, t := range words[i : i+n] {
				spans = append(spans, [2]int{t.start, t.end})
			}
			i += n - 1
		}
	}
	for _, t := range joined {
		if matchAt([]token{t}, 0) == 1 {
			spans = append(spans, [2]int{t.start, t.end})
		}
	}
	if len(spans) == 0 {
		return s
	}
	sort.Slice(spans, func(a, b int) bool { return spans[a][0] < spans[b][0] })
	var b strings.Builder
	b.Grow(len(text))
	last := 0
	for _, sp := range spans {
		if sp[1] <= last {
			continue
		}
		from := max(sp[0], last)
		b.WriteString(text[last:from])
		b.WriteString(strings.Repeat("*", utf8.RuneCountInString(text[from:sp[1]])))
		last = sp[1]
	}
	b.WriteString(text[last:])
	return b.String()
}

// matchAt returns how many tokens from i make up the longest listed phrase, or 0.
func matchAt(toks []token, i int) int {
	best := 0
	for _, first := range toks[i].forms {
		for _, p := range byFirst[first] {
			if len(p) > best && i+len(p) <= len(toks) && phraseAt(toks[i:], p) {
				best = len(p)
			}
		}
	}
	return best
}

func phraseAt(toks []token, p []string) bool {
	for j, w := range p {
		if !contains(toks[j].forms, w) {
			return false
		}
	}
	return true
}

func contains(xs []string, x string) bool {
	for _, y := range xs {
		if y == x {
			return true
		}
	}
	return false
}

func isWordRune(r rune) bool {
	return unicode.IsLetter(r) || unicode.IsDigit(r) || unicode.Is(unicode.Mn, r)
}

// tokenize splits text into words. A run of single letters split only by dots, dashes,
// underscores, stars or one space ("đ.m", "v c l") becomes one more word spanning the run,
// so it is matched as if it were written together.
func tokenize(text string) (words, joined []token) {
	start := -1
	for i, r := range text {
		if isWordRune(r) {
			if start < 0 {
				start = i
			}
			continue
		}
		if start >= 0 {
			words = append(words, token{start: start, end: i})
			start = -1
		}
	}
	if start >= 0 {
		words = append(words, token{start: start, end: len(text)})
	}
	for i := range words {
		words[i].forms = forms(strings.ToLower(text[words[i].start:words[i].end]))
	}
	return words, joinedLetters(text, words)
}

func joinedLetters(text string, words []token) []token {
	var out []token
	for i := 0; i < len(words); {
		j := i
		for j+1 < len(words) && single(text, words[j]) && single(text, words[j+1]) && shortGap(text[words[j].end:words[j+1].start]) {
			j++
		}
		if j > i {
			var b strings.Builder
			for k := i; k <= j; k++ {
				b.WriteString(text[words[k].start:words[k].end])
			}
			out = append(out, token{start: words[i].start, end: words[j].end, forms: forms(strings.ToLower(b.String()))})
		}
		i = j + 1
	}
	return out
}

func single(text string, t token) bool { return utf8.RuneCountInString(text[t.start:t.end]) == 1 }

func shortGap(gap string) bool {
	if gap == "" || len(gap) > 3 {
		return false
	}
	return strings.Trim(gap, " ._-*") == "" && strings.Count(gap, " ") <= 1
}

var leet = strings.NewReplacer("0", "o", "1", "i", "3", "e", "4", "a", "5", "s", "7", "t")

// forms is the word itself, read with leet digits as letters, and with letters repeated
// three or more times shortened to one and to two ("đmmmm" → "đm", "fuuuck" → "fuck").
func forms(w string) []string {
	out := []string{w}
	add := func(x string) {
		if !contains(out, x) {
			out = append(out, x)
		}
	}
	if l := leet.Replace(w); l != w && strings.IndexFunc(w, unicode.IsLetter) >= 0 {
		add(l)
	}
	for _, x := range append([]string(nil), out...) {
		add(squeeze(x, 1))
		add(squeeze(x, 2))
	}
	return out
}

// squeeze shortens every run of three or more equal runes to keep runes.
func squeeze(w string, keep int) string {
	rs := []rune(w)
	out := rs[:0:0]
	for i := 0; i < len(rs); {
		j := i
		for j < len(rs) && rs[j] == rs[i] {
			j++
		}
		n := j - i
		if n >= 3 {
			n = keep
		}
		for k := 0; k < n; k++ {
			out = append(out, rs[i])
		}
		i = j
	}
	return string(out)
}
