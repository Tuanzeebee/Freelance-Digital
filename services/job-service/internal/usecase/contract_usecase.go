package usecase

import (
	"bytes"
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Contract statuses (CHECK constraint of job.contracts, spec 2026-10-21-dot2 D2).
const (
	contractDraft     = "draft"
	contractSent      = "sent"
	contractSigned    = "signed"
	contractDeclined  = "declined"
	contractCancelled = "cancelled"

	roleModerator = "moderator"
	roleSystem    = "system"
)

// Defaults of a new contract (D4).
const (
	defaultMilestoneTitle = "Toàn bộ công việc"
	defaultReviewDays     = 5
	defaultMaxRevisions   = 2
	defaultTerritory      = "Việt Nam"
)

// ContractUsecase runs the contract lifecycle: draft, edit, legal identity, send, sign, decline, cancel.
// Every write locks the job row first and then the contract row, the order Close and Delete use too.
type ContractUsecase struct {
	store *repository.Store
	now   func() time.Time
}

// NewContractUsecase returns a ContractUsecase. Timestamps are UTC at Postgres precision.
func NewContractUsecase(store *repository.Store) *ContractUsecase {
	return &ContractUsecase{store: store, now: func() time.Time { return time.Now().UTC().Truncate(time.Microsecond) }}
}

// ContractNDA is the NDA version a contract text names (D11).
type ContractNDA struct {
	Version int    `json:"version"`
	Hash    string `json:"hash"`
}

// ContractPrevious is the version before the current one, for the "what changed" view.
type ContractPrevious struct {
	Version int             `json:"version"`
	Terms   json.RawMessage `json:"terms"`
}

// ContractView is a contract as one of its parties or a moderator reads it. Signatures are the ones on
// the current version; IP, user agent and their hashes never appear.
type ContractView struct {
	Contract     *entity.Contract           `json:"contract"`
	ContractHash string                     `json:"contract_hash"`
	Milestones   []entity.Milestone         `json:"milestones"`
	Parties      []entity.ContractParty     `json:"parties"`
	Signatures   []entity.ContractSignature `json:"signatures"`
	Terms        json.RawMessage            `json:"terms"`
	DocText      string                     `json:"doc_text"`
	NDA          *ContractNDA               `json:"nda"`
	Previous     *ContractPrevious          `json:"previous"`
	JobTitle     string                     `json:"job_title"`
	MyRole       string                     `json:"my_role"`     // client | freelancer | moderator
	Termination  *TerminationView           `json:"termination"` // nil unless terminated
	Progress     *ProgressView              `json:"progress"`    // nil unless signed, terminated or completed
	// Deliveries is nil unless the contract was signed (signed, terminated after signing, completed).
	Deliveries *DeliveriesView `json:"deliveries"`
}

// ContractListItem is one row of GET /me/contracts.
type ContractListItem struct {
	Contract *entity.Contract `json:"contract"`
	JobTitle string           `json:"job_title"`
	MyRole   string           `json:"my_role"`
	Board    *BoardBrief      `json:"board"` // nil until the freelancer creates the task board
	// ProgressLevel is the current reminder level of a signed contract (0-3, plan 2026-10-22-dot3-phan-c Q7).
	ProgressLevel int `json:"progress_level"`
}

// BoardBrief is the progress of a contract's task board, for lists.
type BoardBrief struct {
	Percent int `json:"percent"`
	Overdue int `json:"overdue"`
}

// contractRole is who v is to c: the client, the freelancer (only once the contract was sent, D6), a
// moderator, or "" for anyone else.
func contractRole(c *entity.Contract, v *Viewer) string {
	switch {
	case v == nil:
		return ""
	case v.AccountID == c.ClientID:
		return partyClient
	case v.AccountID == c.FreelancerID && c.SentAt != nil:
		return partyFreelancer
	case v.isModerator():
		return roleModerator
	}
	return ""
}

func otherParty(c *entity.Contract, role string) uuid.UUID {
	if role == partyClient {
		return c.FreelancerID
	}
	return c.ClientID
}

// termsJSON is the terms of one version as stored in contract_versions.terms.
type termsJSON struct {
	RightsKind        string           `json:"rights_kind"`
	LicenseTermMonths int              `json:"license_term_months"`
	Territory         string           `json:"territory"`
	Field             string           `json:"field"`
	Portfolio         string           `json:"portfolio"`
	PortfolioDays     int              `json:"portfolio_days"`
	Milestones        []MilestoneInput `json:"milestones"`
	Parties           []partyTerms     `json:"parties"`
	NDA               *ContractNDA     `json:"nda"`
}

type partyTerms struct {
	Role       string                  `json:"role"`
	LegalName  string                  `json:"legal_name"`
	Address    string                  `json:"address"`
	Background []entity.BackgroundItem `json:"background"`
}

func contractInputOf(c *entity.Contract, ms []entity.Milestone) ContractInput {
	in := ContractInput{RightsKind: c.RightsKind, LicenseTermMonths: c.LicenseTermMonths, Territory: c.Territory, Field: c.Field,
		Portfolio: c.Portfolio, PortfolioDays: c.PortfolioDays, Milestones: make([]MilestoneInput, len(ms))}
	for i, m := range ms {
		in.Milestones[i] = MilestoneInput{Title: m.Title, AmountVND: m.AmountVND, DueDate: m.DueDate, ReviewDays: m.ReviewDays,
			MaxRevisions: m.MaxRevisions, AcceptanceCriteria: m.AcceptanceCriteria}
	}
	return in
}

func ndaOf(c *entity.Contract) *ContractNDA {
	if c.NDAVersion == 0 {
		return nil
	}
	return &ContractNDA{Version: c.NDAVersion, Hash: hex.EncodeToString(c.NDAHash)}
}

// revise renders c's text from the rows in tx. When the text differs from the stored hash, c moves to
// the next version and that version (terms, text, hash) is stored. The NDA named is the job's current
// one, so an NDA changed meanwhile is caught here (D3, D10).
func revise(ctx context.Context, tx *repository.Tx, j *entity.Job, c *entity.Contract, byRole string, now time.Time) (bool, error) {
	ms, err := tx.Milestones(ctx, c.ID)
	if err != nil {
		return false, err
	}
	parties, err := tx.Parties(ctx, c.ID)
	if err != nil {
		return false, err
	}
	if j.Visibility == visNDA {
		c.NDAVersion, c.NDAHash = j.NDAVersion, j.NDAHash
	} else {
		c.NDAVersion, c.NDAHash = 0, nil
	}
	doc := contractDoc{Contract: c, Job: j, Proposal: &entity.Proposal{ID: c.ProposalID}, Milestones: ms}
	terms := termsJSON{RightsKind: c.RightsKind, LicenseTermMonths: c.LicenseTermMonths, Territory: c.Territory, Field: c.Field,
		Portfolio: c.Portfolio, PortfolioDays: c.PortfolioDays, Milestones: contractInputOf(c, ms).Milestones, NDA: ndaOf(c)}
	for i := range parties {
		p := &parties[i]
		if p.Role == partyClient {
			doc.Client = p
		} else {
			doc.Freelancer = p
		}
		terms.Parties = append(terms.Parties, partyTerms{Role: p.Role, LegalName: p.LegalName, Address: p.Address, Background: p.Background})
	}
	if _, hash, err := RenderContract(doc); err != nil || bytes.Equal(hash, c.ContractHash) {
		return false, err
	}
	c.Version++
	text, hash, err := RenderContract(doc)
	if err != nil {
		return false, err
	}
	raw, err := json.Marshal(terms)
	if err != nil {
		return false, fmt.Errorf("revise: %w", err)
	}
	c.ContractHash, c.UpdatedAt = hash, now
	return true, tx.InsertContractVersion(ctx, &entity.ContractVersion{ContractID: c.ID, Version: c.Version, Terms: raw,
		DocText: text, ContractHash: hash, CreatedByRole: byRole, CreatedAt: now})
}

// setStatus moves c to status to and logs the change.
func setStatus(ctx context.Context, tx *repository.Tx, c *entity.Contract, to, actorRole, reason string, now time.Time) error {
	from := c.Status
	c.Status, c.UpdatedAt = to, now
	return tx.LogContractStatus(ctx, c.ID, from, to, actorRole, reason, now)
}

// locked runs fn with the contract's job and the contract itself locked, in that order.
func (u *ContractUsecase) locked(ctx context.Context, id uuid.UUID, fn func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error) error {
	return lockedContract(ctx, u.store, id, fn)
}

// lockedContract is locked for any usecase (delivery files take the same locks, so an upload and a
// submission of one milestone serialise).
func lockedContract(ctx context.Context, store *repository.Store, id uuid.UUID, fn func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error) error {
	c0, err := store.ContractByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	return store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, c0.JobID)
		if err != nil {
			return err
		}
		c, err := tx.LockContract(ctx, id)
		if err != nil {
			return err
		}
		return fn(tx, j, c)
	})
}

