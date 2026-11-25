package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"maps"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Deliveries and acceptance (docs/planning/delivery-milestone; decisions in 08, state machine in 03).
// The freelancer of a signed contract submits a milestone; the client accepts it or asks for a revision.
// Every write runs under the job and contract locks (locked). A milestone's state is derived from the
// append-only rows, never stored. No money moves here (ADR-017 D1, D8).

const (
	contractCompleted = "completed"
	purposeDelivery   = "delivery"

	decisionAccepted     = "accepted"
	decisionRevision     = "revision_requested"
	decisionAutoAccepted = "auto_accepted"

	milestoneOpen              = "open"
	milestoneInReview          = "in_review"
	milestoneRevisionRequested = "revision_requested"
	milestoneAccepted          = "accepted"
	milestoneAutoAccepted      = "auto_accepted"

	maxDeliveryNote    = 2000
	maxDeliveryLinks   = 5
	maxDeliveryLinkLen = 500
	maxDeliveryFiles   = 10 // files per submission, and live pending files per milestone
	maxRevisionReason  = 1000

	reasonAllAccepted = "all_milestones_accepted"
)

// templateCap is what a contract template allows.
type templateCap struct {
	// AutoAccept: the signed text has a valid auto-acceptance clause (O2). Only then is the review deadline
	// hard (D1) and does the system accept a delivery nobody reviewed in time.
	AutoAccept bool
	// Criteria: every milestone lists acceptance criteria and a revision request names the unmet ones.
	// PaymentDueDays: payment is due that many calendar days after acceptance, with reminders (0: none).
	Criteria       bool
	PaymentDueDays int
}

// templateCaps is the only switch for auto-acceptance: there is no setting. contract-v1 has no clause
// (templates/contract-v1.txt), so nothing is ever auto-accepted until a lawyer-approved template is
// added here (08 §5). contract-v2 (ADR-062 G11-G13) still has no auto-accept clause.
var templateCaps = map[string]templateCap{
	contractTemplateV1: {AutoAccept: false},
	contractTemplateV2: {AutoAccept: false, Criteria: true, PaymentDueDays: 7},
}

// paymentTemplates are the templates with a payment deadline: the reminder round also reads their
// completed and terminated contracts.
func paymentTemplates() []string {
	var out []string
	for t, c := range templateCaps {
		if c.PaymentDueDays > 0 {
			out = append(out, t)
		}
	}
	return out
}

// paymentDueAt is the payment deadline of a milestone accepted at acceptedAt (G12, counted like D23):
// 00:00 in Vietnam on the day after the acceptance day plus days. Overdue from it on.
func paymentDueAt(acceptedAt time.Time, days int) time.Time {
	return vnToday(acceptedAt).AddDate(0, 0, days+1).UTC()
}

// autoAcceptBasis reports whether c's signed template carries the auto-acceptance clause.
func autoAcceptBasis(c *entity.Contract) bool { return templateCaps[c.Template].AutoAccept }

// reviewDueAt is the review deadline of a delivery made at at (D23): 00:00 in Vietnam on the day after
// the submission day plus days. Open while now < it, overdue from it on.
func reviewDueAt(at time.Time, days int) time.Time {
	return vnToday(at).AddDate(0, 0, days+1).UTC()
}

// milestoneDeadline is the end of a milestone's due date in Vietnam, as the reminders count it.
func milestoneDeadline(m entity.Milestone) time.Time { return vnDayStart(m.DueDate).AddDate(0, 0, 1) }

// DeliveryInput is what the freelancer submits for a milestone.
type DeliveryInput struct {
	Note    string
	Links   []string
	FileIDs []uuid.UUID
}

// tidyDelivery trims the note and the links.
func tidyDelivery(in DeliveryInput) DeliveryInput {
	in.Note = strings.TrimSpace(in.Note)
	in.Links = tidyLinks(in.Links)
	return in
}

// tidyLinks trims each link; never nil, so an empty list is stored as [].
func tidyLinks(in []string) []string {
	out := make([]string, len(in))
	for i, l := range in {
		out[i] = strings.TrimSpace(l)
	}
	return out
}

