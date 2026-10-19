// Package rules is the deterministic branch of dispute analysis (spec §6,
// Prova-M26/F48, ADR-006 Q11). It decides only on facts the platform
// re-derived itself from the file buyers download — never on a claim, never
// on a probability. Pure Go: no I/O, no ML, nothing that could carry a
// confidence score.
//
// v1 rules only ever favour the buyer: wrongly refunding can be appealed and
// is covered by the reserve, wrongly rejecting a buyer costs more trust
// (spec §6). Anything else goes to a human.
package rules

// Version is recorded with every rule decision (rule_id@version).
const Version = "v1"

// Rule ids (spec §6). R4/R5 wait for the functional verifier (M13); R6 was
// dropped with the job flow.
const (
	R1HashMismatch = "R1_HASH_MISMATCH"
	R2Corrupted    = "R2_CORRUPTED"
	R3Malware      = "R3_MALWARE"
	R7AssetRemoved = "R7_ASSET_REMOVED_FOR_VIOLATION"
)

// Facts is asset-worker's re-check of the sealed original (asset.integrity_checked).
type Facts struct {
	Available   bool // a sealed original existed to check
	DecryptOK   bool // ciphertext authenticated: unchanged since sealing
	ArchiveOK   bool // opens as a zip within the upload limits
	HashMatches bool // canonical hash == content_hash verified at listing
	ScanOK      bool // the scanner read the whole file; heuristic results (Heuristics.Encrypted.*, Heuristics.Limits.*) come back true with Malware=false
	Malware     bool // ClamAV flagged it with current signatures
	Signature   string
}

// Match is a rule that fired.
type Match struct {
	RuleID    string
	Outcome   string // always "favor_buyer" in v1
	Rationale string // shown to both parties
}

// Evaluate returns the first rule the facts prove, most serious first.
// Nothing checkable (no original) or nothing wrong means no match.
func Evaluate(f Facts) (Match, bool) {
	if !f.Available {
		return Match{}, false
	}
	switch {
	case f.ScanOK && f.Malware:
		return Match{R3Malware, "favor_buyer", "Automatic decision (rule " + R3Malware + " " + Version +
			"): the platform re-scanned the delivered file and the malware scanner detected " + f.Signature + "."}, true
	case !f.DecryptOK:
		return Match{R1HashMismatch, "favor_buyer", "Automatic decision (rule " + R1HashMismatch + " " + Version +
			"): the stored file was modified after it was verified and sealed, so the buyer did not receive the verified asset."}, true
	case !f.ArchiveOK:
		return Match{R2Corrupted, "favor_buyer", "Automatic decision (rule " + R2Corrupted + " " + Version +
			"): the delivered archive cannot be opened when the platform re-checks it."}, true
	case !f.HashMatches:
		return Match{R1HashMismatch, "favor_buyer", "Automatic decision (rule " + R1HashMismatch + " " + Version +
			"): the delivered archive's fingerprint differs from the one verified at listing."}, true
	}
	return Match{}, false
}

// AssetRemoved is R7: an admin enforced a violation on the asset and removed
// it (two admins, D9), so every order still inside its claim window is
// refunded (spec §7.3 step 2). The fact is the enforcement, not a score.
func AssetRemoved(violationCaseNo string) Match {
	return Match{R7AssetRemoved, "favor_buyer", "Automatic decision (rule " + R7AssetRemoved + " " + Version +
		"): the asset was removed from the platform for a confirmed violation (case " + violationCaseNo +
		"), so the buyer is refunded."}
}
