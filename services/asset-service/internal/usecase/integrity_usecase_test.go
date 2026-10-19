package usecase

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/crypto"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/queue"
)

// sealed runs a real bundle through upload → PASS → finalize and returns its id.
func (p *pipeline) sealed(t *testing.T) uuid.UUID {
	t.Helper()
	id, err := p.upload(t, uuid.New(), bundle(t), nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := p.status.ApplyDetection(context.Background(), detection(t, id, "PASS")); err != nil {
		t.Fatal(err)
	}
	if err := p.worker.Finalize(context.Background(), job(id)); err != nil || p.repo.byID[id].OriginalKey == "" {
		t.Fatalf("seal: %v", err)
	}
	return id
}

func (p *pipeline) check(t *testing.T, id uuid.UUID) (IntegrityChecked, error) {
	t.Helper()
	before := len(p.repo.outbox)
	body, _ := json.Marshal(map[string]string{"event_id": uuid.NewString(), "case_id": uuid.NewString(), "asset_id": id.String()})
	err := p.worker.CheckIntegrity(context.Background(), body)
	var res IntegrityChecked
	if len(p.repo.outbox) == before+1 {
		e := p.repo.outbox[before]
		if e.RoutingKey != TopicIntegrityChecked {
			t.Fatalf("routing key %s", e.RoutingKey)
		}
		b, _ := json.Marshal(e.Payload)
		_ = json.Unmarshal(b, &res)
	} else if err == nil {
		t.Fatal("no asset.integrity_checked published")
	}
	return res, err
}

// sealAs replaces an asset's original with plaintext sealed under a fresh DEK.
func (p *pipeline) sealAs(t *testing.T, id uuid.UUID, plain []byte) {
	t.Helper()
	dek, _ := crypto.NewDEK()
	wrapped, _ := crypto.WrapDEK(testKEK, dek, id)
	var ct bytes.Buffer
	if err := crypto.Encrypt(&ct, bytes.NewReader(plain), dek, id); err != nil {
		t.Fatal(err)
	}
	a := p.repo.byID[id]
	p.store.objects["asset-originals/"+a.OriginalKey] = ct.Bytes()
	a.DEKEncrypted = wrapped
}

func TestCheckIntegrity_IntactOriginal_AllChecksPass(t *testing.T) {
	p := newPipeline(t)
	id := p.sealed(t)
	res, err := p.check(t, id)
	if err != nil || !res.Available || !res.DecryptOK || !res.ArchiveOK || !res.HashMatches || !res.ScanOK || res.Malware ||
		res.ActualHash != p.repo.byID[id].ContentHash {
		t.Fatalf("intact: %+v %v", res, err)
	}
}

// R1: the stored ciphertext was modified after sealing.
func TestCheckIntegrity_TamperedCiphertext_DecryptNotOK(t *testing.T) {
	p := newPipeline(t)
	id := p.sealed(t)
	key := "asset-originals/" + p.repo.byID[id].OriginalKey
	ct := append([]byte(nil), p.store.objects[key]...)
	ct[len(ct)/2] ^= 0xff
	p.store.objects[key] = ct
	res, err := p.check(t, id)
	if err != nil || !res.Available || res.DecryptOK || res.ArchiveOK || res.HashMatches {
		t.Fatalf("tampered: %+v %v", res, err)
	}
	p.store.objects[key] = ct[:len(ct)-100] // truncated is tampering too
	if res, err = p.check(t, id); err != nil || res.DecryptOK {
		t.Fatalf("truncated: %+v %v", res, err)
	}
}

// R2: the sealed original is not a readable archive.
func TestCheckIntegrity_CorruptArchive_ArchiveNotOK(t *testing.T) {
	p := newPipeline(t)
	id := p.sealed(t)
	p.sealAs(t, id, []byte("PK\x03\x04 this is not really a zip"))
	res, err := p.check(t, id)
	if err != nil || !res.DecryptOK || res.ArchiveOK || res.HashMatches || res.ActualHash != "" {
		t.Fatalf("corrupt: %+v %v", res, err)
	}
}

// R1: a valid archive, but not the one verified at listing.
func TestCheckIntegrity_OtherArchive_HashMismatch(t *testing.T) {
	p := newPipeline(t)
	id := p.sealed(t)
	p.sealAs(t, id, makeZip(t, [][2]string{{"README.md", "# Something else"}}, time.Time{}))
	res, err := p.check(t, id)
	if err != nil || !res.DecryptOK || !res.ArchiveOK || res.HashMatches || res.ActualHash == res.ExpectedHash {
		t.Fatalf("other archive: %+v %v", res, err)
	}
}

// R3: today's signatures flag the delivered file.
func TestCheckIntegrity_MalwareOnRescan(t *testing.T) {
	p := newPipeline(t)
	id := p.sealed(t)
	p.scanner.res = filescan.Result{Infected: true, Signature: "Win.Test.EICAR_HDB-1"}
	res, err := p.check(t, id)
	if err != nil || !res.ScanOK || !res.Malware || res.Signature != "Win.Test.EICAR_HDB-1" {
		t.Fatalf("malware: %+v %v", res, err)
	}
}

// A heuristic match (encrypted archive, macros, limits) is not scanner-confirmed
// malware, so it must never feed M06 rule R1/R3; the signature is kept for staff.
func TestCheckIntegrity_HeuristicOnRescan_NotMalware(t *testing.T) {
	p := newPipeline(t)
	id := p.sealed(t)
	p.scanner.res = filescan.Result{Infected: true, Signature: "Heuristics.Encrypted.Zip"}
	res, err := p.check(t, id)
	if err != nil || !res.ScanOK || res.Malware || res.Signature != "Heuristics.Encrypted.Zip" {
		t.Fatalf("heuristic: %+v %v", res, err)
	}
}

// Infrastructure trouble is never a finding: nothing is published, the message is retried.
func TestCheckIntegrity_InfraOrKeyTrouble_NoFinding(t *testing.T) {
	p := newPipeline(t)
	id := p.sealed(t)
	p.scanner.err, p.scanner.failures = errors.New("clamd down"), -1
	if _, err := p.check(t, id); err == nil {
		t.Fatal("scanner down must not publish a result")
	}
	p.scanner.err, p.scanner.failures = nil, 0
	p.worker.kek = bytes.Repeat([]byte{8}, 32)
	if _, err := p.check(t, id); err == nil || errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("wrong KEK must be retried, not reported: %v", err)
	}
}

func TestCheckIntegrity_UnknownOrUnsealed_NotAvailable(t *testing.T) {
	p := newPipeline(t)
	if res, err := p.check(t, uuid.New()); err != nil || res.Available {
		t.Fatalf("unknown asset: %+v %v", res, err)
	}
	id, _ := p.upload(t, uuid.New(), bundle(t), nil) // DETECTING, not sealed yet
	if res, err := p.check(t, id); err != nil || res.Available {
		t.Fatalf("unsealed asset: %+v %v", res, err)
	}
	if err := p.worker.CheckIntegrity(context.Background(), []byte(`{"asset_id":"`+id.String()+`","case_id":"x"}`)); !errors.Is(err, queue.ErrPermanent) {
		t.Fatalf("bad case id: %v", err)
	}
}
