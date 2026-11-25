package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Contracts (spec 2026-10-21-dot2 D2–D8, D10, D12).

type contractEnv struct {
	*env
	props *ProposalUsecase
	cons  *ContractUsecase
}

func newContractEnv(t *testing.T) *contractEnv {
	e := newEnv(t)
	store := repository.NewStore(e.pool)
	return &contractEnv{env: e, props: NewProposalUsecase(store), cons: NewContractUsecase(store)}
}

// applied opens a job from in and has a fresh freelancer apply (signing its NDA first when it is one).
func (e *contractEnv) applied(in JobInput) (c, f Viewer, jobID uuid.UUID, p *entity.Proposal) {
	e.t.Helper()
	c = clientViewer()
	jobID = e.open(c, in)
	f = freelancerViewer()
	if in.Visibility == visNDA {
		f = e.signed(jobID)
	}
	p, err := e.props.Submit(context.Background(), f, jobID, goodProposal())
	if err != nil {
		e.t.Fatalf("Submit: %v", err)
	}
	return c, f, jobID, p
}

func (e *contractEnv) create(c Viewer, jobID, proposalID uuid.UUID) *ContractView {
	e.t.Helper()
	cv, err := e.cons.Create(context.Background(), c, jobID, proposalID, nil)
	if err != nil {
		e.t.Fatalf("Create: %v", err)
	}
	return cv
}

var (
	clientParty     = PartyInput{LegalName: "Công ty TNHH A", Address: "1 Lê Lợi, Quận 1, TP.HCM"}
	freelancerParty = PartyInput{LegalName: "Trần Thị B", Address: "2 Trần Phú, Hà Nội"}
)

// sent drafts a contract on a fresh public job, fills in the client's legal identity and sends it.
func (e *contractEnv) sent() (c, f Viewer, jobID uuid.UUID, cv *ContractView) {
	e.t.Helper()
	ctx := context.Background()
	c, f, jobID, p := e.applied(validInput(tagOf()))
	cv = e.create(c, jobID, p.ID)
	if _, err := e.cons.SetParty(ctx, c, cv.Contract.ID, clientParty); err != nil {
		e.t.Fatalf("SetParty client: %v", err)
	}
	cv, err := e.cons.Send(ctx, c, cv.Contract.ID)
	if err != nil {
		e.t.Fatalf("Send: %v", err)
	}
	return c, f, jobID, cv
}

