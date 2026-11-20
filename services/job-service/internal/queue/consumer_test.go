package queue

import (
	"errors"
	"fmt"
	"testing"
)

func TestDecide_Outcomes(t *testing.T) {
	transient := errors.New("db down")
	cases := []struct {
		name        string
		err         error
		redelivered bool
		want        Disposition
	}{
		{"handled", nil, false, Ack},
		{"permanent", fmt.Errorf("bad: %w", ErrPermanent), false, Ack},
		{"transient first delivery", transient, false, Requeue},
		// the batch is requested again after ANCHOR_RETRY_AFTER, so a second failure is dropped, not parked
		{"transient redelivery", transient, true, Drop},
	}
	for _, c := range cases {
		if got := Decide(c.err, c.redelivered); got != c.want {
			t.Errorf("%s: Decide = %v, want %v", c.name, got, c.want)
		}
	}
}

// A stack without ai-service (make up) must still publish job events: matching is best effort (ADR-058).
func TestMandatory_MatchRequested_BestEffort(t *testing.T) {
	if Mandatory("job.match_requested") {
		t.Fatal("job.match_requested is mandatory")
	}
	if !Mandatory("job.closed") {
		t.Fatal("job events stay mandatory")
	}
}

// An anchor request nobody consumes (a stack without blockchain-service) must not be mandatory: the
// broker would return it, the relay would retry it forever and every job event behind it would wait.
func TestMandatory_AnchorRequestedBestEffort_JobEventsMandatory(t *testing.T) {
	if Mandatory("anchor.requested") {
		t.Fatal("anchor.requested is mandatory")
	}
	if Mandatory("image.moderate") { // a stack without ai-service; the moderation sweep re-sends it
		t.Fatal("image.moderate is mandatory")
	}
	for _, key := range []string{"job.closed", "job.contract_signed", "job.proposal_submitted"} {
		if !Mandatory(key) {
			t.Fatalf("%s is not mandatory", key)
		}
	}
}
