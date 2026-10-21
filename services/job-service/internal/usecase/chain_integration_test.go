package usecase

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/queue"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// Hash chain and anchoring (spec 2026-10-21-dot2 D13–D16).

func newChainEnv(t *testing.T) (*contractEnv, *ChainUsecase) {
	e := newContractEnv(t)
	return e, NewChainUsecase(repository.NewStore(e.pool), 15*time.Minute, "https://testnet.snowtrace.io")
}

func (e *contractEnv) chainOf(subjectType string, id uuid.UUID) []entity.ChainEvent {
	e.t.Helper()
	rows, err := e.pool.Query(context.Background(), `SELECT id, subject_type, subject_id, seq, kind, source_key, payload_hash,
		prev_hash, event_hash, created_at FROM job.chain_events WHERE subject_type = $1 AND subject_id = $2 ORDER BY seq`, subjectType, id)
	if err != nil {
		e.t.Fatal(err)
	}
	defer rows.Close()
	var out []entity.ChainEvent
	for rows.Next() {
		var c entity.ChainEvent
		if err := rows.Scan(&c.ID, &c.SubjectType, &c.SubjectID, &c.Seq, &c.Kind, &c.SourceKey, &c.PayloadHash, &c.PrevHash,
			&c.EventHash, &c.CreatedAt); err != nil {
			e.t.Fatal(err)
		}
		out = append(out, c)
	}
	return out
}

func kinds(evs []entity.ChainEvent) []string {
	out := make([]string, len(evs))
	for i, e := range evs {
		out[i] = e.Kind
	}
	return out
}

// run repeats rounds until one requests nothing: the shared test database carries the evidence of every
// earlier run, more than one round's limits.
func (e *contractEnv) run(ch *ChainUsecase) {
	e.t.Helper()
	for i := 0; i < 50; i++ {
		n, err := ch.Run(context.Background())
		if err != nil {
			e.t.Fatalf("ChainUsecase.Run: %v", err)
		}
		if n == 0 {
			return
		}
	}
	e.t.Fatal("ChainUsecase.Run still batching after 50 rounds")
}

func TestChainRun_BuildsPerSubjectChainsInOrder_Idempotent(t *testing.T) {
	e, ch := newChainEnv(t)
	ctx := context.Background()
	_, f, jobID, cv := e.hired(templateInput("general-v2"))
	if _, err := e.jobs.Get(ctx, &f, jobID); err != nil { // one view_details by the hired freelancer
		t.Fatal(err)
	}
	e.run(ch)
	contract := e.chainOf(subjectContract, cv.Contract.ID)
	if i := VerifyChainEvents(contract); i != -1 || len(contract) == 0 {
		t.Fatalf("contract chain broken at %d (%d events)", i, len(contract))
	}
	got := strings.Join(kinds(contract), ",")
	for _, want := range []string{kindContractVersion, kindContractSignature, kindContractStatus} {
		if !strings.Contains(got, want) {
			t.Fatalf("contract chain kinds %s lack %s", got, want)
		}
	}
	if n := strings.Count(got, kindContractSignature); n != 2 {
		t.Fatalf("contract chain has %d signatures, want 2: %s", n, got)
	}
	job := e.chainOf(subjectJob, jobID)
	if i := VerifyChainEvents(job); i != -1 {
		t.Fatalf("job chain broken at %d", i)
	}
	jk := strings.Join(kinds(job), ",")
	if !strings.HasPrefix(jk, kindNDAVersion) || !strings.Contains(jk, kindNDAAccepted) || !strings.Contains(jk, kindAccess) {
		t.Fatalf("job chain kinds = %s", jk)
	}
	for i := 1; i < len(contract); i++ {
		if contract[i].CreatedAt.Before(contract[i-1].CreatedAt) {
			t.Fatalf("contract chain out of time order at %d", i)
		}
	}
	e.run(ch)
	if again := e.chainOf(subjectContract, cv.Contract.ID); len(again) != len(contract) {
		t.Fatalf("second run added events: %d → %d", len(contract), len(again))
	}
}