// links checks at most max links, each an https URL with a host and no user:password, 1 to 500
// characters, no control or format characters; never fetched (D19). Errors go to links / links[i].
func (c *checker) links(links []string, max int) {
	if len(links) > max {
		c.fail("links", fmt.Sprintf("at most %d links", max))
	}
	for i, l := range links {
		field := fmt.Sprintf("links[%d]", i)
		u, err := url.Parse(l)
		switch {
		case l == "" || len(l) > maxDeliveryLinkLen:
			c.fail(field, fmt.Sprintf("must be 1 to %d characters", maxDeliveryLinkLen))
		case err != nil || u.Scheme != "https" || u.Host == "" || u.User != nil:
			c.fail(field, "must be an https link with a host")
		default:
			c.shown(field, l, maxDeliveryLinkLen)
		}
	}
}

// validateDelivery checks a submission (05 §2): a note, at most five https links never fetched (D19), at
// most ten distinct files, and at least one file or link.
func validateDelivery(in DeliveryInput) error {
	c := &checker{f: map[string]string{}, publish: true}
	c.signed("note", in.Note, 1, maxDeliveryNote)
	c.links(in.Links, maxDeliveryLinks)
	if len(in.FileIDs) > maxDeliveryFiles {
		c.fail("file_ids", fmt.Sprintf("at most %d files", maxDeliveryFiles))
	}
	seen := map[uuid.UUID]bool{}
	for _, id := range in.FileIDs {
		if seen[id] {
			c.fail("file_ids", "a file is listed twice")
		}
		seen[id] = true
	}
	if len(in.Links) == 0 && len(in.FileIDs) == 0 {
		c.fail("file_ids", "add at least one file or link")
	}
	if len(c.f) == 0 {
		return nil
	}
	return &ValidationError{Fields: c.f}
}

// deliveryManifest is the SHA-256 that pins a submission (06 §4): one line each for the contract, the
// milestone, the version and the note, one per link in the order sent, one per file sorted by its
// sha256 then name. Free text is quoted so a newline in it cannot forge a line. Changing this format
// makes every stored manifest unverifiable.
func deliveryManifest(contractID uuid.UUID, seq, version int, note string, links []string, files []entity.Attachment) []byte {
	lines := []string{"contract:" + contractID.String(), "milestone:" + strconv.Itoa(seq),
		"version:" + strconv.Itoa(version), "note:" + strconv.Quote(note)}
	for _, l := range links {
		lines = append(lines, "link:"+strconv.Quote(l))
	}
	fs := slices.Clone(files)
	slices.SortFunc(fs, func(a, b entity.Attachment) int {
		if c := bytes.Compare(a.ContentHash, b.ContentHash); c != 0 {
			return c
		}
		return strings.Compare(a.Filename, b.Filename)
	})
	for _, f := range fs {
		lines = append(lines, fmt.Sprintf("file:%s %d %s", hex.EncodeToString(f.ContentHash), f.SizeBytes, strconv.Quote(f.Filename)))
	}
	sum := sha256.Sum256([]byte(canonicalText(strings.Join(lines, "\n"))))
	return sum[:]
}

// ReviewView is the decision on a delivery as both parties read it (no account).
type ReviewView struct {
	Decision     string    `json:"decision"` // accepted | revision_requested | auto_accepted
	Reason       string    `json:"reason"`
	At           time.Time `json:"at"`
	CriteriaRefs []int     `json:"criteria_refs,omitempty"` // contract-v2: the criteria not met (1-based)
}

// DeliveryView is one submission with its files and decision.
type DeliveryView struct {
	ID           uuid.UUID           `json:"id"`
	Version      int                 `json:"version"`
	Note         string              `json:"note"`
	Links        []string            `json:"links"`
	At           time.Time           `json:"at"`
	ManifestHash string              `json:"manifest_hash"`
	Files        []entity.Attachment `json:"files"`
	Review       *ReviewView         `json:"review"`
}

