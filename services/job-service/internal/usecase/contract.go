package usecase

import (
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"fmt"
	"strings"
	"text/template"
	"time"
	"unicode/utf8"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
)

// Contract text and field rules (spec 2026-10-21-dot2 D5, D11).

// contractTemplateV1 is the code stored in contracts.template. Its text never changes once a contract
// is rendered with it: signatures keep only the hash, so a wording change is contract-v2.
const contractTemplateV1 = "contract-v1"

// contractTemplateV2 adds acceptance criteria, a payment deadline and the Prova job dispute process
// (ADR-062 G11). It is built but off: its text waits for the lawyer.
const contractTemplateV2 = "contract-v2"

// newContractTemplate is the template of every new contract. Switching to contract-v2 is this one line
// plus the web criteria editor, after the lawyer approved templates/contract-v2.txt (G11).
const newContractTemplate = contractTemplateV1

//go:embed templates/contract-v1.txt
var contractV1Source string

//go:embed templates/contract-v2.txt
var contractV2Source string

var contractTexts = map[string]*template.Template{
	contractTemplateV1: template.Must(template.New(contractTemplateV1).Parse(contractV1Source)),
	contractTemplateV2: template.Must(template.New(contractTemplateV2).
		Funcs(template.FuncMap{"inc": func(i int) int { return i + 1 }}).Parse(contractV2Source)),
}

// Contract enums (CHECK constraints of job.contracts and job.contract_parties).
const (
	rightsAssignment          = "assignment"
	rightsExclusiveLicense    = "exclusive_license"
	rightsNonExclusiveLicense = "non_exclusive_license"

	portfolioNone      = "none"
	portfolioAfterDays = "after_days"
	portfolioAllowed   = "allowed"

	partyClient     = "client"
	partyFreelancer = "freelancer"
)

var (
	rightsKinds = []string{rightsAssignment, rightsExclusiveLicense, rightsNonExclusiveLicense}
	portfolios  = []string{portfolioNone, portfolioAfterDays, portfolioAllowed}

	// categoryFieldLabels is the default field of a new contract: the job's category as the contract
	// text names it (always Vietnamese). Same labels as CATEGORY[..].vn in apps/web/lib/jobs.ts.
	categoryFieldLabels = map[string]string{"design": "Thiết kế", "programming": "Lập trình", "blockchain": "Blockchain",
		"writing": "Viết lách", "marketing": "Marketing", "music": "Âm nhạc"}
)

// Field limits (D5).
const (
	maxMilestones        = 5
	maxMilestoneTitle    = 120
	minReviewDays        = 3
	maxReviewDays        = 14
	maxRevisionsLimit    = 3
	maxLicenseTermMonths = 120
	maxTerritory         = 100
	maxField             = 200
	maxPortfolioDays     = 365
	maxLegalName         = 200
	maxAddress           = 300
	maxBackgroundItems   = 30
	maxBackgroundField   = 120
	maxMilestoneDays     = 730 // latest due date, from today
	maxCriteria          = 10
	maxCriterion         = 300
)

// MilestoneInput is one milestone as the client edits it.
type MilestoneInput struct {
	Title        string `json:"title"`
	AmountVND    int64  `json:"amount_vnd"`
	DueDate      string `json:"due_date"`
	ReviewDays   int    `json:"review_days"`
	MaxRevisions int    `json:"max_revisions"`
	// AcceptanceCriteria: required on contract-v2, refused on contract-v1 (ADR-062 G11).
	AcceptanceCriteria []string `json:"acceptance_criteria,omitempty"`
}

// ContractInput is the terms the client edits (PUT /contracts/:id).
type ContractInput struct {
	RightsKind        string           `json:"rights_kind"`
	LicenseTermMonths int              `json:"license_term_months"`
	Territory         string           `json:"territory"`
	Field             string           `json:"field"`
	Portfolio         string           `json:"portfolio"`
	PortfolioDays     int              `json:"portfolio_days"`
	Milestones        []MilestoneInput `json:"milestones"`
}

// PartyInput is one side's legal identity (PUT /contracts/:id/party). Only the freelancer lists
// background components.
type PartyInput struct {
	LegalName  string                  `json:"legal_name"`
	Address    string                  `json:"address"`
	Background []entity.BackgroundItem `json:"background"`
}

