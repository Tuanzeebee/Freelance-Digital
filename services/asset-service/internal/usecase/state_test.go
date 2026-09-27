package usecase

import (
	"testing"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
)

var allStatuses = []string{
	entity.StatusDraft, entity.StatusPending, entity.StatusDetecting, entity.StatusPassed,
	entity.StatusHold, entity.StatusRejected, entity.StatusFailed, entity.StatusUploadFailed,
	entity.StatusRegistering, entity.StatusRegistered, entity.StatusAbandoned,
}

// expected is the spec v2 §3.2 table, written out independently of `edges`
// so a typo in either side fails the test.
var expected = map[[2]string]bool{
	{entity.StatusDraft, entity.StatusPending}:          true,
	{entity.StatusDraft, entity.StatusAbandoned}:        true,
	{entity.StatusPending, entity.StatusDetecting}:      true,
	{entity.StatusPending, entity.StatusUploadFailed}:   true,
	{entity.StatusPending, entity.StatusRejected}:       true,
	{entity.StatusDetecting, entity.StatusPassed}:       true,
	{entity.StatusDetecting, entity.StatusHold}:         true,
	{entity.StatusDetecting, entity.StatusRejected}:     true,
	{entity.StatusDetecting, entity.StatusFailed}:       true,
	{entity.StatusFailed, entity.StatusDetecting}:       true,
	{entity.StatusHold, entity.StatusPassed}:            true,
	{entity.StatusHold, entity.StatusRejected}:          true,
	{entity.StatusPassed, entity.StatusRegistering}:     true,
	{entity.StatusPassed, entity.StatusAbandoned}:       true,
	{entity.StatusRegistering, entity.StatusRegistered}: true,
	{entity.StatusRegistering, entity.StatusPassed}:     true,
}

func TestCanTransition_EveryPairMatchesSpecTable(t *testing.T) {
	for _, from := range allStatuses {
		for _, to := range allStatuses {
			want := expected[[2]string{from, to}]
			if got := CanTransition(from, to); got != want {
				t.Errorf("CanTransition(%s, %s) = %v, want %v", from, to, got, want)
			}
		}
	}
}

func TestCanTransition_TerminalStatesHaveNoExits(t *testing.T) {
	for _, s := range []string{entity.StatusRejected, entity.StatusUploadFailed, entity.StatusRegistered, entity.StatusAbandoned} {
		if len(edges[s]) != 0 {
			t.Errorf("%s must be terminal, has exits %v", s, edges[s])
		}
	}
}
