package usecase

// Freeze policy for violation reports (spec §7.1, D2). Freezing every report
// would let competitors lock each other's assets, so an asset is only
// frozen during review on one of these grounds; otherwise it stays on sale
// and moderators see it as "being reported". A freeze is reversible and
// time-boxed; it decides nothing about the case: nothing that reads the AI
// similarity may reach transition() (TestNoCodePath_ConfidenceDrivesTransition).
// It lives here, not in package rules, because rules never sees a probability.
const (
	FreezeMalware       = "malware_confirmed"   // the platform's own scan of the sealed original
	FreezeRightsHolder  = "rights_holder_match" // KYC'd rights holder + very high similarity
	FreezeManyReporters = "independent_reports" // several reporters from different networks
	SimilarityThreshold = 0.95                  // [GIẢ ĐỊNH] spec §7.1
	IndependentReports  = 3                     // [GIẢ ĐỊNH] spec §7.1
)

// FreezeFacts are what the case knows when a report, a scan or an AI check
// arrives. Reporters with 3+ active bad-faith strikes are already left out
// (spec §7.2).
type FreezeFacts struct {
	MalwareConfirmed   bool    // scanner flagged the sealed original
	RightsHolderKYC    bool    // a KYC-verified account reported as the rights holder
	MaxSimilarity      float64 // highest AI similarity to a reporter's original (0: none yet)
	IndependentReports int     // min(distinct reporters, distinct client IPs)
}

// FreezeReason returns why the asset should be frozen, or "" to leave it on sale.
func FreezeReason(f FreezeFacts) string {
	switch {
	case f.MalwareConfirmed:
		return FreezeMalware
	case f.RightsHolderKYC && f.MaxSimilarity >= SimilarityThreshold:
		return FreezeRightsHolder
	case f.IndependentReports >= IndependentReports:
		return FreezeManyReporters
	}
	return ""
}