// batchOf is the batch the subject's last event was anchored in.
func (e *contractEnv) batchOf(subjectType string, id uuid.UUID) (batchID uuid.UUID, root []byte, status string, attempts int) {
	e.t.Helper()
	err := e.pool.QueryRow(context.Background(), `SELECT b.id, b.merkle_root, b.status, b.attempts FROM job.chain_events c
		JOIN job.anchor_leaves l ON l.event_id = c.id JOIN job.anchor_batches b ON b.id = l.batch_id
		WHERE c.subject_type = $1 AND c.subject_id = $2 ORDER BY c.seq DESC LIMIT 1`, subjectType, id).
		Scan(&batchID, &root, &status, &attempts)
	if err != nil {
		e.t.Fatalf("batch of %s %s: %v", subjectType, id, err)
	}
	return batchID, root, status, attempts
}

func (e *contractEnv) anchorRequests(batchID uuid.UUID) int {
	e.t.Helper()
	var n int
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*) FROM job.outbox
		WHERE routing_key = 'anchor.requested' AND payload->>'batch_id' = $1`, batchID.String()).Scan(&n); err != nil {
		e.t.Fatal(err)
	}
	return n
}

func TestChainRun_BatchesAndEnqueuesAnchorRequested(t *testing.T) {
	e, ch := newChainEnv(t)
	_, _, _, cv := e.sent()
	e.run(ch)
	id, root, status, _ := e.batchOf(subjectContract, cv.Contract.ID)
	if status != "PENDING" || len(root) != 32 || e.anchorRequests(id) != 1 {
		t.Fatalf("batch %s status %s, %d requests", id, status, e.anchorRequests(id))
	}
	var raw string
	if err := e.pool.QueryRow(context.Background(), `SELECT payload::text FROM job.outbox WHERE routing_key = 'anchor.requested'
		AND payload->>'batch_id' = $1`, id.String()).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	var p map[string]any
	_ = json.Unmarshal([]byte(raw), &p)
	if p["merkle_root"] != "0x"+hex.EncodeToString(root) || p["leaf_count"] == nil || p["event_id"] == nil {
		t.Fatalf("anchor.requested = %s", raw)
	}
}

func TestChainRun_StaleBatchRerequested(t *testing.T) {
	e, ch := newChainEnv(t)
	_, _, _, cv := e.sent()
	e.run(ch)
	id, _, _, attempts := e.batchOf(subjectContract, cv.Contract.ID)
	// the oldest open batch in the shared test database, so it is among those retried this round
	if _, err := e.pool.Exec(context.Background(), `UPDATE job.anchor_batches SET requested_at = '2000-01-01' WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	if _, err := NewChainUsecase(repository.NewStore(e.pool), time.Millisecond, "").Run(context.Background()); err != nil {
		t.Fatal(err)
	}
	_, _, _, again := e.batchOf(subjectContract, cv.Contract.ID)
	if again != attempts+1 || e.anchorRequests(id) != 2 {
		t.Fatalf("stale batch: attempts %d → %d, %d requests", attempts, again, e.anchorRequests(id))
	}
}

func confirmed(batchID uuid.UUID, root []byte) []byte {
	return []byte(fmt.Sprintf(`{"batch_id":%q,"merkle_root":"0x%x","chain_id":43113,"tx_hash":"0x%064x","from":"0x23618E81E3F5CDF7F54C3D65F7FBC0ABF5B21E8F","block_number":12}`,
		batchID, root, 255))
}

