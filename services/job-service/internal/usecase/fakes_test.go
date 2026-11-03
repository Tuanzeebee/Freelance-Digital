package usecase

import (
	"bytes"
	"context"
	"io"
	"sync"
	"time"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/storage"
)

// fakeBlob is an in-memory object store keyed "bucket/key" (copied from
// dispute-service). onGet, if set, runs at the start of every Get.
type fakeBlob struct {
	mu    sync.Mutex
	objs  map[string][]byte
	onGet func()
}

func (b *fakeBlob) PresignPut(_ context.Context, bucket, key string, _ time.Duration) (string, error) {
	return "https://minio.test/" + bucket + "/" + key + "?X-Amz-Signature=x", nil
}

func (b *fakeBlob) PresignGet(_ context.Context, bucket, key string, _ time.Duration) (string, error) {
	return "http://minio.internal/" + bucket + "/" + key + "?X-Amz-Signature=g", nil
}

func (b *fakeBlob) Get(_ context.Context, bucket, key string, max int64) ([]byte, error) {
	if b.onGet != nil {
		b.onGet()
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	d, ok := b.objs[bucket+"/"+key]
	if !ok {
		return nil, storage.ErrNotFound
	}
	if int64(len(d)) > max {
		d = d[:max+1]
	}
	return d, nil
}

func (b *fakeBlob) Put(_ context.Context, bucket, key string, data []byte) error {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.objs[bucket+"/"+key] = append([]byte(nil), data...)
	return nil
}

func (b *fakeBlob) Remove(ctx context.Context, bucket, key string) error {
	if err := ctx.Err(); err != nil {
		return err // like a real client: a cancelled request removes nothing
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	delete(b.objs, bucket+"/"+key)
	return nil
}

// fakeScanner flags anything containing "EICAR"; otherwise it returns res, or
// err to simulate a clamd outage (or filescan.ErrSizeLimit). calls counts scans.
// seq, if set, replaces res call by call (round robin); arrived/release, if
// set, make every Scan check in on arrived and wait for release to close.
type fakeScanner struct {
	mu               sync.Mutex
	res              filescan.Result
	err              error
	calls            int
	seq              []filescan.Result
	arrived, release chan struct{}
}

func (s *fakeScanner) Scan(_ context.Context, r io.Reader) (filescan.Result, error) {
	s.mu.Lock()
	s.calls++
	res, err, arrived, release := s.res, s.err, s.arrived, s.release
	if len(s.seq) > 0 {
		res = s.seq[(s.calls-1)%len(s.seq)]
	}
	s.mu.Unlock()
	if arrived != nil {
		arrived <- struct{}{}
		<-release
	}
	if err != nil {
		return filescan.Result{}, err
	}
	b, _ := io.ReadAll(r)
	if bytes.Contains(b, []byte("EICAR")) {
		return filescan.Result{Infected: true, Signature: "Eicar-Test-Signature"}, nil
	}
	return res, nil
}

func (s *fakeScanner) set(res filescan.Result, err error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.res, s.err = res, err
}

func (s *fakeScanner) count() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.calls
}
