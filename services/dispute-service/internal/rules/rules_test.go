package rules

import (
	"strings"
	"testing"
)

var intact = Facts{Available: true, DecryptOK: true, ArchiveOK: true, HashMatches: true, ScanOK: true}

func TestEvaluate_EachRule(t *testing.T) {
	for name, tc := range map[string]struct {
		f    Facts
		rule string
	}{
		"intact":                   {intact, ""},
		"nothing to check":         {Facts{}, ""},
		"tampered":                 {Facts{Available: true}, R1HashMismatch},
		"corrupt archive":          {Facts{Available: true, DecryptOK: true, ScanOK: true}, R2Corrupted},
		"other archive":            {Facts{Available: true, DecryptOK: true, ArchiveOK: true, ScanOK: true}, R1HashMismatch},
		"malware":                  {Facts{Available: true, DecryptOK: true, ArchiveOK: true, HashMatches: true, ScanOK: true, Malware: true, Signature: "Eicar"}, R3Malware},
		"malware wins":             {Facts{Available: true, DecryptOK: true, ScanOK: true, Malware: true, Signature: "Eicar"}, R3Malware},
		"unscanned is not malware": {Facts{Available: true, DecryptOK: true, ArchiveOK: true, HashMatches: true, Malware: true}, ""},
	} {
		m, ok := Evaluate(tc.f)
		if ok != (tc.rule != "") || m.RuleID != tc.rule {
			t.Errorf("%s: got %q %v, want %q", name, m.RuleID, ok, tc.rule)
		}
	}
}

// Every combination of facts: a rule fires only on a proven defect, and a
// fired rule only ever favours the buyer with a real rationale (spec §6).
func TestEvaluate_AllFacts_OnlyFavorBuyerOnProvenDefect(t *testing.T) {
	for bits := 0; bits < 1<<6; bits++ {
		f := Facts{Available: bits&1 != 0, DecryptOK: bits&2 != 0, ArchiveOK: bits&4 != 0,
			HashMatches: bits&8 != 0, ScanOK: bits&16 != 0, Malware: bits&32 != 0, Signature: "Sig"}
		m, ok := Evaluate(f)
		defect := f.Available && (!f.DecryptOK || !f.ArchiveOK || !f.HashMatches || (f.ScanOK && f.Malware))
		if ok != defect {
			t.Errorf("%+v: matched=%v, defect=%v", f, ok, defect)
		}
		if ok && (m.Outcome != "favor_buyer" || len(m.Rationale) < 50 || !strings.Contains(m.Rationale, m.RuleID)) {
			t.Errorf("%+v: %+v", f, m)
		}
	}
}

func TestAssetRemoved_FavorsBuyerAndNamesTheCase(t *testing.T) {
	m := AssetRemoved("VIO-2026-000007")
	if m.RuleID != R7AssetRemoved || m.Outcome != "favor_buyer" || len(m.Rationale) < 50 ||
		!strings.Contains(m.Rationale, "VIO-2026-000007") || !strings.Contains(m.Rationale, R7AssetRemoved) {
		t.Fatalf("%+v", m)
	}
}