// Create drafts a contract from a submitted proposal of the owner's open job (D4). With cp it copies the
// terms and the chosen milestones of the job's terminated contract (CopyFrom).
func (u *ContractUsecase) Create(ctx context.Context, v Viewer, jobID, proposalID uuid.UUID, cp *CopyFrom) (*ContractView, error) {
	if !v.isClient() {
		return nil, ErrForbidden
	}
	var id uuid.UUID
	err := u.store.InTx(ctx, func(tx *repository.Tx) error {
		j, err := lockJob(ctx, tx, jobID)
		if err != nil {
			return err
		}
		if j.ClientID != v.AccountID {
			return ErrNotFound
		}
		if j.Status != statusOpen {
			return ErrInvalidState
		}
		p, err := tx.LockProposal(ctx, proposalID)
		if errors.Is(err, repository.ErrNotFound) || (err == nil && p.JobID != jobID) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if p.Status != proposalSubmitted || p.ClientStatus == clientRejected || p.ReconfirmRevision != nil {
			return ErrInvalidState
		}
		var src *entity.Contract
		var copied []entity.Milestone
		if cp != nil {
			if src, copied, err = copySource(ctx, tx, jobID, cp); err != nil {
				return err
			}
		}
		now := u.now()
		portfolio := portfolioAllowed
		if j.Visibility == visNDA {
			portfolio = portfolioNone
		}
		c := &entity.Contract{ID: uuid.New(), JobID: jobID, ProposalID: p.ID, ClientID: j.ClientID, FreelancerID: p.FreelancerID,
			Status: contractDraft, Template: newContractTemplate, RightsKind: rightsAssignment,
			Territory: defaultTerritory, Field: categoryFieldLabels[j.Category], Portfolio: portfolio, CreatedAt: now, UpdatedAt: now}
		if src != nil {
			c.RightsKind, c.LicenseTermMonths, c.Territory = src.RightsKind, src.LicenseTermMonths, src.Territory
			c.Field, c.Portfolio, c.PortfolioDays = src.Field, src.Portfolio, src.PortfolioDays
		}
		// The milestone and party rows reference the contract, so it is stored first with a zero hash. From
		// version 0 in memory, revise sees a change and stores version 1.
		c.Version, c.ContractHash = 1, make([]byte, 32)
		if err := tx.InsertContract(ctx, c); err != nil {
			if errors.Is(err, repository.ErrContractExists) {
				return ErrContractExists
			}
			return err
		}
		if len(copied) == 0 {
			y, m, d := now.In(vnLoc).Date()
			due := time.Date(y, m, d, 0, 0, 0, 0, vnLoc).AddDate(0, 0, p.Days).Format(time.DateOnly)
			copied = []entity.Milestone{{ID: uuid.New(), Title: defaultMilestoneTitle,
				AmountVND: p.PriceVND, DueDate: due, ReviewDays: defaultReviewDays, MaxRevisions: defaultMaxRevisions}}
		}
		if !templateCaps[c.Template].Criteria { // criteria copied from a contract-v2 never reach a v1 text
			for i := range copied {
				copied[i].AcceptanceCriteria = nil
			}
		}
		if err := tx.ReplaceMilestones(ctx, c.ID, copied); err != nil {
			return err
		}
		for _, party := range []entity.ContractParty{{Role: partyClient, AccountID: c.ClientID, UpdatedAt: now},
			{Role: partyFreelancer, AccountID: c.FreelancerID, UpdatedAt: now}} {
			if err := tx.UpsertParty(ctx, c.ID, &party); err != nil {
				return err
			}
		}
		c.Version = 0
		if _, err := revise(ctx, tx, j, c, partyClient, now); err != nil {
			return err
		}
		if err := tx.SaveContract(ctx, c); err != nil {
			return err
		}
		id = c.ID
		return tx.LogContractStatus(ctx, c.ID, "", contractDraft, partyClient, "", now)
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Create: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// Update replaces the terms (client, draft or sent). New terms are a new version, and a sent contract
// goes back to draft; the same terms change nothing.
func (u *ContractUsecase) Update(ctx context.Context, v Viewer, id uuid.UUID, in ContractInput) (*ContractView, error) {
	in = tidyContract(in)
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		if contractRole(c, &v) != partyClient {
			return ErrNotFound
		}
		if c.Status != contractDraft && c.Status != contractSent {
			return ErrInvalidState
		}
		now := u.now()
		if err := validateContract(in, c.Template, now); err != nil {
			return err
		}
		c.RightsKind, c.LicenseTermMonths, c.Territory, c.Field = in.RightsKind, in.LicenseTermMonths, in.Territory, in.Field
		c.Portfolio, c.PortfolioDays = in.Portfolio, in.PortfolioDays
		ms := make([]entity.Milestone, len(in.Milestones))
		for i, m := range in.Milestones {
			ms[i] = entity.Milestone{ID: uuid.New(), Title: m.Title, AmountVND: m.AmountVND, DueDate: m.DueDate,
				ReviewDays: m.ReviewDays, MaxRevisions: m.MaxRevisions, AcceptanceCriteria: m.AcceptanceCriteria}
		}
		if err := tx.ReplaceMilestones(ctx, c.ID, ms); err != nil {
			return err
		}
		changed, err := revise(ctx, tx, j, c, partyClient, now)
		if err != nil || !changed {
			return err
		}
		if c.Status == contractSent {
			if err := setStatus(ctx, tx, c, contractDraft, partyClient, "terms edited", now); err != nil {
				return err
			}
		}
		return tx.SaveContract(ctx, c)
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Update: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// SetParty writes the caller's own legal identity (draft or sent). A change is a new version; on a sent
// contract the other side is told, because their signature no longer counts.
func (u *ContractUsecase) SetParty(ctx context.Context, v Viewer, id uuid.UUID, in PartyInput) (*ContractView, error) {
	in = tidyParty(in)
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		role := contractRole(c, &v)
		switch role {
		case "":
			return ErrNotFound
		case roleModerator:
			return ErrForbidden
		}
		if c.Status != contractDraft && c.Status != contractSent {
			return ErrInvalidState
		}
		if err := validateParty(in, role); err != nil {
			return err
		}
		now := u.now()
		if err := tx.UpsertParty(ctx, c.ID, &entity.ContractParty{Role: role, AccountID: v.AccountID, LegalName: in.LegalName,
			Address: in.Address, Background: in.Background, UpdatedAt: now}); err != nil {
			return err
		}
		changed, err := revise(ctx, tx, j, c, role, now)
		if err != nil || !changed {
			return err
		}
		if err := tx.SaveContract(ctx, c); err != nil {
			return err
		}
		if c.Status != contractSent {
			return nil
		}
		return enqueueJobEvent(ctx, tx, TopicContractChanged, contractEvent(c, j.Title, otherParty(c, role)))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.SetParty: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// Send hands a draft to the freelancer. The text is rendered again, so an NDA or job change since the
// last version becomes a new version first (D3).
func (u *ContractUsecase) Send(ctx context.Context, v Viewer, id uuid.UUID) (*ContractView, error) {
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		if contractRole(c, &v) != partyClient {
			return ErrNotFound
		}
		if c.Status != contractDraft || j.Status != statusOpen {
			return ErrInvalidState
		}
		p, err := tx.LockProposal(ctx, c.ProposalID)
		if err != nil {
			return err
		}
		if p.Status != proposalSubmitted {
			return ErrInvalidState
		}
		ms, err := tx.Milestones(ctx, c.ID)
		if err != nil {
			return err
		}
		now := u.now()
		if err := validateContract(contractInputOf(c, ms), c.Template, now); err != nil {
			return err
		}
		if _, err := revise(ctx, tx, j, c, partyClient, now); err != nil {
			return err
		}
		if c.SentAt == nil {
			c.SentAt = ptr(now)
		}
		if err := setStatus(ctx, tx, c, contractSent, partyClient, "", now); err != nil {
			return err
		}
		if err := tx.SaveContract(ctx, c); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicContractSent, contractEvent(c, j.Title, c.FreelancerID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Send: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// Get returns a contract to one of its parties or a moderator; anyone else gets ErrNotFound.
func (u *ContractUsecase) Get(ctx context.Context, v *Viewer, id uuid.UUID) (*ContractView, error) {
	cw, err := u.store.ContractWithJobByID(ctx, id)
	if errors.Is(err, repository.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Get: %w", err)
	}
	c := cw.Contract
	role := contractRole(c, v)
	if role == "" {
		return nil, ErrNotFound
	}
	out := &ContractView{Contract: c, ContractHash: hex.EncodeToString(c.ContractHash), NDA: ndaOf(c), JobTitle: cw.JobTitle, MyRole: role}
	if out.Milestones, err = u.store.Milestones(ctx, id); err != nil {
		return nil, fmt.Errorf("ContractUsecase.Get: %w", err)
	}
	if out.Parties, err = u.store.Parties(ctx, id); err != nil {
		return nil, fmt.Errorf("ContractUsecase.Get: %w", err)
	}
	if out.Signatures, err = u.store.Signatures(ctx, id, c.Version); err != nil {
		return nil, fmt.Errorf("ContractUsecase.Get: %w", err)
	}
	cur, err := u.store.ContractVersion(ctx, id, c.Version)
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Get: %w", err)
	}
	out.DocText, out.Terms = cur.DocText, cur.Terms
	if c.Version > 1 {
		prev, err := u.store.ContractVersion(ctx, id, c.Version-1)
		if err != nil {
			return nil, fmt.Errorf("ContractUsecase.Get: %w", err)
		}
		out.Previous = &ContractPrevious{Version: prev.Version, Terms: prev.Terms}
	}
	if c.Status == contractTerminated {
		notes, err := u.store.TerminationNotes(ctx, id)
		if err != nil {
			return nil, fmt.Errorf("ContractUsecase.Get: %w", err)
		}
		out.Termination = terminationView(notes)
	}
	if c.Status == contractSigned || c.Status == contractTerminated || c.Status == contractCompleted {
		if out.Progress, err = u.progressView(ctx, c, out.Milestones); err != nil {
			return nil, fmt.Errorf("ContractUsecase.Get: %w", err)
		}
		if c.SignedAt != nil {
			if out.Deliveries, err = u.deliveriesView(ctx, c, out.Milestones, role); err != nil {
				return nil, fmt.Errorf("ContractUsecase.Get: %w", err)
			}
		}
	}
	return out, nil
}

// ForJob lists every contract of the owner's job, newest first.
func (u *ContractUsecase) ForJob(ctx context.Context, v Viewer, jobID uuid.UUID) ([]*entity.Contract, error) {
	j, err := u.store.JobByID(ctx, jobID)
	if errors.Is(err, repository.ErrNotFound) || (err == nil && j.ClientID != v.AccountID) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.ForJob: %w", err)
	}
	cs, err := u.store.ContractsForJob(ctx, jobID)
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.ForJob: %w", err)
	}
	return cs, nil
}

// Mine lists the caller's contracts as client or as freelancer.
func (u *ContractUsecase) Mine(ctx context.Context, v Viewer, role string) ([]ContractListItem, error) {
	if role != partyClient && role != partyFreelancer {
		return nil, fmt.Errorf("ContractUsecase.Mine: %w", &ValidationError{Fields: map[string]string{"role": "must be client or freelancer"}})
	}
	rows, err := u.store.ContractsOf(ctx, v.AccountID, role == partyClient)
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Mine: %w", err)
	}
	ids := make([]uuid.UUID, len(rows))
	for i, r := range rows {
		ids[i] = r.Contract.ID
	}
	briefs, err := u.boardBriefs(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Mine: %w", err)
	}
	var signed []uuid.UUID
	for _, r := range rows {
		if r.Contract.Status == contractSigned {
			signed = append(signed, r.Contract.ID)
		}
	}
	levels, err := u.progressLevels(ctx, signed)
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Mine: %w", err)
	}
	out := make([]ContractListItem, len(rows))
	for i, r := range rows {
		out[i] = ContractListItem{Contract: r.Contract, JobTitle: r.JobTitle, MyRole: role, Board: briefs[r.Contract.ID],
			ProgressLevel: levels[r.Contract.ID]}
	}
	return out, nil
}

// maxContractReason bounds a decline or cancel reason.
const maxContractReason = 500

func checkReason(reason string) error {
	c := &checker{f: map[string]string{}, publish: true}
	c.signed("reason", reason, 1, maxContractReason)
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// Sign records the caller's signature on version and hash (D7). When both parties have signed the same
// version, the contract is signed, the job closes as hired and both are told; the other applicants get
// job.closed. One signature alone tells the other party.
func (u *ContractUsecase) Sign(ctx context.Context, v Viewer, id uuid.UUID, version int, hashHex, userAgent string) (*ContractView, error) {
	hash, err := hex.DecodeString(hashHex)
	if err != nil || len(hash) != 32 {
		return nil, fmt.Errorf("ContractUsecase.Sign: %w", &ValidationError{Fields: map[string]string{
			"contract_hash": "must be the 64-character hex SHA-256 of the contract text"}})
	}
	err = u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		role := contractRole(c, &v)
		switch role {
		case "":
			return ErrNotFound
		case roleModerator:
			return ErrForbidden
		}
		if c.Status != contractSent || j.Status != statusOpen {
			return ErrInvalidState
		}
		if version != c.Version || !bytes.Equal(hash, c.ContractHash) {
			return ErrContractChanged
		}
		p, err := tx.LockProposal(ctx, c.ProposalID)
		if err != nil {
			return err
		}
		if p.Status != proposalSubmitted {
			return ErrInvalidState
		}
		parties, err := tx.Parties(ctx, c.ID)
		if err != nil {
			return err
		}
		for _, party := range parties {
			if party.LegalName == "" || party.Address == "" {
				return ErrPartyInfoRequired
			}
		}
		if role == partyFreelancer && j.Visibility == visNDA {
			ok, err := tx.HasCurrentNDAAcceptance(ctx, j.ID, v.AccountID)
			if err != nil {
				return err
			}
			if !ok {
				return ErrNDARequired
			}
		}
		now := u.now()
		sig, err := tx.InsertSignature(ctx, &entity.ContractSignature{ContractID: c.ID, Version: c.Version, ContractHash: c.ContractHash,
			AccountID: v.AccountID, Role: role, SignedAt: now, IP: cleanIP(v.IP), UserAgent: cleanUserAgent(userAgent)})
		if err != nil {
			return err
		}
		sigs, err := tx.Signatures(ctx, c.ID, c.Version)
		if err != nil {
			return err
		}
		if len(sigs) < 2 {
			if !sig.SignedAt.Equal(now) { // signed this version before: nothing new to tell
				return nil
			}
			return enqueueJobEvent(ctx, tx, TopicContractPartySigned, contractEvent(c, j.Title, otherParty(c, role)))
		}
		c.SignedAt = ptr(now)
		if err := setStatus(ctx, tx, c, contractSigned, role, "", now); err != nil {
			return err
		}
		if err := tx.SaveContract(ctx, c); err != nil {
			return err
		}
		j.Status, j.CloseReason, j.ClosedAt, j.UpdatedAt = statusClosed, closeReasonHired, ptr(now), now
		if err := tx.SaveJob(ctx, j); err != nil {
			return err
		}
		applicants, err := tx.SubmittedFreelancerIDs(ctx, j.ID)
		if err != nil {
			return err
		}
		others := slices.DeleteFunc(applicants, func(id uuid.UUID) bool { return id == c.FreelancerID })
		if len(others) > 0 {
			if err := enqueueJobEvent(ctx, tx, TopicJobClosed, closedEvent(j, closedByOwner, "", others)); err != nil {
				return err
			}
		}
		return enqueueJobEvent(ctx, tx, TopicContractSigned, contractEvent(c, j.Title, c.ClientID, c.FreelancerID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Sign: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// closeReasonHired is the close_reason of a job whose contract was signed.
const closeReasonHired = "hired"

// Decline is the freelancer turning down a sent contract; the client may then draft another one.
func (u *ContractUsecase) Decline(ctx context.Context, v Viewer, id uuid.UUID, reason string) (*ContractView, error) {
	reason = strings.TrimSpace(reason)
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		switch contractRole(c, &v) {
		case "":
			return ErrNotFound
		case partyClient, roleModerator:
			return ErrForbidden
		}
		if c.Status != contractSent {
			return ErrInvalidState
		}
		if err := checkReason(reason); err != nil {
			return err
		}
		now := u.now()
		c.DeclineReason, c.ClosedAt = reason, ptr(now)
		if err := setStatus(ctx, tx, c, contractDeclined, partyFreelancer, reason, now); err != nil {
			return err
		}
		if err := tx.SaveContract(ctx, c); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicContractDeclined, contractEvent(c, j.Title, c.ClientID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Decline: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// Cancel withdraws a draft or sent contract: the client only (D2). A signed contract is terminated
// instead (Terminate), so cancelling one is ErrInvalidState. The freelancer is told only when they
// ever saw the contract.
func (u *ContractUsecase) Cancel(ctx context.Context, v Viewer, id uuid.UUID, reason string) (*ContractView, error) {
	reason = strings.TrimSpace(reason)
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		role := contractRole(c, &v)
		switch {
		case role == "":
			return ErrNotFound
		case role == roleModerator:
			return ErrForbidden
		case c.Status == contractSigned:
			return ErrInvalidState
		case role == partyFreelancer:
			return ErrForbidden
		case c.Status != contractDraft && c.Status != contractSent:
			return ErrInvalidState
		}
		if err := checkReason(reason); err != nil {
			return err
		}
		c.CancelReason = reason
		return cancelContract(ctx, tx, j, c, role, u.now())
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Cancel: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// cancelContract moves c to cancelled and tells the other side of actorRole (for system or moderator:
// the freelancer), the freelancer only if they ever saw it.
func cancelContract(ctx context.Context, tx *repository.Tx, j *entity.Job, c *entity.Contract, actorRole string, now time.Time) error {
	c.ClosedAt = ptr(now)
	if err := setStatus(ctx, tx, c, contractCancelled, actorRole, c.CancelReason, now); err != nil {
		return err
	}
	if err := tx.SaveContract(ctx, c); err != nil {
		return err
	}
	to := c.FreelancerID
	if actorRole == partyFreelancer {
		to = c.ClientID
	}
	if to == c.FreelancerID && c.SentAt == nil {
		return nil
	}
	return enqueueJobEvent(ctx, tx, TopicContractCancelled, contractEvent(c, j.Title, to))
}

// cancelLiveContract cancels the job's draft or sent contract when the job closes or is deleted (D8).
// The caller holds the job row lock; a signed contract is left alone (its job is closed already).
func cancelLiveContract(ctx context.Context, tx *repository.Tx, j *entity.Job, actorRole string, now time.Time) error {
	c, err := tx.LiveContractForJob(ctx, j.ID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil || c.Status == contractSigned {
		return err
	}
	c.CancelReason = cancelReasonJobClosed
	return cancelContract(ctx, tx, j, c, actorRole, now)
}

// cancelReasonJobClosed is the cancel_reason of a contract whose job was closed or deleted under it.
const cancelReasonJobClosed = "job_closed"

// cancelContractOfProposal cancels the job's draft or sent contract when it is the one made from the
// withdrawn proposal; the client is told. The caller holds the job row lock.
func cancelContractOfProposal(ctx context.Context, tx *repository.Tx, j *entity.Job, proposalID uuid.UUID, now time.Time) error {
	c, err := tx.LiveContractForJob(ctx, j.ID)
	if errors.Is(err, repository.ErrNotFound) {
		return nil
	}
	if err != nil || c.ProposalID != proposalID || c.Status == contractSigned {
		return err
	}
	c.CancelReason = cancelReasonProposalWithdrawn
	return cancelContract(ctx, tx, j, c, partyFreelancer, now)
}

// cancelReasonProposalWithdrawn is the cancel_reason of a contract whose proposal was withdrawn.
const cancelReasonProposalWithdrawn = "proposal_withdrawn"