// MilestoneDelivery is the derived delivery state of one milestone (03 §7).
type MilestoneDelivery struct {
	Seq           int        `json:"seq"`
	Title         string     `json:"title"`
	State         string     `json:"state"` // open | in_review | revision_requested | accepted | auto_accepted
	RevisionsUsed int        `json:"revisions_used"`
	MaxRevisions  int        `json:"max_revisions"`
	ReviewDueAt   *time.Time `json:"review_due_at"`
	// ReviewOpen: the client may decide now. ReviewOverdue: in review past the deadline.
	ReviewOpen    bool           `json:"review_open"`
	ReviewOverdue bool           `json:"review_overdue"`
	Late          bool           `json:"late"` // the first version came after the end of the due date (D11)
	ContractEnded bool           `json:"contract_ended"`
	Deliveries    []DeliveryView `json:"deliveries"` // newest first
	// Payment record (ADR-062 G6-G9): unpaid | declared | confirmed | contested, the records oldest first,
	// and who holds the rights: with_freelancer | transferred | licensed. Set by applyPayments.
	Payment            string                    `json:"payment"`
	PaymentConfirmedAt *time.Time                `json:"payment_confirmed_at"`
	Payments           []entity.MilestonePayment `json:"payments"`
	Rights             string                    `json:"rights"`
	// PaymentDueAt (contract-v2, accepted milestones only, G12) and PaymentOverdue: past it and not
	// confirmed. milestoneStates sets both from the clock; applyPayments clears overdue once confirmed.
	PaymentDueAt   *time.Time `json:"payment_due_at,omitempty"`
	PaymentOverdue bool       `json:"payment_overdue"`

	latest *entity.Delivery // the newest submission, nil when open
}

// DeliveriesView is a contract's deliveries as its parties and moderators read it.
type DeliveriesView struct {
	AutoAccept   bool                `json:"auto_accept"`
	Milestones   []MilestoneDelivery `json:"milestones"`
	PendingFiles []entity.Attachment `json:"pending_files"` // the freelancer's files not submitted yet; [] for others
	// Payee is where the freelancer asks to be paid (ADR-062 G16), the newest statement; nil when none.
	Payee *entity.ContractPayee `json:"payee"`
}

// milestoneStates derives every milestone's delivery state from the record (pure: tested on its own).
func milestoneStates(c *entity.Contract, ms []entity.Milestone, rec *repository.DeliveryRecord, now time.Time) []MilestoneDelivery {
	reviews := map[uuid.UUID]entity.DeliveryReview{}
	for _, r := range rec.Reviews {
		reviews[r.DeliveryID] = r
	}
	files := map[uuid.UUID][]entity.Attachment{}
	for _, f := range rec.Files {
		if f.DeliveryID != nil {
			files[*f.DeliveryID] = append(files[*f.DeliveryID], f)
		}
	}
	basis := autoAcceptBasis(c)
	out := make([]MilestoneDelivery, 0, len(ms))
	for _, m := range ms {
		md := MilestoneDelivery{Seq: m.Seq, Title: m.Title, State: milestoneOpen, MaxRevisions: m.MaxRevisions,
			ContractEnded: c.Status == contractTerminated, Deliveries: []DeliveryView{}}
		for i := range rec.Deliveries { // ordered by milestone, then version
			d := &rec.Deliveries[i]
			if d.MilestoneSeq != m.Seq {
				continue
			}
			if d.Version == 1 && d.At.After(milestoneDeadline(m)) {
				md.Late = true
			}
			dv := DeliveryView{ID: d.ID, Version: d.Version, Note: d.Note, Links: d.Links, At: d.At,
				ManifestHash: hex.EncodeToString(d.ManifestHash), Files: files[d.ID]}
			if dv.Links == nil {
				dv.Links = []string{}
			}
			if dv.Files == nil {
				dv.Files = []entity.Attachment{}
			}
			if r, ok := reviews[d.ID]; ok {
				dv.Review = &ReviewView{Decision: r.Decision, Reason: r.Reason, At: r.At, CriteriaRefs: r.CriteriaRefs}
				if r.Decision == decisionRevision {
					md.RevisionsUsed++
				}
			}
			md.Deliveries = append([]DeliveryView{dv}, md.Deliveries...)
			md.latest = d
		}
		if md.latest != nil {
			switch r, ok := reviews[md.latest.ID]; {
			case !ok:
				md.State = milestoneInReview
				due := reviewDueAt(md.latest.At, m.ReviewDays)
				md.ReviewDueAt, md.ReviewOverdue = &due, !now.Before(due)
				md.ReviewOpen = c.Status == contractSigned && (!basis || now.Before(due))
			case r.Decision == decisionRevision:
				md.State = milestoneRevisionRequested
			case r.Decision == decisionAutoAccepted:
				md.State = milestoneAutoAccepted
			default:
				md.State = milestoneAccepted
			}
			if days := templateCaps[c.Template].PaymentDueDays; days > 0 && isAccepted(md) {
				due := paymentDueAt(reviews[md.latest.ID].At, days)
				md.PaymentDueAt, md.PaymentOverdue = &due, !now.Before(due)
			}
		}
		out = append(out, md)
	}
	return out
}