// tidyContract trims the text and zeroes numbers that only mean something for another choice, so an
// assignment never carries a stale license term into the text or the version comparison.
func tidyContract(in ContractInput) ContractInput {
	in.Territory, in.Field = strings.TrimSpace(in.Territory), strings.TrimSpace(in.Field)
	if in.RightsKind == rightsAssignment {
		in.LicenseTermMonths = 0
	}
	if in.Portfolio != portfolioAfterDays {
		in.PortfolioDays = 0
	}
	ms := make([]MilestoneInput, len(in.Milestones))
	for i, m := range in.Milestones {
		m.Title, m.DueDate = strings.TrimSpace(m.Title), strings.TrimSpace(m.DueDate)
		if m.AcceptanceCriteria != nil {
			cs := make([]string, len(m.AcceptanceCriteria))
			for j, c := range m.AcceptanceCriteria {
				cs[j] = strings.TrimSpace(c)
			}
			m.AcceptanceCriteria = cs
		}
		ms[i] = m
	}
	in.Milestones = ms
	return in
}

func tidyParty(in PartyInput) PartyInput {
	in.LegalName, in.Address = strings.TrimSpace(in.LegalName), strings.TrimSpace(in.Address)
	bg := make([]entity.BackgroundItem, len(in.Background))
	for i, b := range in.Background {
		bg[i] = entity.BackgroundItem{Name: strings.TrimSpace(b.Name), LicenseOrOwner: strings.TrimSpace(b.LicenseOrOwner)}
	}
	in.Background = bg
	return in
}

// signed is text that goes into the signed document: required (lo ≥ 1) or optional, at most hi
// characters, no control or Unicode format characters (HANDOVER rule 22).
func (c *checker) signed(field, v string, lo, hi int) {
	n := utf8.RuneCountInString(strings.TrimSpace(v))
	switch {
	case !utf8.ValidString(v):
		c.fail(field, "must be valid UTF-8")
	case lo > 0 && n < lo:
		c.fail(field, "required")
	default:
		c.shown(field, v, hi)
	}
}

