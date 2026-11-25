package usecase

import (
	"encoding/hex"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

func TestReviewDueAt_VietnamDayBoundary(t *testing.T) {
	cases := []struct{ at, want string }{
		// 23:59 VN on 1 Nov is still 1 Nov: due 00:00 VN on 5 Nov (3 days + 1)
		{"2026-11-01T16:59:00Z", "2026-11-04T17:00:00Z"},
		// 00:00 VN on 2 Nov is a new day
		{"2026-11-01T17:00:00Z", "2026-11-05T17:00:00Z"},
	}
	for _, tc := range cases {
		at, _ := time.Parse(time.RFC3339, tc.at)
		if got := reviewDueAt(at, 3).Format(time.RFC3339); got != tc.want {
			t.Errorf("reviewDueAt(%s, 3) = %s, want %s", tc.at, got, tc.want)
		}
	}
}

func TestAutoAcceptBasis_ContractV1Never_UnknownNever(t *testing.T) {
	for _, tpl := range []string{contractTemplateV1, "", "contract-v9"} {
		if autoAcceptBasis(&entity.Contract{Template: tpl}) {
			t.Errorf("%q has an auto-accept basis", tpl)
		}
	}
}

func TestSchemaVersionFor_DeliveryAndPaymentKeysOnly(t *testing.T) {
	two := []string{TopicDeliverySubmitted, TopicDeliveryRevisionRequested, TopicDeliveryAccepted, TopicContractCompleted,
		TopicPaymentDeclared, TopicPaymentConfirmed, TopicPaymentContested}
	for _, k := range two {
		if schemaVersionFor(k) != 2 {
			t.Errorf("%s: want 2", k)
		}
	}
	for _, k := range []string{TopicContractTerminated, TopicBoardChanged, "job.anchor.requested"} {
		if schemaVersionFor(k) != 1 {
			t.Errorf("%s: want 1", k)
		}
	}
}

func TestValidateDelivery_Rules(t *testing.T) {
	id := uuid.New()
	cases := []struct {
		name  string
		in    DeliveryInput
		field string // "" = valid
	}{
		{"link only", DeliveryInput{Note: "x", Links: []string{"https://a.com/x"}}, ""},
		{"file only", DeliveryInput{Note: "x", FileIDs: []uuid.UUID{id}}, ""},
		{"empty", DeliveryInput{Note: "x"}, "file_ids"},
		{"no note", DeliveryInput{Links: []string{"https://a.com"}}, "note"},
		{"http", DeliveryInput{Note: "x", Links: []string{"http://a.com"}}, "links[0]"},
		{"userinfo", DeliveryInput{Note: "x", Links: []string{"https://u:p@a.com"}}, "links[0]"},
		{"no host", DeliveryInput{Note: "x", Links: []string{"https:///x"}}, "links[0]"},
		{"too long", DeliveryInput{Note: "x", Links: []string{"https://a.com/" + strings.Repeat("a", 500)}}, "links[0]"},
		{"six links", DeliveryInput{Note: "x", Links: slices.Repeat([]string{"https://a.com"}, 6)}, "links"},
		{"twice", DeliveryInput{Note: "x", FileIDs: []uuid.UUID{id, id}}, "file_ids"},
		{"rtl override", DeliveryInput{Note: "a‮b", Links: []string{"https://a.com"}}, "note"},
	}
	for _, tc := range cases {
		err := validateDelivery(tidyDelivery(tc.in))
		var ve *ValidationError
		switch {
		case tc.field == "" && err != nil:
			t.Errorf("%s: %v", tc.name, err)
		case tc.field != "" && (!errors.As(err, &ve) || ve.Fields[tc.field] == ""):
			t.Errorf("%s: %v, want field %s", tc.name, err, tc.field)
		}
	}
}

// The manifest format is frozen: a change makes stored manifests unverifiable.
func TestDeliveryManifest_GoldenAndFileOrderFree(t *testing.T) {
	cid := uuid.MustParse("11111111-2222-3333-4444-555555555555")
	a := entity.Attachment{Filename: "a.pdf", SizeBytes: 3, ContentHash: []byte{0xbb}}
	b := entity.Attachment{Filename: "b.png", SizeBytes: 4, ContentHash: []byte{0xaa}}
	got := hex.EncodeToString(deliveryManifest(cid, 1, 2, "ghi chú\nfile:x", []string{"https://a.com"}, []entity.Attachment{a, b}))
	if again := hex.EncodeToString(deliveryManifest(cid, 1, 2, "ghi chú\nfile:x", []string{"https://a.com"}, []entity.Attachment{b, a})); again != got {
		t.Fatalf("file order changes the manifest: %s vs %s", got, again)
	}
	const golden = "c9705cd09e00b959065d63dab76a2d5d373116ec4edfa3d6a89796c5072367d7"
	if got != golden {
		t.Fatalf("manifest = %s, want %s", got, golden)
	}
	if hex.EncodeToString(deliveryManifest(cid, 1, 3, "ghi chú\nfile:x", []string{"https://a.com"}, []entity.Attachment{a, b})) == got {
		t.Fatal("version not in the manifest")
	}
}

func TestMilestoneStates_DerivedFromRecord(t *testing.T) {
	now := time.Date(2026, 11, 9, 3, 0, 0, 0, time.UTC)
	c := &entity.Contract{Status: contractSigned, Template: contractTemplateV1}
	ms := []entity.Milestone{{Seq: 1, DueDate: "2026-11-01", ReviewDays: 3, MaxRevisions: 1}, {Seq: 2, DueDate: "2026-12-01", ReviewDays: 3},
		{Seq: 3, DueDate: "2026-12-01", ReviewDays: 3}}
	d1, d2, d3 := uuid.New(), uuid.New(), uuid.New()
	rec := &repository.DeliveryRecord{
		Deliveries: []entity.Delivery{
			{ID: d1, MilestoneSeq: 1, Version: 1, At: now.Add(-20 * 24 * time.Hour)}, // before the due date
			{ID: d2, MilestoneSeq: 1, Version: 2, At: now.Add(-1 * time.Hour)},
			{ID: d3, MilestoneSeq: 2, Version: 1, At: now.Add(-10 * 24 * time.Hour)},
		},
		Reviews: []entity.DeliveryReview{{DeliveryID: d1, Decision: decisionRevision}},
	}
	got := milestoneStates(c, ms, rec, now)
	m1, m2, m3 := got[0], got[1], got[2]
	if m1.State != milestoneInReview || m1.RevisionsUsed != 1 || len(m1.Deliveries) != 2 || m1.Deliveries[0].Version != 2 ||
		m1.ReviewOverdue || !m1.ReviewOpen || m1.Late {
		t.Errorf("m1 = %+v", m1)
	}
	// overdue on contract-v1: still open to the client (X1-A)
	if m2.State != milestoneInReview || !m2.ReviewOverdue || !m2.ReviewOpen {
		t.Errorf("m2 = %+v", m2)
	}
	if m3.State != milestoneOpen || m3.ReviewDueAt != nil || len(m3.Deliveries) != 0 {
		t.Errorf("m3 = %+v", m3)
	}
	templateCaps["unit-auto"] = templateCap{AutoAccept: true}
	defer delete(templateCaps, "unit-auto")
	c.Template = "unit-auto"
	if m2 := milestoneStates(c, ms, rec, now)[1]; m2.ReviewOpen { // hard deadline (D1)
		t.Errorf("m2 with a clause = %+v", m2)
	}
	c.Status = contractTerminated
	if m1 := milestoneStates(c, ms, rec, now)[0]; m1.ReviewOpen || !m1.ContractEnded {
		t.Errorf("m1 terminated = %+v", m1)
	}
}

func TestValidateDownloadReason(t *testing.T) {
	for _, tc := range []struct {
		code, text string
		ok         bool
	}{
		{"dispute_review", "", true}, {"legal_request", "CV 123", true}, {"other", "kiểm tra", true},
		{"", "", false}, {"curious", "", false}, {"other", "", false}, {"other", strings.Repeat("a", 201), false},
	} {
		if err := validateDownloadReason(tc.code, tc.text); (err == nil) != tc.ok {
			t.Errorf("%q %q: %v", tc.code, tc.text, err)
		}
	}
}

func TestDeliveryExt_NoZip(t *testing.T) {
	for name, want := range map[string]bool{"a.pdf": true, "a.PNG": true, "a.docx": true, "a.zip": false, "a.ZIP": false, "a.exe": false} {
		if deliveryExt(name) != want {
			t.Errorf("%s: want %v", name, want)
		}
	}
}