// isAccepted reports whether a milestone counts as accepted for completing the contract.
func isAccepted(md MilestoneDelivery) bool {
	return md.State == milestoneAccepted || md.State == milestoneAutoAccepted
}

// stateOf finds milestone seq among the states (false when the contract has no such milestone).
func stateOf(states []MilestoneDelivery, seq int) (MilestoneDelivery, bool) {
	i := slices.IndexFunc(states, func(md MilestoneDelivery) bool { return md.Seq == seq })
	if i < 0 {
		return MilestoneDelivery{}, false
	}
	return states[i], true
}

// deliveryEvent is the payload of a delivery event (schema 2): ids and numbers only.
func deliveryEvent(c *entity.Contract, title string, d *entity.Delivery, recipients ...uuid.UUID) jobEvent {
	ev := contractEvent(c, title, recipients...)
	ev.MilestoneSeq, ev.DeliveryVersion = d.MilestoneSeq, d.Version
	return ev
}

// Deliver records the freelancer's submission of milestone seq of a signed contract (03 §4) and tells
// the client. Files must be clean (images approved, D4), theirs, of that milestone and not yet submitted.
func (u *ContractUsecase) Deliver(ctx context.Context, v Viewer, id uuid.UUID, seq int, in DeliveryInput) (*ContractView, error) {
	in = tidyDelivery(in)
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		switch role := contractRole(c, &v); {
		case role == "":
			return ErrNotFound
		case role != partyFreelancer:
			return ErrForbidden
		case c.Status != contractSigned:
			return ErrInvalidState
		}
		ms, err := tx.Milestones(ctx, c.ID)
		if err != nil {
			return err
		}
		rec, err := tx.DeliveryRecord(ctx, c.ID)
		if err != nil {
			return err
		}
		now := u.now()
		md, ok := stateOf(milestoneStates(c, ms, rec, now), seq)
		if !ok {
			return ErrNotFound
		}
		if md.State != milestoneOpen && md.State != milestoneRevisionRequested {
			return ErrInvalidState
		}
		if md.State == milestoneRevisionRequested && md.RevisionsUsed > md.MaxRevisions {
			return ErrInvalidState // cannot happen: a revision request needs a revision left
		}
		if err := validateDelivery(in); err != nil {
			return err
		}
		files, err := deliverableFiles(ctx, tx, c.ID, seq, v.AccountID, in.FileIDs)
		if err != nil {
			return err
		}
		version := len(md.Deliveries) + 1
		d := &entity.Delivery{ID: uuid.New(), ContractID: c.ID, MilestoneSeq: seq, Version: version, Note: in.Note,
			Links: in.Links, AccountID: v.AccountID, At: now}
		d.ManifestHash = deliveryManifest(c.ID, seq, version, in.Note, in.Links, files)
		if err := tx.InsertDelivery(ctx, d); err != nil {
			return err
		}
		if err := tx.AttachToDelivery(ctx, d.ID, in.FileIDs); err != nil {
			return err
		}
		return enqueueJobEvent(ctx, tx, TopicDeliverySubmitted, deliveryEvent(c, j.Title, d, c.ClientID))
	})
	if err != nil {
		return nil, fmt.Errorf("ContractUsecase.Deliver: %w", err)
	}
	return u.Get(ctx, &v, id)
}

