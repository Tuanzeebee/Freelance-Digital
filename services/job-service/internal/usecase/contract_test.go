package usecase

import (
	"encoding/hex"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// contractNow is 21/10/2026 23:30 in Vietnam (16:30 UTC): "today" for the rules is the 21st.
var contractNow = time.Date(2026, 10, 21, 16, 30, 0, 0, time.UTC)

func goodContractInput() ContractInput {
	return ContractInput{RightsKind: rightsAssignment, Territory: "Việt Nam", Portfolio: portfolioAllowed,
		Milestones: []MilestoneInput{
			{Title: "Thiết kế", AmountVND: 3_000_000, DueDate: "2026-10-30", ReviewDays: 5, MaxRevisions: 2},
			{Title: "Hoàn thiện", AmountVND: 2_000_000, DueDate: "2026-11-15", ReviewDays: 5, MaxRevisions: 2},
		}}
}

func TestValidateContract_Rules(t *testing.T) {
	if err := validateContract(goodContractInput(), contractTemplateV1, contractNow); err != nil {
		t.Fatalf("good input: %v", err)
	}
	cases := []struct {
		name  string
		edit  func(*ContractInput)
		field string
	}{
		{"no milestone", func(in *ContractInput) { in.Milestones = nil }, "milestones"},
		{"six milestones", func(in *ContractInput) {
			for len(in.Milestones) < 6 {
				in.Milestones = append(in.Milestones, in.Milestones[1])
			}
		}, "milestones"},
		{"title 121 characters", func(in *ContractInput) { in.Milestones[0].Title = strings.Repeat("a", 121) }, "milestones.0.title"},
		{"empty title", func(in *ContractInput) { in.Milestones[0].Title = "  " }, "milestones.0.title"},
		{"zero-width space in title", func(in *ContractInput) { in.Milestones[0].Title = "Thiết" + string(rune(0x200b)) + "kế" }, "milestones.0.title"},
		{"amount 99.999", func(in *ContractInput) { in.Milestones[1].AmountVND = 99_999 }, "milestones.1.amount_vnd"},
		{"amount 2.000.000.001", func(in *ContractInput) { in.Milestones[1].AmountVND = 2_000_000_001 }, "milestones.1.amount_vnd"},
		{"due yesterday in Vietnam", func(in *ContractInput) { in.Milestones[0].DueDate = "2026-10-20" }, "milestones.0.due_date"},
		{"due not a date", func(in *ContractInput) { in.Milestones[0].DueDate = "30/10/2026" }, "milestones.0.due_date"},
		{"due dates going back", func(in *ContractInput) { in.Milestones[1].DueDate = "2026-10-29" }, "milestones.1.due_date"},
		{"review 2 days", func(in *ContractInput) { in.Milestones[0].ReviewDays = 2 }, "milestones.0.review_days"},
		{"review 15 days", func(in *ContractInput) { in.Milestones[0].ReviewDays = 15 }, "milestones.0.review_days"},
		{"4 revisions", func(in *ContractInput) { in.Milestones[0].MaxRevisions = 4 }, "milestones.0.max_revisions"},
		{"negative revisions", func(in *ContractInput) { in.Milestones[0].MaxRevisions = -1 }, "milestones.0.max_revisions"},
		{"unknown rights", func(in *ContractInput) { in.RightsKind = "sale" }, "rights_kind"},
		{"license without a term", func(in *ContractInput) { in.RightsKind = rightsExclusiveLicense }, "license_term_months"},
		{"license 121 months", func(in *ContractInput) { in.RightsKind, in.LicenseTermMonths = rightsNonExclusiveLicense, 121 }, "license_term_months"},
		{"no territory", func(in *ContractInput) { in.Territory = "" }, "territory"},
		{"right-to-left override in field", func(in *ContractInput) { in.Field = "web " + string(rune(0x202e)) + "mobile" }, "field"},
		{"field 201 characters", func(in *ContractInput) { in.Field = strings.Repeat("a", 201) }, "field"},
		{"unknown portfolio", func(in *ContractInput) { in.Portfolio = "sometimes" }, "portfolio"},
		{"after_days without days", func(in *ContractInput) { in.Portfolio = portfolioAfterDays }, "portfolio_days"},
		{"after_days 366", func(in *ContractInput) { in.Portfolio, in.PortfolioDays = portfolioAfterDays, 366 }, "portfolio_days"},
	}
	for _, c := range cases {
		in := goodContractInput()
		c.edit(&in)
		if _, ok := fieldsOf(t, validateContract(in, contractTemplateV1, contractNow))[c.field]; !ok {
			t.Errorf("%s: want an error on %s, got %v", c.name, c.field, validateContract(in, contractTemplateV1, contractNow))
		}
	}
	// today in Vietnam is accepted although it is still the 21st only in Vietnam
	in := goodContractInput()
	in.Milestones[0].DueDate = "2026-10-22"
	if err := validateContract(in, contractTemplateV1, contractNow.Add(time.Hour)); err != nil { // 00:30 on the 22nd in Vietnam
		t.Fatalf("due today in Vietnam: %v", err)
	}
}

func TestValidateTermination_ReasonByRole(t *testing.T) {
	ok := "Tôi không thể tiếp tục."
	for _, tc := range []struct {
		role, code, text, field string
	}{
		{partyFreelancer, "personal", ok, ""},
		{partyFreelancer, "out_of_scope", ok, ""},
		{partyFreelancer, "unreachable", ok, ""},
		{partyFreelancer, "other", ok, ""},
		{partyClient, "late", ok, ""},
		{partyClient, "quality", ok, ""},
		{partyClient, "personal", ok, ""},
		{partyFreelancer, "late", ok, "reason_code"},
		{partyFreelancer, "quality", ok, "reason_code"},
		{partyClient, "fired", ok, "reason_code"},
		{partyClient, "", ok, "reason_code"},
		{partyClient, "late", "", "explanation"},
		{partyClient, "late", strings.Repeat("a", 501), "explanation"},
		{partyClient, "late", "trễ " + string(rune(0x202e)) + "hạn", "explanation"},
	} {
		err := validateTermination(tc.role, tc.code, tc.text)
		var ve *ValidationError
		switch {
		case tc.field == "" && err != nil:
			t.Errorf("%s %s: %v, want ok", tc.role, tc.code, err)
		case tc.field != "" && (!errors.As(err, &ve) || ve.Fields[tc.field] == ""):
			t.Errorf("%s %s %q: %v, want a %s error", tc.role, tc.code, tc.text, err, tc.field)
		}
	}
}

func TestValidateParty_Rules(t *testing.T) {
	good := PartyInput{LegalName: "Nguyễn Văn A", Address: "1 Lê Lợi, Quận 1, TP.HCM"}
	if err := validateParty(good, partyFreelancer); err != nil {
		t.Fatalf("good: %v", err)
	}
	bg := []entity.BackgroundItem{{Name: "Thư viện icon", LicenseOrOwner: "MIT"}}
	cases := []struct {
		name, role, field string
		edit              func(*PartyInput)
	}{
		{"empty name", partyClient, "legal_name", func(p *PartyInput) { p.LegalName = " " }},
		{"name 201", partyClient, "legal_name", func(p *PartyInput) { p.LegalName = strings.Repeat("a", 201) }},
		{"address 301", partyClient, "address", func(p *PartyInput) { p.Address = strings.Repeat("a", 301) }},
		{"bom in address", partyClient, "address", func(p *PartyInput) { p.Address = string(rune(0xfeff)) + "1 Lê Lợi" }},
		{"client lists background", partyClient, "background", func(p *PartyInput) { p.Background = bg }},
		{"31 background items", partyFreelancer, "background", func(p *PartyInput) {
			for len(p.Background) < 31 {
				p.Background = append(p.Background, bg[0])
			}
		}},
		{"background item without a name", partyFreelancer, "background", func(p *PartyInput) {
			p.Background = []entity.BackgroundItem{{LicenseOrOwner: "MIT"}}
		}},
	}
	for _, c := range cases {
		p := good
		c.edit(&p)
		if _, ok := fieldsOf(t, validateParty(p, c.role))[c.field]; !ok {
			t.Errorf("%s: want an error on %s, got %v", c.name, c.field, validateParty(p, c.role))
		}
	}
}

// goldenDoc is a fixed two-milestone exclusive license on an NDA job at NDA version 2.
func goldenDoc() contractDoc {
	ndaHash, _ := hex.DecodeString("9b422e29744e7620a2695675bf05383d355b36dd7b14dc39979d10ea6332dd50")
	return contractDoc{
		Contract: &entity.Contract{ID: uuid.MustParse("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"), Version: 3, Template: contractTemplateV1,
			RightsKind: rightsExclusiveLicense, LicenseTermMonths: 24, Territory: "Việt Nam", Field: "Ứng dụng di động",
			Portfolio: portfolioAfterDays, PortfolioDays: 90, NDAVersion: 2, NDAHash: ndaHash},
		Job: &entity.Job{ID: uuid.MustParse("11111111-2222-3333-4444-555555555555"), Title: "Thiết kế app đặt lịch",
			Description: "Thiết kế 12 màn hình.\nCó bản tối.", Deliverables: []string{"File Figma", "Bộ icon"}},
		Proposal: &entity.Proposal{ID: uuid.MustParse("99999999-8888-7777-6666-555555555555")},
		Milestones: []entity.Milestone{
			{Seq: 1, Title: "Phác thảo", AmountVND: 4_000_000, DueDate: "2026-11-01", ReviewDays: 5, MaxRevisions: 2},
			{Seq: 2, Title: "Hoàn thiện", AmountVND: 6_000_000, DueDate: "2026-11-20", ReviewDays: 7, MaxRevisions: 1},
		},
		Client:     &entity.ContractParty{Role: partyClient, LegalName: "Công ty TNHH A", Address: "1 Lê Lợi, Quận 1, TP.HCM"},
		Freelancer: &entity.ContractParty{Role: partyFreelancer, LegalName: "Trần Thị B", Address: "2 Trần Phú, Hà Nội",
			Background: []entity.BackgroundItem{{Name: "Bộ icon Feather", LicenseOrOwner: "MIT"}}},
	}
}

// contractV1GoldenHash is the SHA-256 of contract-v1 rendered for goldenDoc. Signatures store only the
// hash, so the text behind it must never change: a wording change is contract-v2.
const contractV1GoldenHash = "24ff418585f209b8630f1d47e452fcc40353d9437359559153922398e48f19ab"

// The labels must match CATEGORY[..].vn in apps/web/lib/jobs.ts (HANDOVER rule 51).
func TestCategoryFieldLabels_EveryCategory_HasTheWebLabel(t *testing.T) {
	want := map[string]string{"design": "Thiết kế", "programming": "Lập trình", "blockchain": "Blockchain",
		"writing": "Viết lách", "marketing": "Marketing", "music": "Âm nhạc"}
	if len(categoryFieldLabels) != len(categories) {
		t.Fatalf("%d labels for %d categories", len(categoryFieldLabels), len(categories))
	}
	for _, cat := range categories {
		if categoryFieldLabels[cat] != want[cat] {
			t.Errorf("%s: label %q, want %q", cat, categoryFieldLabels[cat], want[cat])
		}
	}
}

func TestRenderContract_V1Golden_HashPinned(t *testing.T) {
	text, hash, err := RenderContract(goldenDoc())
	if err != nil {
		t.Fatal(err)
	}
	if got := hex.EncodeToString(hash); got != contractV1GoldenHash {
		t.Fatalf("contract-v1 text changed — do not edit a published template; add contract-v2 instead\nhash = %s, pinned %s\ntext:\n%s", got, contractV1GoldenHash, text)
	}
}

func TestRenderContract_NDALineAndDemoLabel(t *testing.T) {
	text, _, err := RenderContract(goldenDoc())
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"BẢN DEMO", "không thu, giữ hay chi tiền",
		"NDA áp dụng: phiên bản 2, SHA-256 9b422e29744e7620a2695675bf05383d355b36dd7b14dc39979d10ea6332dd50",
		"10.000.000 đồng", "24 tháng", "Bộ icon Feather (MIT)", "90 ngày"} {
		if !strings.Contains(text, want) {
			t.Errorf("text lacks %q", want)
		}
	}
}