// validateContract checks the terms against D5 for the contract's template; today is the calendar day
// in Vietnam.
func validateContract(in ContractInput, tmpl string, now time.Time) error {
	c := &checker{f: map[string]string{}, publish: true}
	c.enum("rights_kind", in.RightsKind, rightsKinds)
	if in.RightsKind == rightsExclusiveLicense || in.RightsKind == rightsNonExclusiveLicense {
		c.amount("license_term_months", int64(in.LicenseTermMonths), 1, maxLicenseTermMonths)
	}
	c.signed("territory", in.Territory, 1, maxTerritory)
	c.signed("field", in.Field, 0, maxField)
	c.enum("portfolio", in.Portfolio, portfolios)
	if in.Portfolio == portfolioAfterDays {
		c.amount("portfolio_days", int64(in.PortfolioDays), 1, maxPortfolioDays)
	}
	if n := len(in.Milestones); n < 1 || n > maxMilestones {
		c.fail("milestones", fmt.Sprintf("1 to %d milestones", maxMilestones))
	}
	y, m, d := now.In(vnLoc).Date()
	today := time.Date(y, m, d, 0, 0, 0, 0, vnLoc)
	var prev time.Time
	for i, ms := range in.Milestones {
		key := func(f string) string { return fmt.Sprintf("milestones.%d.%s", i, f) }
		c.signed(key("title"), ms.Title, 1, maxMilestoneTitle)
		c.amount(key("amount_vnd"), ms.AmountVND, minBudgetVND, maxBudgetVND)
		due, err := time.ParseInLocation(time.DateOnly, ms.DueDate, vnLoc)
		switch {
		case err != nil:
			c.fail(key("due_date"), "must be a date as YYYY-MM-DD")
		case due.Before(today) || due.After(today.AddDate(0, 0, maxMilestoneDays)):
			c.fail(key("due_date"), fmt.Sprintf("must be from today to %d days ahead", maxMilestoneDays))
		case due.Before(prev):
			c.fail(key("due_date"), "must not be before the previous milestone's")
		default:
			prev = due
		}
		if ms.ReviewDays < minReviewDays || ms.ReviewDays > maxReviewDays {
			c.fail(key("review_days"), fmt.Sprintf("must be %d to %d", minReviewDays, maxReviewDays))
		}
		if ms.MaxRevisions < 0 || ms.MaxRevisions > maxRevisionsLimit {
			c.fail(key("max_revisions"), fmt.Sprintf("must be 0 to %d", maxRevisionsLimit))
		}
		switch n := len(ms.AcceptanceCriteria); {
		case !templateCaps[tmpl].Criteria && n > 0:
			c.fail(key("acceptance_criteria"), "this contract template has no acceptance criteria")
		case templateCaps[tmpl].Criteria && (n < 1 || n > maxCriteria):
			c.fail(key("acceptance_criteria"), fmt.Sprintf("1 to %d criteria", maxCriteria))
		default:
			for _, cr := range ms.AcceptanceCriteria {
				c.signed(key("acceptance_criteria"), cr, 1, maxCriterion)
			}
		}
	}
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// validateParty checks one side's legal identity; role is partyClient or partyFreelancer.
func validateParty(in PartyInput, role string) error {
	c := &checker{f: map[string]string{}, publish: true}
	c.signed("legal_name", in.LegalName, 1, maxLegalName)
	c.signed("address", in.Address, 1, maxAddress)
	switch {
	case role != partyFreelancer && len(in.Background) > 0:
		c.fail("background", "only the freelancer lists background components")
	case len(in.Background) > maxBackgroundItems:
		c.fail("background", fmt.Sprintf("at most %d items", maxBackgroundItems))
	default:
		for _, b := range in.Background {
			c.signed("background", b.Name, 1, maxBackgroundField)
			c.signed("background", b.LicenseOrOwner, 1, maxBackgroundField)
		}
	}
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// contractDoc is everything the text of one version is rendered from.
type contractDoc struct {
	Contract   *entity.Contract
	Job        *entity.Job
	Proposal   *entity.Proposal
	Milestones []entity.Milestone
	Client     *entity.ContractParty // nil or blank fields: "(chưa điền)"
	Freelancer *entity.ContractParty
}

const notFilled = "(chưa điền)"

func orNotFilled(s string) string {
	if strings.TrimSpace(s) == "" {
		return notFilled
	}
	return s
}

// vnDate turns "YYYY-MM-DD" into "DD/MM/YYYY".
func vnDate(s string) string {
	if d, err := time.Parse(time.DateOnly, s); err == nil {
		return d.Format("02/01/2006")
	}
	return s
}

// RenderContract returns the text of one contract version and its SHA-256, which both parties sign.
func RenderContract(d contractDoc) (text string, hash []byte, err error) {
	type milestone struct {
		N                        int
		Title, Amount, Due       string
		ReviewDays, MaxRevisions int
		Criteria                 []string
	}
	c := d.Contract
	text0, ok := contractTexts[c.Template]
	if !ok {
		return "", nil, fmt.Errorf("RenderContract: unknown template %q", c.Template)
	}
	var total int64
	ms := make([]milestone, len(d.Milestones))
	for i, m := range d.Milestones {
		total += m.AmountVND
		ms[i] = milestone{N: i + 1, Title: m.Title, Amount: formatVND(m.AmountVND), Due: vnDate(m.DueDate),
			ReviewDays: m.ReviewDays, MaxRevisions: m.MaxRevisions, Criteria: m.AcceptanceCriteria}
	}
	party := func(p *entity.ContractParty) (string, string, []entity.BackgroundItem) {
		if p == nil {
			return notFilled, notFilled, nil
		}
		return orNotFilled(p.LegalName), orNotFilled(p.Address), p.Background
	}
	clientName, clientAddr, _ := party(d.Client)
	freelancerName, freelancerAddr, background := party(d.Freelancer)
	ndaLine, hasNDA := "Job này không áp dụng NDA.", c.NDAVersion > 0
	if hasNDA {
		ndaLine = fmt.Sprintf("NDA áp dụng: phiên bản %d, SHA-256 %s", c.NDAVersion, hex.EncodeToString(c.NDAHash))
	}
	field := c.Field
	if field == "" {
		field = "mọi lĩnh vực"
	}
	portfolio := map[string]string{
		portfolioNone:      "Bên B không được đưa sản phẩm vào portfolio.",
		portfolioAllowed:   "Bên B được đưa sản phẩm vào portfolio, không kèm tài liệu mật của Bên A.",
		portfolioAfterDays: fmt.Sprintf("Bên B được đưa sản phẩm vào portfolio sau %d ngày kể từ khi milestone cuối được nghiệm thu, không kèm tài liệu mật của Bên A.", c.PortfolioDays),
	}[c.Portfolio]
	data := map[string]any{
		"ID": c.ID.String(), "Version": c.Version,
		"ClientName": clientName, "ClientAddress": clientAddr, "FreelancerName": freelancerName, "FreelancerAddress": freelancerAddr,
		"JobID": d.Job.ID.String(), "JobTitle": d.Job.Title, "ProposalID": d.Proposal.ID.String(), "NDALine": ndaLine, "HasNDA": hasNDA,
		"Description": d.Job.Description, "Deliverables": d.Job.Deliverables, "Milestones": ms, "Total": formatVND(total),
		"RightsKind": c.RightsKind, "LicenseTerm": c.LicenseTermMonths, "Territory": c.Territory, "Field": field,
		"Background": background, "PortfolioLine": portfolio, "PaymentDueDays": templateCaps[c.Template].PaymentDueDays,
	}
	var b strings.Builder
	if err := text0.Execute(&b, data); err != nil {
		return "", nil, fmt.Errorf("RenderContract: %w", err)
	}
	text = canonicalText(b.String())
	sum := sha256.Sum256([]byte(text))
	return text, sum[:], nil
}