// deliverableFiles locks the listed files and checks each may go into a submission; the problems come
// back as one validation error, field file_ids[i] per file.
func deliverableFiles(ctx context.Context, tx *repository.Tx, contractID uuid.UUID, seq int, owner uuid.UUID, ids []uuid.UUID) ([]entity.Attachment, error) {
	c := &checker{f: map[string]string{}, publish: true}
	out := make([]entity.Attachment, 0, len(ids))
	for i, fid := range ids {
		field := fmt.Sprintf("file_ids[%d]", i)
		a, err := tx.LockDeliveryFile(ctx, contractID, seq, fid)
		switch {
		case errors.Is(err, repository.ErrNotFound):
			c.fail(field, "not_found")
			continue
		case err != nil:
			return nil, err
		case a.UploadedBy != owner:
			c.fail(field, "not_found")
		case a.DeliveryID != nil:
			c.fail(field, "already_attached")
		case a.ScanStatus == scanPending:
			c.fail(field, "scanning")
		case a.ScanStatus != scanClean:
			c.fail(field, "rejected")
		case a.Moderation != "" && a.Moderation != moderationApproved:
			c.fail(field, "moderation_pending")
		default:
			out = append(out, *a)
		}
	}
	if len(c.f) > 0 {
		return nil, &ValidationError{Fields: c.f}
	}
	return out, nil
}

// AcceptDelivery is the client accepting the newest submission of a milestone.
func (u *ContractUsecase) AcceptDelivery(ctx context.Context, v Viewer, id, deliveryID uuid.UUID) (*ContractView, error) {
	return u.review(ctx, v, id, deliveryID, decisionAccepted, "", nil, "ContractUsecase.AcceptDelivery")
}

// RequestRevision is the client asking for another version of the newest submission, with a reason,
// while the milestone has revisions left (O4). On contract-v2 it names the criteria not met (G11).
func (u *ContractUsecase) RequestRevision(ctx context.Context, v Viewer, id, deliveryID uuid.UUID, reason string, criteriaRefs []int) (*ContractView, error) {
	return u.review(ctx, v, id, deliveryID, decisionRevision, strings.TrimSpace(reason), criteriaRefs, "ContractUsecase.RequestRevision")
}

// validateCriteriaRefs checks a revision request's refs against milestone m: none on a template without
// criteria; otherwise at least one, each a distinct position 1..len(criteria).
func validateCriteriaRefs(tmpl string, m entity.Milestone, refs []int) error {
	bad := ""
	switch n := len(m.AcceptanceCriteria); {
	case !templateCaps[tmpl].Criteria:
		if len(refs) > 0 {
			bad = "this contract template has no acceptance criteria"
		}
	case len(refs) == 0:
		bad = "name at least one criterion not met"
	default:
		seen := map[int]bool{}
		for _, r := range refs {
			if r < 1 || r > n || seen[r] {
				bad = fmt.Sprintf("distinct criteria from 1 to %d", n)
			}
			seen[r] = true
		}
	}
	if bad != "" {
		return &ValidationError{Fields: map[string]string{"criteria_refs": bad}}
	}
	return nil
}