func TestChainApplyConfirmed_WrongRootOrForeignBatch_Ignored(t *testing.T) {
	e, ch := newChainEnv(t)
	ctx := context.Background()
	_, _, _, cv := e.sent()
	e.run(ch)
	id, root, _, _ := e.batchOf(subjectContract, cv.Contract.ID)
	wrong := append([]byte{}, root...)
	wrong[0] ^= 1
	if err := ch.ApplyConfirmed(ctx, confirmed(id, wrong)); err != nil {
		t.Fatalf("wrong root: %v", err)
	}
	if err := ch.ApplyConfirmed(ctx, confirmed(uuid.New(), root)); err != nil {
		t.Fatalf("foreign batch: %v", err)
	}
	if _, _, status, _ := e.batchOf(subjectContract, cv.Contract.ID); status != "PENDING" {
		t.Fatalf("status after ignored confirmations = %s", status)
	}
	if err := ch.ApplyConfirmed(ctx, []byte(`{"batch_id":"x"}`)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("bad payload: %v, want ErrPermanent", err)
	}
	if err := ch.ApplyFailed(ctx, []byte(fmt.Sprintf(`{"batch_id":%q,"merkle_root":"0x%x","reason":"rpc down"}`, id, root))); err != nil {
		t.Fatal(err)
	}
	if _, _, status, _ := e.batchOf(subjectContract, cv.Contract.ID); status != "FAILED" {
		t.Fatalf("status after anchor.failed = %s", status)
	}
	if err := ch.ApplyConfirmed(ctx, confirmed(id, root)); err != nil {
		t.Fatal(err)
	}
	p, err := ch.ContractProof(ctx, cv.Contract.ID)
	if err != nil {
		t.Fatal(err)
	}
	last := p.Events[len(p.Events)-1]
	if last.Anchor == nil || last.Anchor.Status != "ANCHORED" || last.Anchor.ChainID != 43113 ||
		!strings.HasSuffix(last.Anchor.ExplorerURL, last.Anchor.TxHash) || p.Scheme == "" {
		t.Fatalf("proof after confirmation = %+v", last.Anchor)
	}
	h, _ := hex.DecodeString(last.EventHash)
	rootGot, _ := hex.DecodeString(last.Anchor.MerkleRoot)
	steps := make([]ProofStep, len(last.Anchor.Proof))
	for i, n := range last.Anchor.Proof {
		b, _ := hex.DecodeString(n.Hash)
		steps[i] = ProofStep{Hash: b, Left: n.Side == "left"}
	}
	if !VerifyMerkle(h, steps, rootGot) {
		t.Fatal("the proof's Merkle path does not reach the root")
	}
}

func TestContractProof_NoAccountIDsOrPII(t *testing.T) {
	e, ch := newChainEnv(t)
	ctx := context.Background()
	c, f, _, cv := e.ready(validInput(tagOf()))
	e.run(ch)
	p, err := ch.ContractProof(ctx, cv.Contract.ID)
	if err != nil || len(p.Events) == 0 {
		t.Fatalf("proof: %+v, %v", p, err)
	}
	raw, _ := json.Marshal(p)
	for _, secret := range []string{c.AccountID.String(), f.AccountID.String(), clientParty.LegalName, freelancerParty.Address, "test-agent"} {
		if strings.Contains(string(raw), secret) {
			t.Fatalf("proof leaks %q: %s", secret, raw)
		}
	}
	if _, err := ch.ContractProof(ctx, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown contract: %v", err)
	}
}

func TestJobProof_OwnerModeratorOnly(t *testing.T) {
	e, ch := newChainEnv(t)
	ctx := context.Background()
	c, f, jobID, _ := e.applied(templateInput("general-v2"))
	e.run(ch)
	if p, err := ch.JobProof(ctx, c, jobID); err != nil || len(p.Events) == 0 {
		t.Fatalf("owner: %+v, %v", p, err)
	}
	if _, err := ch.JobProof(ctx, modViewer(), jobID); err != nil {
		t.Fatalf("moderator: %v", err)
	}
	if _, err := ch.JobProof(ctx, f, jobID); !errors.Is(err, ErrNotFound) {
		t.Fatalf("freelancer: %v", err)
	}
}