func TestRenderContract_NoNDA_SaysNoNDA(t *testing.T) {
	d := goldenDoc()
	d.Contract.NDAVersion, d.Contract.NDAHash = 0, nil
	text, _, err := RenderContract(d)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(text, "Job này không áp dụng NDA") || strings.Contains(text, "NDA áp dụng: phiên bản") {
		t.Fatalf("no-NDA line wrong:\n%s", text)
	}
}

func TestRenderContract_MissingParty_ShowsPlaceholder(t *testing.T) {
	d := goldenDoc()
	d.Freelancer = &entity.ContractParty{Role: partyFreelancer}
	text, _, err := RenderContract(d)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(text, "(chưa điền)") {
		t.Fatalf("missing party has no placeholder:\n%s", text)
	}
}

func TestRenderContract_CRLFInDescription_SameHash(t *testing.T) {
	_, h1, _ := RenderContract(goldenDoc())
	d := goldenDoc()
	d.Job.Description = "Thiết kế 12 màn hình.  \r\nCó bản tối."
	_, h2, _ := RenderContract(d)
	if hex.EncodeToString(h1) != hex.EncodeToString(h2) {
		t.Fatal("CRLF and trailing blanks change the hash")
	}
}

func TestRenderContract_AssignmentWording(t *testing.T) {
	d := goldenDoc()
	d.Contract.RightsKind, d.Contract.LicenseTermMonths = rightsAssignment, 0
	text, _, _ := RenderContract(d)
	if !strings.Contains(text, "chuyển nhượng") || strings.Contains(text, "24 tháng") {
		t.Fatalf("assignment wording wrong:\n%s", text)
	}
}