// review records the client's decision (03 §4). With an auto-accept clause the deadline is hard (D1);
// without one the client may still decide after it (X1).
func (u *ContractUsecase) review(ctx context.Context, v Viewer, id, deliveryID uuid.UUID, decision, reason string, refs []int, op string) (*ContractView, error) {
	err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
		switch role := contractRole(c, &v); {
		case role == "":
			return ErrNotFound
		case role != partyClient:
			return ErrForbidden
		case c.Status != contractSigned:
			return ErrInvalidState
		}
		ms, err := tx.Milestones(ctx, c.ID)
		if err != nil {
			return err
		}
		rec, err := tx.DeliveryRecord(ctx, c.ID)
		if err != nil {
			return err
		}
		i := slices.IndexFunc(rec.Deliveries, func(d entity.Delivery) bool { return d.ID == deliveryID })
		if i < 0 {
			return ErrNotFound
		}
		d := &rec.Deliveries[i]
		now := u.now()
		md, ok := stateOf(milestoneStates(c, ms, rec, now), d.MilestoneSeq)
		switch {
		case !ok:
			return ErrNotFound
		case md.latest.ID != d.ID:
			return ErrInvalidState // an older version
		case md.State != milestoneInReview:
			return ErrAlreadyReviewed
		case autoAcceptBasis(c) && md.ReviewOverdue:
			return ErrReviewWindowClosed
		}
		if decision == decisionRevision {
			if md.RevisionsUsed >= md.MaxRevisions {
				return ErrRevisionsExhausted
			}
			ch := &checker{f: map[string]string{}, publish: true}
			ch.signed("reason", reason, 1, maxRevisionReason)
			m := ms[slices.IndexFunc(ms, func(m entity.Milestone) bool { return m.Seq == d.MilestoneSeq })]
			var ve *ValidationError
			if errors.As(validateCriteriaRefs(c.Template, m, refs), &ve) {
				maps.Copy(ch.f, ve.Fields)
			}
			if len(ch.f) > 0 {
				return &ValidationError{Fields: ch.f}
			}
			refs = slices.Sorted(slices.Values(refs))
		} else {
			refs = nil
		}
		err = tx.InsertDeliveryReview(ctx, &entity.DeliveryReview{ID: uuid.New(), DeliveryID: d.ID, ContractID: c.ID,
			Decision: decision, Reason: reason, AccountID: &v.AccountID, At: now, CriteriaRefs: refs})
		if errors.Is(err, repository.ErrReviewExists) {
			return ErrAlreadyReviewed
		}
		if err != nil {
			return err
		}
		if decision == decisionRevision {
			return enqueueJobEvent(ctx, tx, TopicDeliveryRevisionRequested, deliveryEvent(c, j.Title, d, c.FreelancerID))
		}
		ev := deliveryEvent(c, j.Title, d, c.FreelancerID)
		ev.Auto = ptr(false)
		if err := enqueueJobEvent(ctx, tx, TopicDeliveryAccepted, ev); err != nil {
			return err
		}
		_, err = completeIfDone(ctx, tx, j, c, partyClient, now)
		return err
	})
	if err != nil {
		return nil, fmt.Errorf("%s: %w", op, err)
	}
	return u.Get(ctx, &v, id)
}

// autoAcceptOverdue accepts, as the system, every newest submission past its review deadline that has no
// decision (03 §11). The caller holds the job and contract locks. It does nothing for a contract that is
// not signed (D2: the round after a termination is a no-op) or whose template has no auto-accept clause
// (O2, X1: contract-v1). The insert is ON CONFLICT DO NOTHING and only a new row is announced, so running
// it again, or racing the client, never decides twice. It returns how many it accepted.
func autoAcceptOverdue(ctx context.Context, tx *repository.Tx, j *entity.Job, c *entity.Contract, now time.Time) (int, error) {
	if c.Status != contractSigned || !autoAcceptBasis(c) {
		return 0, nil
	}
	ms, err := tx.Milestones(ctx, c.ID)
	if err != nil {
		return 0, err
	}
	rec, err := tx.DeliveryRecord(ctx, c.ID)
	if err != nil {
		return 0, err
	}
	n := 0
	for _, md := range milestoneStates(c, ms, rec, now) {
		if md.State != milestoneInReview || !md.ReviewOverdue {
			continue
		}
		ok, err := tx.InsertAutoReview(ctx, &entity.DeliveryReview{ID: uuid.New(), DeliveryID: md.latest.ID,
			ContractID: c.ID, Decision: decisionAutoAccepted, At: now})
		if err != nil {
			return n, err
		}
		if !ok {
			continue
		}
		n++
		ev := deliveryEvent(c, j.Title, md.latest, c.ClientID, c.FreelancerID) // D3: both parties
		ev.Auto = ptr(true)
		if err := enqueueJobEvent(ctx, tx, TopicDeliveryAccepted, ev); err != nil {
			return n, err
		}
	}
	if n > 0 {
		if _, err := completeIfDone(ctx, tx, j, c, roleSystem, now); err != nil {
			return n, err
		}
	}
	return n, nil
}

