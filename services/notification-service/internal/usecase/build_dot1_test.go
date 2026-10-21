package usecase

import (
	"errors"
	"testing"

	"github.com/google/uuid"
)

// Wave 1 events (spec 2026-10-20-dot1 §3). Every value in data is a string.

func dot1Payload(t *testing.T, extra map[string]any) []byte {
	m := map[string]any{"event_id": "e9", "schema_version": 1, "job_id": jobID, "job_title": "Landing page",
		"client_id": clientID, "occurred_at": "2026-10-20T10:00:00Z"}
	for k, v := range extra {
		m[k] = v
	}
	return payload(t, m)
}

func TestBuild_Dot1Kinds(t *testing.T) {
	jobData := map[string]any{"job_id": jobID.String(), "job_title": "Landing page"}
	freelC := uuid.MustParse("88888888-8888-8888-8888-888888888888")
	for _, c := range []struct {
		name, key string
		payload   []byte
		wants     []want
	}{
		{"proposal rejected tells the freelancer", TopicProposalRejected,
			dot1Payload(t, map[string]any{"proposal_id": propID, "freelancer_id": freelA}),
			[]want{{freelA, "job.proposal_rejected", jobData}}},
		{"invitation created, one per freelancer", TopicInvitationCreated,
			dot1Payload(t, map[string]any{"freelancer_ids": []uuid.UUID{freelA, freelB, freelC}}),
			[]want{{freelA, "job.invitation_created", jobData}, {freelB, "job.invitation_created", jobData}, {freelC, "job.invitation_created", jobData}}},
		{"job updated, important", TopicJobUpdated,
			dot1Payload(t, map[string]any{"revision": 2, "changed_fields": []string{"description", "skills"}, "important": true,
				"applicant_ids": []uuid.UUID{freelA}}),
			[]want{{freelA, "job.updated", map[string]any{"job_id": jobID.String(), "job_title": "Landing page",
				"fields": "description,skills", "important": "1"}}}},
		{"job updated, not important", TopicJobUpdated,
			dot1Payload(t, map[string]any{"revision": 3, "changed_fields": []string{"title"}, "important": false,
				"applicant_ids": []uuid.UUID{freelA, freelB}}),
			[]want{
				{freelA, "job.updated", map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "fields": "title", "important": ""}},
				{freelB, "job.updated", map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "fields": "title", "important": ""}},
			}},
		{"nda version created, version as a string", TopicNDAVersionCreated,
			dot1Payload(t, map[string]any{"version": 2, "recipient_ids": []uuid.UUID{freelB}}),
			[]want{{freelB, "job.nda_version_created", map[string]any{"job_id": jobID.String(), "job_title": "Landing page", "version": "2"}}}},
		{"nobody to tell is no notification", TopicNDAVersionCreated,
			dot1Payload(t, map[string]any{"version": 2, "recipient_ids": []uuid.UUID{}}), nil},
		{"producer fields never copied", TopicInvitationCreated,
			dot1Payload(t, map[string]any{"freelancer_ids": []uuid.UUID{freelA}, "message": "call me", "description": "secret"}),
			[]want{{freelA, "job.invitation_created", jobData}}},
	} {
		t.Run(c.name, func(t *testing.T) {
			got, err := BuildNotifications(ExchangePlatformEvents, c.key, c.payload, "msg-9")
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			assertNotifications(t, got, c.wants, "msg-9")
		})
	}
}

func TestBuild_ProposalRejected_NoFreelancer_Permanent(t *testing.T) {
	_, err := BuildNotifications(ExchangePlatformEvents, TopicProposalRejected, dot1Payload(t, map[string]any{"proposal_id": propID}), "m")
	if !errors.Is(err, ErrPermanent) {
		t.Fatalf("err = %v, want ErrPermanent", err)
	}
}
