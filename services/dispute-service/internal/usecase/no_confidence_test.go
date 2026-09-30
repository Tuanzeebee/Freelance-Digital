package usecase

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"strings"
	"testing"
)

// spec test 27 / D1: no code path lets an AI confidence move a case. Every
// function of this package that reads a Confidence field must not reach —
// directly or through any chain of calls in the package — a function that
// writes cases.status. The rules package must not know confidence at all.
func TestNoCodePath_ConfidenceDrivesTransition(t *testing.T) {
	funcs := parsePkg(t, ".")
	calls, readsConf := map[string][]string{}, map[string]bool{}
	// Any reference counts as an edge, not only calls: a method value handed
	// to a callback (`job := u.AdvanceDue`) is a path too. Over-approximating
	// is the safe side here.
	for name, body := range funcs {
		ast.Inspect(body, func(n ast.Node) bool {
			switch x := n.(type) {
			case *ast.SelectorExpr:
				if x.Sel.Name == "Confidence" {
					readsConf[name] = true
				}
				calls[name] = append(calls[name], x.Sel.Name)
			case *ast.Ident:
				calls[name] = append(calls[name], x.Name)
			}
			return true
		})
	}
	// status writers, then everything that can reach them (fixpoint)
	moves := map[string]bool{"transition": true}
	for changed := true; changed; {
		changed = false
		for name, cs := range calls {
			for _, c := range cs {
				if moves[c] && !moves[name] {
					moves[name], changed = true, true
				}
			}
		}
	}
	for _, must := range []string{"decide", "close", "toAnalysis", "closeByAgreement", "AdvanceDue", "ApplyIntegrity"} {
		if !moves[must] {
			t.Fatalf("call graph lost %s: the check would be vacuous", must)
		}
	}
	if !readsConf["ApplyAIAnalysis"] {
		t.Fatal("ApplyAIAnalysis no longer reads Confidence: the check would be vacuous")
	}
	for name := range readsConf {
		if moves[name] {
			t.Errorf("%s reads an AI confidence and can change a case's status (D1)", name)
		}
	}
	for name, body := range parsePkg(t, "../rules") {
		ast.Inspect(body, func(n ast.Node) bool {
			if id, ok := n.(*ast.Ident); ok && strings.Contains(strings.ToLower(id.Name), "confidence") {
				t.Errorf("rules.%s mentions %s: the deterministic branch must not see probabilities", name, id.Name)
			}
			return true
		})
	}
}

// parsePkg returns the non-test top-level declarations of a directory by
// name (methods by method name), with type declarations included as nodes.
func parsePkg(t *testing.T, dir string) map[string]ast.Node {
	t.Helper()
	fset := token.NewFileSet()
	pkgs, err := parser.ParseDir(fset, dir, func(fi fs.FileInfo) bool { return !strings.HasSuffix(fi.Name(), "_test.go") }, 0)
	if err != nil || len(pkgs) == 0 {
		t.Fatalf("parse %s: %v", dir, err)
	}
	out := map[string]ast.Node{}
	for _, p := range pkgs {
		for fname, f := range p.Files {
			for _, d := range f.Decls {
				switch x := d.(type) {
				case *ast.FuncDecl:
					if x.Body != nil {
						out[x.Name.Name] = x.Body
					}
				case *ast.GenDecl:
					out[fname+":"+x.Tok.String()+":"+fset.Position(x.Pos()).String()] = x
				}
			}
		}
	}
	return out
}