// AutoAccept is the background round of auto-acceptance (Phase 2, D8): main.go runs it right after the
// reminder round. It looks only at contracts whose template has the clause (none today: contract-v1 has
// no clause, so the round reads nothing) and accepts, under each contract's locks, what is past its
// review deadline. Safe on many pods: autoAcceptOverdue decides once per delivery. It returns how many
// deliveries it accepted; a failing contract does not stop the others.
func (u *ContractUsecase) AutoAccept(ctx context.Context) (int, error) {
	var templates []string
	for t, tc := range templateCaps {
		if tc.AutoAccept {
			templates = append(templates, t)
		}
	}
	if len(templates) == 0 {
		return 0, nil
	}
	ids, err := u.store.DueReviews(ctx, templates)
	if err != nil {
		return 0, fmt.Errorf("ContractUsecase.AutoAccept: %w", err)
	}
	total := 0
	var errs []error
	for _, id := range ids {
		if ctx.Err() != nil {
			break
		}
		n := 0
		err := u.locked(ctx, id, func(tx *repository.Tx, j *entity.Job, c *entity.Contract) error {
			var err error
			n, err = autoAcceptOverdue(ctx, tx, j, c, u.now())
			return err
		})
		if err != nil {
			errs = append(errs, fmt.Errorf("contract %s: %w", id, err))
			continue
		}
		total += n
	}
	if err := errors.Join(errs...); err != nil {
		return total, fmt.Errorf("ContractUsecase.AutoAccept: %w", err)
	}
	return total, nil
}

// completeIfDone moves a signed contract to completed when every milestone is accepted (by the client or
// the system), in the caller's transaction: status log, closed_at, job.contract_completed to both parties
// and a board signal (the board turns read-only). It reports whether it did. No money moves (D8).
func completeIfDone(ctx context.Context, tx *repository.Tx, j *entity.Job, c *entity.Contract, actorRole string, now time.Time) (bool, error) {
	if c.Status != contractSigned {
		return false, nil
	}
	ms, err := tx.Milestones(ctx, c.ID)
	if err != nil {
		return false, err
	}
	rec, err := tx.DeliveryRecord(ctx, c.ID)
	if err != nil {
		return false, err
	}
	states := milestoneStates(c, ms, rec, now)
	if len(states) == 0 || slices.ContainsFunc(states, func(md MilestoneDelivery) bool { return !isAccepted(md) }) {
		return false, nil
	}
	c.ClosedAt = ptr(now)
	if err := setStatus(ctx, tx, c, contractCompleted, actorRole, reasonAllAccepted, now); err != nil {
		return false, err
	}
	if err := tx.SaveContract(ctx, c); err != nil {
		return false, err
	}
	if err := enqueueJobEvent(ctx, tx, TopicContractCompleted, contractEvent(c, j.Title, c.ClientID, c.FreelancerID)); err != nil {
		return false, err
	}
	return true, enqueueJobEvent(ctx, tx, TopicBoardChanged, boardChangedEvent(c))
}

// deliveriesView builds the deliveries part of a contract's view; pending files only for the freelancer.
func (u *ContractUsecase) deliveriesView(ctx context.Context, c *entity.Contract, ms []entity.Milestone, role string) (*DeliveriesView, error) {
	rec, err := u.store.DeliveryRecord(ctx, c.ID)
	if err != nil {
		return nil, err
	}
	out := &DeliveriesView{AutoAccept: autoAcceptBasis(c), Milestones: milestoneStates(c, ms, rec, u.now()),
		PendingFiles: []entity.Attachment{}}
	ps, err := u.store.PaymentsFor(ctx, c.ID)
	if err != nil {
		return nil, err
	}
	applyPayments(out.Milestones, c.RightsKind, ps)
	if out.Payee, err = u.store.Payee(ctx, c.ID); err != nil {
		return nil, err
	}
	if role == partyFreelancer {
		for _, f := range rec.Files {
			if f.DeliveryID == nil {
				out.PendingFiles = append(out.PendingFiles, f)
			}
		}
	}
	return out, nil
}