func (e *contractEnv) versions(id uuid.UUID) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.contract_versions WHERE contract_id = $1`, id).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

var contractEventKeys = []string{"event_id", "schema_version", "job_id", "job_title", "client_id", "contract_id",
	"version", "recipient_ids", "occurred_at"}

func TestContractCreate_FromSubmittedProposal_DraftWithOneMilestone(t *testing.T) {
	e := newContractEnv(t)
	c, f, jobID, p := e.applied(validInput(tagOf()))
	cv := e.create(c, jobID, p.ID)
	k := cv.Contract
	today := time.Now().In(vnLoc).Format(time.DateOnly)
	due := time.Now().In(vnLoc).AddDate(0, 0, p.Days).Format(time.DateOnly)
	if k.Status != "draft" || k.Version != 1 || k.ClientID != c.AccountID || k.FreelancerID != f.AccountID || k.ProposalID != p.ID ||
		k.RightsKind != rightsAssignment || k.Portfolio != portfolioAllowed || k.Territory != "Việt Nam" || k.Template != contractTemplateV1 ||
		len(cv.ContractHash) != 64 || cv.MyRole != partyClient || k.SentAt != nil {
		t.Fatalf("contract = %+v (view %+v), today %s", k, cv, today)
	}
	if len(cv.Milestones) != 1 || cv.Milestones[0].AmountVND != p.PriceVND || cv.Milestones[0].DueDate != due ||
		cv.Milestones[0].ReviewDays != 5 || cv.Milestones[0].MaxRevisions != 2 {
		t.Fatalf("milestones = %+v, want one of %d due %s", cv.Milestones, p.PriceVND, due)
	}
	if e.versions(k.ID) != 1 || cv.DocText == "" || cv.Previous != nil {
		t.Fatalf("versions %d, doc %q, previous %+v", e.versions(k.ID), cv.DocText, cv.Previous)
	}
}

func TestContractCreate_FieldPrefilledFromCategory_EditableAfter(t *testing.T) {
	e := newContractEnv(t)
	c, _, jobID, p := e.applied(validInput(tagOf())) // category design, rights assignment by default
	cv := e.create(c, jobID, p.ID)
	if cv.Contract.Field != "Thiết kế" || !strings.Contains(cv.DocText, "lĩnh vực Thiết kế.") {
		t.Fatalf("field %q, doc text without the category field:\n%s", cv.Contract.Field, cv.DocText)
	}
	in := termsOfView(cv)
	in.Field = "Thiết kế, dùng cho thương mại điện tử"
	got, err := e.cons.Update(context.Background(), c, cv.Contract.ID, in)
	if err != nil {
		t.Fatal(err)
	}
	if got.Contract.Field != in.Field || !strings.Contains(got.DocText, "lĩnh vực "+in.Field+".") {
		t.Fatalf("edited field %q, want %q", got.Contract.Field, in.Field)
	}
}

func TestContractCreate_NDAJob_PortfolioNoneAndNDALine(t *testing.T) {
	e := newContractEnv(t)
	c, _, jobID, p := e.applied(templateInput("general-v2"))
	cv := e.create(c, jobID, p.ID)
	if cv.Contract.Portfolio != portfolioNone || cv.NDA == nil || cv.NDA.Version != 1 || len(cv.NDA.Hash) != 64 {
		t.Fatalf("nda job contract = %+v nda %+v", cv.Contract, cv.NDA)
	}
}

func TestContractCreate_NotOwner_NotFound(t *testing.T) {
	e := newContractEnv(t)
	_, _, jobID, p := e.applied(validInput(tagOf()))
	if _, err := e.cons.Create(context.Background(), clientViewer(), jobID, p.ID, nil); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger: %v, want ErrNotFound", err)
	}
	if _, err := e.cons.Create(context.Background(), freelancerViewer(), jobID, p.ID, nil); !errors.Is(err, ErrForbidden) {
		t.Fatalf("freelancer role: %v, want ErrForbidden", err)
	}
}

func TestContractCreate_RejectedOrPendingReconfirmProposal_InvalidState(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, jobID, p := e.applied(validInput(tagOf()))
	if _, err := e.props.SetClientStatus(ctx, c, jobID, p.ID, clientRejected); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cons.Create(ctx, c, jobID, p.ID, nil); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("rejected: %v, want ErrInvalidState", err)
	}
	c2, _, job2, p2 := e.applied(validInput(tagOf()))
	if _, err := e.pool.Exec(ctx, `UPDATE job.proposals SET reconfirm_revision = 1 WHERE id = $1`, p2.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cons.Create(ctx, c2, job2, p2.ID, nil); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("pending reconfirm: %v, want ErrInvalidState", err)
	}
	c3, _, job3, _ := e.applied(validInput(tagOf()))
	if _, err := e.cons.Create(ctx, c3, job3, p.ID, nil); !errors.Is(err, ErrNotFound) {
		t.Fatalf("proposal of another job: %v, want ErrNotFound", err)
	}
}

func TestContractCreate_SecondLive_ContractExists(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, jobID, p := e.applied(validInput(tagOf()))
	e.create(c, jobID, p.ID)
	other, err := e.props.Submit(ctx, freelancerViewer(), jobID, goodProposal())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := e.cons.Create(ctx, c, jobID, other.ID, nil); !errors.Is(err, ErrContractExists) {
		t.Fatalf("second contract: %v, want ErrContractExists", err)
	}
}

func TestContractCreate_JobNotOpen_InvalidState(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, jobID, p := e.applied(validInput(tagOf()))
	if _, err := e.jobs.Close(ctx, c, jobID, "done"); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cons.Create(ctx, c, jobID, p.ID, nil); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("closed job: %v, want ErrInvalidState", err)
	}
}

func termsOfView(cv *ContractView) ContractInput {
	k := cv.Contract
	in := ContractInput{RightsKind: k.RightsKind, LicenseTermMonths: k.LicenseTermMonths, Territory: k.Territory, Field: k.Field,
		Portfolio: k.Portfolio, PortfolioDays: k.PortfolioDays}
	for _, m := range cv.Milestones {
		in.Milestones = append(in.Milestones, MilestoneInput{Title: m.Title, AmountVND: m.AmountVND, DueDate: m.DueDate,
			ReviewDays: m.ReviewDays, MaxRevisions: m.MaxRevisions, AcceptanceCriteria: m.AcceptanceCriteria})
	}
	return in
}

func TestContractUpdate_ChangedTerms_NewVersionBackToDraft(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, _, cv := e.sent()
	in := termsOfView(cv)
	in.RightsKind, in.LicenseTermMonths = rightsExclusiveLicense, 12
	in.Milestones = append(in.Milestones, MilestoneInput{Title: "Bảo hành", AmountVND: 500_000,
		DueDate: time.Now().In(vnLoc).AddDate(0, 2, 0).Format(time.DateOnly), ReviewDays: 3, MaxRevisions: 0})
	got, err := e.cons.Update(ctx, c, cv.Contract.ID, in)
	if err != nil {
		t.Fatal(err)
	}
	if got.Contract.Version != cv.Contract.Version+1 || got.Contract.Status != "draft" || len(got.Milestones) != 2 ||
		got.ContractHash == cv.ContractHash || got.Previous == nil || got.Previous.Version != cv.Contract.Version {
		t.Fatalf("after edit = %+v", got.Contract)
	}
	var prev map[string]any
	if err := json.Unmarshal(got.Previous.Terms, &prev); err != nil || prev["rights_kind"] != rightsAssignment {
		t.Fatalf("previous terms = %s (%v)", got.Previous.Terms, err)
	}
	if got.Contract.SentAt == nil {
		t.Fatal("sent_at must keep the first send")
	}
}

func TestContractUpdate_SameTerms_NoNewVersion(t *testing.T) {
	e := newContractEnv(t)
	c, _, jobID, p := e.applied(validInput(tagOf()))
	cv := e.create(c, jobID, p.ID)
	got, err := e.cons.Update(context.Background(), c, cv.Contract.ID, termsOfView(cv))
	if err != nil {
		t.Fatal(err)
	}
	if got.Contract.Version != 1 || e.versions(cv.Contract.ID) != 1 {
		t.Fatalf("same terms made version %d", got.Contract.Version)
	}
}

func TestContractUpdate_FreelancerOrBadInput_Refused(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, cv := e.sent()
	if _, err := e.cons.Update(ctx, f, cv.Contract.ID, termsOfView(cv)); !errors.Is(err, ErrNotFound) {
		t.Fatalf("freelancer edits terms: %v, want ErrNotFound", err)
	}
	bad := termsOfView(cv)
	bad.Milestones[0].AmountVND = 1
	if _, err := e.cons.Update(ctx, c, cv.Contract.ID, bad); !errors.Is(err, ErrValidation) {
		t.Fatalf("bad amount: %v, want ErrValidation", err)
	}
}

func TestContractSetParty_Sent_NewVersionAndChangedEventToOtherParty(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.sent()
	got, err := e.cons.SetParty(ctx, f, cv.Contract.ID, freelancerParty)
	if err != nil {
		t.Fatal(err)
	}
	if got.Contract.Version != cv.Contract.Version+1 || got.Contract.Status != "sent" || got.MyRole != partyFreelancer {
		t.Fatalf("after party = %+v", got.Contract)
	}
	rows := e.outbox(jobID, TopicContractChanged)
	if len(rows) != 1 {
		t.Fatalf("contract_changed rows = %d", len(rows))
	}
	wantEnvelope(t, rows[0])
	wantKeys(t, rows[0], contractEventKeys...)
	if got := uuidList(t, rows[0], "recipient_ids"); !slices.Equal(got, sortedStrings(c.AccountID)) {
		t.Fatalf("recipients = %v, want the client", got)
	}
	// the same identity again changes nothing
	again, err := e.cons.SetParty(ctx, f, cv.Contract.ID, freelancerParty)
	if err != nil || again.Contract.Version != got.Contract.Version || len(e.outbox(jobID, TopicContractChanged)) != 1 {
		t.Fatalf("same party again: version %d, err %v", again.Contract.Version, err)
	}
}

func TestContractSetParty_ClientBackground_ValidationError(t *testing.T) {
	e := newContractEnv(t)
	c, _, _, cv := e.sent()
	in := clientParty
	in.Background = []entity.BackgroundItem{{Name: "x", LicenseOrOwner: "y"}}
	if _, err := e.cons.SetParty(context.Background(), c, cv.Contract.ID, in); !errors.Is(err, ErrValidation) {
		t.Fatalf("client background: %v, want ErrValidation", err)
	}
}

func TestContractSend_Draft_SentWithEvent(t *testing.T) {
	e := newContractEnv(t)
	_, f, jobID, cv := e.sent()
	if cv.Contract.Status != "sent" || cv.Contract.SentAt == nil {
		t.Fatalf("after send = %+v", cv.Contract)
	}
	rows := e.outbox(jobID, TopicContractSent)
	if len(rows) != 1 {
		t.Fatalf("contract_sent rows = %d", len(rows))
	}
	wantEnvelope(t, rows[0])
	wantKeys(t, rows[0], contractEventKeys...)
	if got := uuidList(t, rows[0], "recipient_ids"); !slices.Equal(got, sortedStrings(f.AccountID)) {
		t.Fatalf("recipients = %v, want the freelancer", got)
	}
	if _, err := e.cons.Send(context.Background(), clientOf(e, cv), cv.Contract.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("send twice: %v, want ErrInvalidState", err)
	}
}

// clientOf is the client viewer of a contract.
func clientOf(_ *contractEnv, cv *ContractView) Viewer {
	return Viewer{AccountID: cv.Contract.ClientID, Roles: []string{"CLIENT"}}
}

func TestContractSend_NDAChangedWhileDraft_NewVersion(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, _, jobID, p := e.applied(templateInput("general-v2"))
	cv := e.create(c, jobID, p.ID)
	e.newVersion(c, jobID, edited("đổi trong lúc nháp"))
	sent, err := e.cons.Send(ctx, c, cv.Contract.ID)
	if err != nil {
		t.Fatal(err)
	}
	if sent.Contract.Version != 2 || sent.NDA == nil || sent.NDA.Version != 2 {
		t.Fatalf("send after an NDA change: version %d, nda %+v", sent.Contract.Version, sent.NDA)
	}
}

func TestContractSend_ProposalWithdrawn_InvalidState(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, p := e.applied(validInput(tagOf()))
	cv := e.create(c, jobID, p.ID)
	if _, err := e.props.Withdraw(ctx, f, p.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := e.cons.Send(ctx, c, cv.Contract.ID); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("send after withdrawal: %v, want ErrInvalidState", err)
	}
}

func TestContractGet_FreelancerBeforeFirstSend_NotFound(t *testing.T) {
	e := newContractEnv(t)
	c, f, jobID, p := e.applied(validInput(tagOf()))
	cv := e.create(c, jobID, p.ID)
	if _, err := e.cons.Get(context.Background(), &f, cv.Contract.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("freelancer reads a draft: %v, want ErrNotFound", err)
	}
	if _, err := e.cons.SetParty(context.Background(), f, cv.Contract.ID, freelancerParty); !errors.Is(err, ErrNotFound) {
		t.Fatalf("freelancer fills a draft: %v, want ErrNotFound", err)
	}
}

func TestContractGet_StrangerGuestModerator(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	_, f, _, cv := e.sent()
	stranger := freelancerViewer()
	if _, err := e.cons.Get(ctx, &stranger, cv.Contract.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("stranger: %v", err)
	}
	if _, err := e.cons.Get(ctx, nil, cv.Contract.ID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("guest: %v", err)
	}
	m := modViewer()
	got, err := e.cons.Get(ctx, &m, cv.Contract.ID)
	if err != nil || got.MyRole != "moderator" || got.DocText == "" || len(got.Parties) != 2 {
		t.Fatalf("moderator: %+v, %v", got, err)
	}
	got, err = e.cons.Get(ctx, &f, cv.Contract.ID)
	if err != nil || got.MyRole != partyFreelancer || got.JobTitle == "" {
		t.Fatalf("freelancer after send: %+v, %v", got, err)
	}
}

func TestContractMine_RoleFilter_FreelancerSeesOnlySent(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, _, cv := e.sent()
	c2, f2, job2, p2 := e.applied(validInput(tagOf()))
	e.create(c2, job2, p2.ID) // a draft, never sent
	mine, err := e.cons.Mine(ctx, c, partyClient)
	if err != nil || len(mine) != 1 || mine[0].MyRole != partyClient {
		t.Fatalf("client list: %+v, %v", mine, err)
	}
	if drafts, err := e.cons.Mine(ctx, c2, partyClient); err != nil || len(drafts) != 1 {
		t.Fatalf("client sees own draft: %+v, %v", drafts, err)
	}
	fl, err := e.cons.Mine(ctx, f, partyFreelancer)
	if err != nil || len(fl) != 1 || fl[0].Contract.ID != cv.Contract.ID || fl[0].MyRole != partyFreelancer || fl[0].JobTitle == "" {
		t.Fatalf("freelancer list = %+v, %v", fl, err)
	}
	if fl2, err := e.cons.Mine(ctx, f2, partyFreelancer); err != nil || len(fl2) != 0 {
		t.Fatalf("draft visible to its freelancer: %+v, %v", fl2, err)
	}
	if _, err := e.cons.Mine(ctx, c, "owner"); !errors.Is(err, ErrValidation) {
		t.Fatalf("bad role: %v", err)
	}
}

func TestContractForJob_OwnerOnly(t *testing.T) {
	e := newContractEnv(t)
	ctx := context.Background()
	c, f, jobID, cv := e.sent()
	got, err := e.cons.ForJob(ctx, c, jobID)
	if err != nil || len(got) != 1 || got[0].ID != cv.Contract.ID {
		t.Fatalf("owner: %+v, %v", got, err)
	}
	if _, err := e.cons.ForJob(ctx, f, jobID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("freelancer: %v", err)
	}
}
