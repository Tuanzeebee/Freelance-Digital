package usecase

import "testing"

func TestFreezeReason_Policy(t *testing.T) {
	for name, tc := range map[string]struct {
		f    FreezeFacts
		want string
	}{
		"ordinary report":                  {FreezeFacts{IndependentReports: 1}, ""},
		"malware confirmed":                {FreezeFacts{MalwareConfirmed: true}, FreezeMalware},
		"rights holder, high similarity":   {FreezeFacts{RightsHolderKYC: true, MaxSimilarity: 0.95}, FreezeRightsHolder},
		"rights holder, lower similarity":  {FreezeFacts{RightsHolderKYC: true, MaxSimilarity: 0.94}, ""},
		"high similarity, no KYC holder":   {FreezeFacts{MaxSimilarity: 0.99}, ""},
		"two independent reports":          {FreezeFacts{IndependentReports: 2}, ""},
		"three independent reports":        {FreezeFacts{IndependentReports: 3}, FreezeManyReporters},
		"malware wins over other grounds":  {FreezeFacts{MalwareConfirmed: true, IndependentReports: 5}, FreezeMalware},
		"rights holder before many voices": {FreezeFacts{RightsHolderKYC: true, MaxSimilarity: 1, IndependentReports: 3}, FreezeRightsHolder},
	} {
		if got := FreezeReason(tc.f); got != tc.want {
			t.Errorf("%s: got %q, want %q", name, got, tc.want)
		}
	}
}
