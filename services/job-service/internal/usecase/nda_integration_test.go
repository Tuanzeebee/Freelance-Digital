package usecase

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/job-service/internal/repository"
)

// accessRows reads a job's access log straight from the store, newest first.
func (e *env) accessRows(jobID uuid.UUID) []entity.AccessEntry {
	e.t.Helper()
	rows, err := repository.NewStore(e.pool).AccessLog(context.Background(), jobID, "", nil, 100)
	if err != nil {
		e.t.Fatalf("AccessLog: %v", err)
	}
	return rows
}

// acceptance reads one acceptance row straight from the table (ip and user agent included).
func (e *env) acceptance(jobID, account uuid.UUID) (n int, ip, ua string, at time.Time) {
	e.t.Helper()
	if err := e.pool.QueryRow(context.Background(), `SELECT count(*), coalesce(max(host(ip)),''), coalesce(max(user_agent),''), coalesce(max(accepted_at), 'epoch')
		FROM job.nda_acceptances WHERE job_id = $1 AND account_id = $2`, jobID, account).Scan(&n, &ip, &ua, &at); err != nil {
		e.t.Fatal(err)
	}
	return n, ip, ua, at
}

// ndaHashOf is the hex hash a freelancer reads from NDA() and sends back to AcceptNDA().
func (e *env) ndaHashOf(jobID uuid.UUID) string { return hex.EncodeToString(e.stored(jobID).NDAHash) }

// failAccessLogFor makes every access_log insert of one account fail, which stands
// in for a database fault; the trigger and its function are dropped with the test.
func (e *env) failAccessLogFor(account uuid.UUID) {
	e.t.Helper()
	name := "test_fail_" + strings.ReplaceAll(account.String(), "-", "")
	for _, q := range []string{
		fmt.Sprintf(`CREATE FUNCTION job.%[1]s() RETURNS trigger AS $$ BEGIN
			IF NEW.account_id = '%[2]s' THEN RAISE EXCEPTION 'injected fault'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`, name, account),
		fmt.Sprintf(`CREATE TRIGGER %[1]s BEFORE INSERT ON job.access_log FOR EACH ROW EXECUTE FUNCTION job.%[1]s()`, name),
	} {
		if _, err := e.pool.Exec(context.Background(), q); err != nil {
			e.t.Fatal(err)
		}
	}
	e.t.Cleanup(func() {
		_, _ = e.pool.Exec(context.Background(), fmt.Sprintf(`DROP TRIGGER IF EXISTS %[1]s ON job.access_log; DROP FUNCTION IF EXISTS job.%[1]s()`, name))
	})
}

func validationField(t *testing.T, err error, field string) {
	t.Helper()
	var ve *ValidationError
	if !errors.Is(err, ErrValidation) || !errors.As(err, &ve) || ve.Fields[field] == "" {
		t.Fatalf("err = %v, want a ValidationError on %q", err, field)
	}
}

func TestJob_NDA_SignedInFreelancer_TextAndHash(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, f := clientViewer(), freelancerViewer()
	id := e.open(c, ndaInput(tagOf()))
	j := e.stored(id)
	wantText, _, err := RenderNDA(j)
	if err != nil {
		t.Fatal(err)
	}

	got, err := e.jobs.NDA(ctx, &f, id, 0)
	if err != nil {
		t.Fatal(err)
	}
	if got.Hash != hex.EncodeToString(j.NDAHash) || got.Template != "nda-v1" || got.Accepted || got.Text != wantText {
		t.Fatalf("terms = hash %s template %q accepted %v, want hash %x, nda-v1, false", got.Hash, got.Template, got.Accepted, j.NDAHash)
	}
	if !strings.Contains(got.Text, id.String()) {
		t.Fatalf("text does not name the job: %q", got.Text)
	}
	if sum := sha256.Sum256([]byte(got.Text)); hex.EncodeToString(sum[:]) != got.Hash {
		t.Fatal("hash is not the SHA-256 of the text shown")
	}

	// whoever may read the job may read the text; only a signature makes Accepted true
	if guest, err := e.jobs.NDA(ctx, nil, id, 0); err != nil || guest.Text != wantText || guest.Accepted {
		t.Fatalf("guest = %+v, %v", guest, err)
	}
	if _, err := e.jobs.AcceptNDA(ctx, f, id, got.Hash, "ua"); err != nil {
		t.Fatal(err)
	}
	if again, err := e.jobs.NDA(ctx, &f, id, 0); err != nil || !again.Accepted {
		t.Fatalf("after accepting = %+v, %v, want Accepted", again, err)
	}
	if other, err := e.jobs.NDA(ctx, ptr(freelancerViewer()), id, 0); err != nil || other.Accepted {
		t.Fatalf("another freelancer = %+v, %v, want not Accepted", other, err)
	}
}

func TestJob_NDA_OwnerDraft_Preview(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.draft(c, ndaInput(tagOf()))
	wantText, wantHash, err := RenderNDA(e.stored(id))
	if err != nil {
		t.Fatal(err)
	}

	got, err := e.jobs.NDA(ctx, &c, id, 0)
	if err != nil || got.Text != wantText || got.Hash != hex.EncodeToString(wantHash) || got.Accepted {
		t.Fatalf("owner preview = %+v, %v", got, err)
	}
	if !strings.Contains(got.Text, "5.000.000 đồng") {
		t.Fatalf("preview lacks the penalty from the current fields: %q", got.Text)
	}
	for name, v := range map[string]*Viewer{"guest": nil, "other freelancer": ptr(freelancerViewer()), "other client": ptr(clientViewer())} {
		if got, err := e.jobs.NDA(ctx, v, id, 0); !errors.Is(err, ErrNotFound) || got != nil {
			t.Errorf("%s on a draft = %+v, %v, want ErrNotFound", name, got, err)
		}
	}
}

func TestJob_NDA_PublicJob_ValidationError(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, f := clientViewer(), freelancerViewer()
	id := e.open(c, validInput(tagOf()))
	for name, v := range map[string]*Viewer{"freelancer": &f, "owner": &c, "guest": nil} {
		got, err := e.jobs.NDA(ctx, v, id, 0)
		if got != nil {
			t.Errorf("%s: got terms for a public job", name)
		}
		validationField(t, err, "visibility")
	}
	if _, err := e.jobs.NDA(ctx, &f, uuid.New(), 0); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown job err = %v, want ErrNotFound", err)
	}
}

func TestJob_AcceptNDA_Valid_CreatedThenIdempotent(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, f := clientViewer(), freelancerViewer()
	id := e.open(c, ndaInput(tagOf()))
	hash := e.ndaHashOf(id)
	t0 := time.Now().UTC().Truncate(time.Microsecond).Add(-time.Hour)
	f.IP = "203.0.113.7"

	e.jobs.now = func() time.Time { return t0 }
	first, err := e.jobs.AcceptNDA(ctx, f, id, hash, "Mozilla/5.0 test")
	if err != nil {
		t.Fatal(err)
	}
	if !first.AcceptedAt.Equal(t0) || first.JobID != id || first.AccountID != f.AccountID || hex.EncodeToString(first.NDAHash) != hash {
		t.Fatalf("first = %+v, want accepted at %s", first, t0)
	}

	e.jobs.now = func() time.Time { return t0.Add(time.Minute + time.Second) }
	f.IP = "198.51.100.9" // a second call from elsewhere must not rewrite the evidence
	second, err := e.jobs.AcceptNDA(ctx, f, id, strings.ToUpper(hash), "other agent")
	if err != nil {
		t.Fatal(err)
	}
	if !second.AcceptedAt.Equal(first.AcceptedAt) || second.IP != "203.0.113.7" || second.UserAgent != "Mozilla/5.0 test" {
		t.Fatalf("second = %+v, want the first row back", second)
	}

	n, ip, ua, at := e.acceptance(id, f.AccountID)
	if n != 1 || ip != "203.0.113.7" || ua != "Mozilla/5.0 test" || !at.Equal(t0) {
		t.Fatalf("db rows = %d ip %q ua %q at %s", n, ip, ua, at)
	}
	if terms, err := e.jobs.NDA(ctx, &f, id, 0); err != nil || !terms.Accepted {
		t.Fatalf("NDA after accepting = %+v, %v", terms, err)
	}
}

func TestJob_AcceptNDA_MalformedHash_ValidationError(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, f := clientViewer(), freelancerViewer()
	id := e.open(c, ndaInput(tagOf()))
	good := e.ndaHashOf(id)
	for name, bad := range map[string]string{
		"empty": "", "not hex": "xyz", "31 bytes": good[:62], "odd length": good[:63], "33 bytes": good + "00",
		"64 chars, one not hex": good[:63] + "g", "0x prefix": "0x" + good[:62], "spaces": " " + good,
	} {
		got, err := e.jobs.AcceptNDA(ctx, f, id, bad, "ua")
		if got != nil {
			t.Errorf("%s: accepted", name)
		}
		validationField(t, err, "nda_hash")
	}
	if n, _, _, _ := e.acceptance(id, f.AccountID); n != 0 {
		t.Fatalf("%d acceptance rows after malformed hashes, want 0", n)
	}
}

func TestJob_AcceptNDA_WrongHash_NDAChanged(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c, f := clientViewer(), freelancerViewer()
	id := e.open(c, ndaInput(tagOf()))
	for name, h := range map[string]string{"zeros": strings.Repeat("0", 64), "an older text": hex.EncodeToString(oldNDA())} {
		if got, err := e.jobs.AcceptNDA(ctx, f, id, h, "ua"); !errors.Is(err, ErrNDAChanged) || got != nil {
			t.Errorf("%s: %+v, %v, want ErrNDAChanged", name, got, err)
		}
	}
	if n, _, _, _ := e.acceptance(id, f.AccountID); n != 0 {
		t.Fatalf("%d acceptance rows after wrong hashes, want 0", n)
	}
}

func TestJob_AcceptNDA_Rules(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	owner := clientViewer()
	both := bothViewer()
	ndaJob := e.open(owner, ndaInput(tagOf()))
	ownJob := e.open(both, ndaInput(tagOf()))
	publicJob := e.open(owner, validInput(tagOf()))
	closedJob := e.open(owner, ndaInput(tagOf()))
	if _, err := e.jobs.Close(ctx, owner, closedJob, "hired"); err != nil {
		t.Fatal(err)
	}
	draftJob := e.draft(owner, ndaInput(tagOf()))
	zeros := strings.Repeat("0", 64)

	cases := []struct {
		name string
		v    Viewer
		job  uuid.UUID
		hash string
		want error
	}{
		{"owner with BOTH role", both, ownJob, e.ndaHashOf(ownJob), ErrOwnJob},
		{"CLIENT role", clientViewer(), ndaJob, e.ndaHashOf(ndaJob), ErrForbidden},
		{"public job", freelancerViewer(), publicJob, zeros, ErrValidation},
		{"closed job", freelancerViewer(), closedJob, e.ndaHashOf(closedJob), ErrNotFound},
		{"someone else's draft", freelancerViewer(), draftJob, zeros, ErrNotFound},
		{"unknown job", freelancerViewer(), uuid.New(), zeros, ErrNotFound},
		{"BOTH role on another's job", bothViewer(), ndaJob, e.ndaHashOf(ndaJob), nil},
	}
	for _, c := range cases {
		got, err := e.jobs.AcceptNDA(ctx, c.v, c.job, c.hash, "ua")
		switch {
		case c.want == nil && (err != nil || got == nil):
			t.Errorf("%s: %+v, %v, want accepted", c.name, got, err)
		case c.want != nil && (!errors.Is(err, c.want) || got != nil):
			t.Errorf("%s: %+v, %v, want %v", c.name, got, err, c.want)
		}
	}
	_, err := e.jobs.AcceptNDA(ctx, freelancerViewer(), publicJob, zeros, "ua")
	validationField(t, err, "visibility")
}

func TestJob_AcceptNDA_BadIPAndUserAgent_StoredSafely(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.open(c, ndaInput(tagOf()))
	hash := e.ndaHashOf(id)
	long := strings.Repeat("ế", 600) // multi-byte on purpose: the cut is in runes, not bytes

	for name, tc := range map[string]struct{ ip, ua, wantIP, wantUA string }{
		"not an address":    {"not-an-ip", "plain", "", "plain"},
		"address with zone": {"fe80::1%eth0", "plain", "fe80::1", "plain"},
		"too long":          {"2001:db8::1", long, "2001:db8::1", strings.Repeat("ế", 512)},
		"NUL and bad UTF-8": {"", "a\x00b\xffc\x1b", "", "abc"},
	} {
		f := freelancerViewer()
		f.IP = tc.ip
		if _, err := e.jobs.AcceptNDA(ctx, f, id, hash, tc.ua); err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		if n, ip, ua, _ := e.acceptance(id, f.AccountID); n != 1 || ip != tc.wantIP || ua != tc.wantUA {
			t.Errorf("%s: stored %d rows, ip %q, ua of %d runes, want ip %q and ua of %d runes", name, n, ip, len([]rune(ua)), tc.wantIP, len([]rune(tc.wantUA)))
		}
	}
}

func TestJob_Get_NDASigned_LogsViewOncePerHour(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.open(c, ndaInput(tagOf()))
	f := e.signed(id)
	f.IP = "203.0.113.7"
	t0 := time.Now().UTC().Truncate(time.Microsecond)

	e.jobs.now = func() time.Time { return t0 }
	for range 2 {
		if _, err := e.jobs.Get(ctx, &f, id); err != nil {
			t.Fatal(err)
		}
	}
	rows := e.accessRows(id)
	if len(rows) != 1 {
		t.Fatalf("%d log rows after two reads in the same hour, want 1", len(rows))
	}
	if r := rows[0]; r.Action != "view_details" || r.AccountID != f.AccountID || r.JobID != id || r.AttachmentID != nil ||
		r.IP != "203.0.113.7" || !r.At.Equal(t0) || len(r.ContentHash) != 0 {
		t.Fatalf("row = %+v", r)
	}

	e.jobs.now = func() time.Time { return t0.Add(61 * time.Minute) }
	if _, err := e.jobs.Get(ctx, &f, id); err != nil {
		t.Fatal(err)
	}
	if rows = e.accessRows(id); len(rows) != 2 {
		t.Fatalf("%d log rows after a read 61 minutes later, want 2", len(rows))
	}

	// another reader has a log of their own
	g := e.signed(id)
	if _, err := e.jobs.Get(ctx, &g, id); err != nil {
		t.Fatal(err)
	}
	if rows = e.accessRows(id); len(rows) != 3 {
		t.Fatalf("%d log rows after a second reader, want 3", len(rows))
	}
}

func TestJob_Get_BadViewerIP_ReadAndLoggedWithoutIP(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	id := e.open(clientViewer(), ndaInput(tagOf()))
	f := e.signed(id)
	f.IP = "999.1.1.1"
	if _, err := e.jobs.Get(ctx, &f, id); err != nil {
		t.Fatalf("Get with a bad IP = %v, want the job (and no 500)", err)
	}
	if rows := e.accessRows(id); len(rows) != 1 || rows[0].IP != "" {
		t.Fatalf("rows = %+v, want one without an IP", rows)
	}
}

func TestJob_Get_LogRules_OwnerAndPublicNotLogged(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	owner := clientViewer()
	ndaJob, publicJob := e.open(owner, ndaInput(tagOf())), e.open(owner, validInput(tagOf()))
	signed := e.signed(ndaJob)

	for name, tc := range map[string]struct {
		v    *Viewer
		job  uuid.UUID
		rows int
	}{
		"owner reads the nda job":       {&owner, ndaJob, 0},
		"freelancer reads a public job": {ptr(freelancerViewer()), publicJob, 0},
		"guest reads a public job":      {nil, publicJob, 0},
		"guest reads the nda summary":   {nil, ndaJob, 0},
		"unsigned reads the summary":    {ptr(freelancerViewer()), ndaJob, 0},
		"moderator reads the nda job":   {ptr(modViewer()), ndaJob, 1}, // Q5: everyone but the owner is logged
		"signed freelancer reads":       {&signed, ndaJob, 1},
	} {
		before := len(e.accessRows(tc.job))
		if _, err := e.jobs.Get(ctx, tc.v, tc.job); err != nil {
			t.Errorf("%s: %v", name, err)
			continue
		}
		if got := len(e.accessRows(tc.job)) - before; got != tc.rows {
			t.Errorf("%s: %d new log rows, want %d", name, got, tc.rows)
		}
	}
	if rows := e.accessRows(publicJob); len(rows) != 0 {
		t.Fatalf("a public job has %d log rows, want none", len(rows))
	}
}

func TestJob_Get_NDALogFails_ErrorAndNoData(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	id := e.open(clientViewer(), ndaInput(tagOf()))
	f := e.signed(id)
	e.failAccessLogFor(f.AccountID)

	got, err := e.jobs.Get(ctx, &f, id)
	if err == nil || got != nil || errors.Is(err, ErrNotFound) {
		t.Fatalf("Get = %+v, %v, want the log error and no job (fail closed, Q5)", got, err)
	}
	if rows := e.accessRows(id); len(rows) != 0 {
		t.Fatalf("%d rows, want none", len(rows))
	}
	// the owner is not logged, so a broken log does not lock the owner out
	if _, err := e.jobs.Get(ctx, ptr(Viewer{AccountID: e.stored(id).ClientID, Roles: []string{"CLIENT"}}), id); err != nil {
		t.Fatalf("owner Get = %v", err)
	}
}

func TestAttachment_Content_NDASigned_LogsDownload(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID, fileID := e.ndaJobWithUpload(c)
	f := e.signed(jobID)
	f.IP = "203.0.113.7"
	t0 := time.Now().UTC().Truncate(time.Microsecond)
	wantHash := sha256.Sum256(pngData)

	e.att.now = func() time.Time { return t0 }
	for range 2 { // no dedupe: every download is a row
		if _, _, err := e.att.Content(ctx, &f, jobID, fileID); err != nil {
			t.Fatal(err)
		}
	}
	rows := e.accessRows(jobID)
	if len(rows) != 2 {
		t.Fatalf("%d log rows after two downloads, want 2", len(rows))
	}
	for _, r := range rows {
		if r.Action != "download" || r.AttachmentID == nil || *r.AttachmentID != fileID || !bytes.Equal(r.ContentHash, wantHash[:]) ||
			r.AccountID != f.AccountID || r.IP != "203.0.113.7" || !r.At.Equal(t0) {
			t.Fatalf("row = %+v, want a download of %s with hash %x", r, fileID, wantHash)
		}
	}

	// the owner, an unsigned reader and a miss leave nothing behind; a moderator does (Q5)
	for _, v := range []*Viewer{&c, ptr(freelancerViewer()), nil} {
		_, _, _ = e.att.Content(ctx, v, jobID, fileID)
	}
	if _, _, err := e.att.Content(ctx, &f, jobID, uuid.New()); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown file err = %v", err)
	}
	if rows = e.accessRows(jobID); len(rows) != 2 {
		t.Fatalf("%d log rows after owner, unsigned and missing-file reads, want still 2", len(rows))
	}
	if _, _, err := e.att.Content(ctx, ptr(modViewer()), jobID, fileID); err != nil {
		t.Fatal(err)
	}
	if rows = e.accessRows(jobID); len(rows) != 3 {
		t.Fatalf("%d log rows after a moderator download, want 3", len(rows))
	}
}

func TestAttachment_Content_PublicJob_NotLogged(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID := e.draft(c, validInput(tagOf()))
	a := e.upload(c, jobID, "brief.png", pngData)
	if _, err := e.publish(ctx, c, jobID); err != nil {
		t.Fatal(err)
	}
	if _, _, err := e.att.Content(ctx, ptr(freelancerViewer()), jobID, a.ID); err != nil {
		t.Fatal(err)
	}
	if rows := e.accessRows(jobID); len(rows) != 0 {
		t.Fatalf("a public job's download left %d log rows, want none", len(rows))
	}
}

func TestAttachment_Content_NDALogFails_ErrorAndNoBytes(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	jobID, fileID := e.ndaJobWithUpload(clientViewer())
	f := e.signed(jobID)
	e.failAccessLogFor(f.AccountID)

	meta, data, err := e.att.Content(ctx, &f, jobID, fileID)
	if err == nil || meta != nil || data != nil || errors.Is(err, ErrNotFound) {
		t.Fatalf("Content = %+v, %d bytes, %v; want the log error and nothing (fail closed, Q5)", meta, len(data), err)
	}
}

func TestJob_AccessLog_OwnerAndModeratorOnly_NewestFirst(t *testing.T) {
	e, ctx := newAttEnv(t, attSettings()), context.Background()
	c := clientViewer()
	jobID, fileID := e.ndaJobWithUpload(c)
	f := e.signed(jobID)
	f.IP = "203.0.113.7"
	t0 := time.Now().UTC().Truncate(time.Microsecond).Add(-time.Hour)

	e.jobs.now = func() time.Time { return t0 }
	e.att.now = func() time.Time { return t0.Add(time.Minute) }
	if _, err := e.jobs.Get(ctx, &f, jobID); err != nil {
		t.Fatal(err)
	}
	if _, _, err := e.att.Content(ctx, &f, jobID, fileID); err != nil {
		t.Fatal(err)
	}

	for name, v := range map[string]Viewer{"freelancer who read": f, "other freelancer": freelancerViewer(), "other client": clientViewer()} {
		if got, err := e.jobs.AccessLog(ctx, v, jobID, "", ""); !errors.Is(err, ErrNotFound) || got != nil {
			t.Errorf("%s: %+v, %v, want ErrNotFound", name, got, err)
		}
	}
	if _, err := e.jobs.AccessLog(ctx, c, uuid.New(), "", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("unknown job err = %v, want ErrNotFound", err)
	}
	for name, v := range map[string]Viewer{"owner": c, "moderator": modViewer()} {
		page, err := e.jobs.AccessLog(ctx, v, jobID, "", "")
		if err != nil {
			t.Fatalf("%s: %v", name, err)
		}
		if len(page.Items) != 2 || page.NextCursor != "" || page.Items[0].Action != "download" || page.Items[1].Action != "view_details" {
			t.Fatalf("%s: items = %+v next %q, want the download first, then the view", name, page.Items, page.NextCursor)
		}
		if page.Items[0].AccountID != f.AccountID || page.Items[0].AttachmentID == nil || *page.Items[0].AttachmentID != fileID {
			t.Fatalf("%s: download entry = %+v", name, page.Items[0])
		}
	}

	// Q8: no IP, no hash and no user agent reach the client
	page, _ := e.jobs.AccessLog(ctx, c, jobID, "", "")
	raw, err := json.Marshal(page)
	if err != nil {
		t.Fatal(err)
	}
	for _, leak := range []string{"203.0.113.7", `"ip"`, "content_hash", "user_agent", "nda_hash"} {
		if strings.Contains(string(raw), leak) {
			t.Errorf("access-log JSON contains %q: %s", leak, raw)
		}
	}
}

func TestJob_AccessLog_Paging_CursorAndEmpty(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	c := clientViewer()
	id := e.open(c, ndaInput(tagOf()))
	store := repository.NewStore(e.pool)

	empty, err := e.jobs.AccessLog(ctx, c, id, "", "")
	if err != nil || empty.Items == nil || len(empty.Items) != 0 || empty.NextCursor != "" {
		t.Fatalf("empty log = %+v, %v, want an empty list (not null) and no cursor", empty, err)
	}

	base := time.Now().UTC().Truncate(time.Microsecond).Add(-time.Hour)
	for i := range 5 {
		at := base.Add(time.Duration(i/2) * time.Second) // pairs share an instant: the id breaks the tie
		err := store.LogAccess(ctx, &entity.AccessEntry{ID: uuid.New(), JobID: id, AccountID: uuid.New(), Action: "view_details", At: at}, 0)
		if err != nil {
			t.Fatal(err)
		}
	}
	var seen []uuid.UUID
	var sizes []int
	for cursor := ""; ; {
		page, err := e.jobs.accessLog(ctx, c, id, cursor, "", 2)
		if err != nil {
			t.Fatal(err)
		}
		sizes = append(sizes, len(page.Items))
		for _, it := range page.Items {
			seen = append(seen, it.ID)
		}
		if cursor = page.NextCursor; cursor == "" {
			break
		}
	}
	if fmt.Sprint(sizes) != "[2 2 1]" {
		t.Fatalf("page sizes = %v, want [2 2 1]", sizes)
	}
	all := e.accessRows(id)
	if len(all) != 5 {
		t.Fatalf("%d rows", len(all))
	}
	for i := range all {
		if seen[i] != all[i].ID {
			t.Fatalf("paged order differs from the log at %d: gaps or repeats", i)
		}
	}
	if page, err := e.jobs.AccessLog(ctx, c, id, "", ""); err != nil || len(page.Items) != 5 || page.NextCursor != "" {
		t.Fatalf("default page = %d items, next %q, %v; want all 5 on one page", len(page.Items), page.NextCursor, err)
	}
	_, err = e.jobs.AccessLog(ctx, c, id, "!!not-a-cursor", "")
	validationField(t, err, "cursor")
	if _, err := e.jobs.AccessLog(ctx, freelancerViewer(), id, "!!not-a-cursor", ""); !errors.Is(err, ErrNotFound) {
		t.Fatalf("outsider with a bad cursor = %v, want ErrNotFound first", err)
	}
}

func TestProposal_Submit_NDAUnsigned_NDARequired(t *testing.T) {
	e, p := newProposalEnv(t)
	ctx, c, f := context.Background(), clientViewer(), freelancerViewer()
	job := e.open(c, ndaInput(tagOf()))
	stale := freelancerViewer()
	e.sign(job, stale.AccountID, oldNDA())

	for name, v := range map[string]Viewer{"never signed": f, "signed an older text": stale} {
		if got, err := p.Submit(ctx, v, job, goodProposal()); !errors.Is(err, ErrNDARequired) || got != nil {
			t.Errorf("%s: %+v, %v, want ErrNDARequired", name, got, err)
		}
	}
	if n := e.applicants(c, job); n != 0 {
		t.Fatalf("applicants = %d after refused submits, want 0", n)
	}

	if _, err := e.jobs.AcceptNDA(ctx, f, job, e.ndaHashOf(job), "ua"); err != nil {
		t.Fatal(err)
	}
	got, err := p.Submit(ctx, f, job, goodProposal())
	if err != nil || got.Status != "submitted" {
		t.Fatalf("Submit after signing = %+v, %v", got, err)
	}
	if n := e.applicants(c, job); n != 1 {
		t.Fatalf("applicants = %d, want 1", n)
	}

	// the rules before the NDA check still win: the owner is ErrOwnJob, a closed job ErrInvalidState
	both := bothViewer()
	own := e.open(both, ndaInput(tagOf()))
	if _, err := p.Submit(ctx, both, own, goodProposal()); !errors.Is(err, ErrOwnJob) {
		t.Fatalf("own nda job err = %v, want ErrOwnJob", err)
	}
	closed := e.open(c, ndaInput(tagOf()))
	if _, err := e.jobs.Close(ctx, c, closed, "hired"); err != nil {
		t.Fatal(err)
	}
	if _, err := p.Submit(ctx, freelancerViewer(), closed, goodProposal()); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("closed nda job err = %v, want ErrInvalidState", err)
	}
}

func TestReadAccess_OpenNDAJobCancelledContext_ErrorAndNone(t *testing.T) {
	e := newEnv(t)
	id := e.open(clientViewer(), ndaInput(tagOf()))
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	got, err := readAccess(ctx, repository.NewStore(e.pool), e.stored(id), ptr(freelancerViewer()))
	if err == nil || got != AccessNone {
		t.Fatalf("readAccess = %d, %v; want AccessNone and the error", got, err)
	}
}

// flaggedNDA publishes an nda job whose description carries a contact link, so it
// lands in the moderation queue, and takes it out of the queue again when the test
// ends (an access log row cannot be deleted, so later runs should not log it again).
func (e *env) flaggedNDA(owner Viewer) uuid.UUID {
	e.t.Helper()
	in := ndaInput(tagOf())
	in.Description += " t.me/x"
	id := e.open(owner, in)
	e.t.Cleanup(func() {
		_, _ = e.pool.Exec(context.Background(), `UPDATE job.jobs SET status = 'closed' WHERE id = $1`, id)
	})
	return id
}

func TestJob_ListFlagged_NDAJob_LoggedForModerator(t *testing.T) {
	e := newEnv(t)
	c, m := clientViewer(), modViewer()
	m.IP = "203.0.113.9"
	ndaJob := e.flaggedNDA(c)
	pub := validInput(tagOf())
	pub.Description += " t.me/x"
	publicJob := e.open(c, pub)
	// a moderator who owns an nda job reads it as its owner, which is not logged (Q5)
	own := Viewer{AccountID: uuid.New(), Roles: []string{"CLIENT", "MODERATOR"}}
	ownJob := e.flaggedNDA(own)

	t0 := time.Now().UTC().Truncate(time.Microsecond)
	e.jobs.now = func() time.Time { return t0 }
	var item *JobView
	for _, it := range e.flaggedQueue(m) {
		if it.Job.ID == ndaJob {
			item = &it
		}
	}
	if item == nil {
		t.Fatal("the flagged nda job is not in the queue")
	}
	if item.Access != viewFull || item.Job.Description == "" {
		t.Fatalf("queue item = access %q, description %q: the moderator must get the full job", item.Access, item.Job.Description)
	}
	rows := e.accessRows(ndaJob)
	if len(rows) != 1 {
		t.Fatalf("%d log rows after the moderator read the queue, want 1", len(rows))
	}
	if r := rows[0]; r.Action != "view_details" || r.AccountID != m.AccountID || r.JobID != ndaJob || r.AttachmentID != nil ||
		r.IP != "203.0.113.9" || !r.At.Equal(t0) {
		t.Fatalf("row = %+v", r)
	}
	if n := len(e.accessRows(publicJob)); n != 0 {
		t.Fatalf("a flagged public job has %d log rows, want none", n)
	}

	e.flaggedQueue(m) // same hour: no new row
	if n := len(e.accessRows(ndaJob)); n != 1 {
		t.Fatalf("%d log rows after a second read within the hour, want 1", n)
	}
	e.jobs.now = func() time.Time { return t0.Add(61 * time.Minute) }
	e.flaggedQueue(m)
	if n := len(e.accessRows(ndaJob)); n != 2 {
		t.Fatalf("%d log rows after a read 61 minutes later, want 2", n)
	}

	inQueue := false
	for _, it := range e.flaggedQueue(own) {
		inQueue = inQueue || it.Job.ID == ownJob
	}
	if !inQueue {
		t.Fatal("the moderator's own flagged nda job is not in the queue, so \"no row\" below would prove nothing")
	}
	for _, r := range e.accessRows(ownJob) {
		if r.AccountID == own.AccountID {
			t.Fatalf("the moderator who owns the job was logged reading it: %+v", r)
		}
	}
}

func TestJob_ListFlagged_NDALogFails_ErrorAndNoPage(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	ndaJob := e.flaggedNDA(clientViewer())
	m := modViewer()
	e.failAccessLogFor(m.AccountID)

	// the queue is oldest first and may hold more than one page, so walk it until the nda job's page
	for cursor := ""; ; {
		page, err := e.jobs.ListFlagged(ctx, m, cursor)
		if err != nil {
			if page != nil || errors.Is(err, ErrNotFound) || errors.Is(err, ErrForbidden) {
				t.Fatalf("ListFlagged = %+v, %v, want the log error and no page (fail closed, Q5)", page, err)
			}
			break
		}
		if cursor = page.NextCursor; cursor == "" {
			t.Fatal("ListFlagged returned every page although the access log cannot be written")
		}
	}
	if rows := e.accessRows(ndaJob); len(rows) != 0 {
		t.Fatalf("%d rows, want none", len(rows))
	}
}

func TestJob_ModeratorClose_NDAJob_LoggedOnce(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	owner, m := clientViewer(), modViewer()
	m.IP = "203.0.113.9"
	ndaJob, draftJob := e.open(owner, ndaInput(tagOf())), e.draft(owner, ndaInput(tagOf()))
	ownJob, publicJob := e.open(owner, ndaInput(tagOf())), e.open(owner, validInput(tagOf()))

	t0 := time.Now().UTC().Truncate(time.Microsecond)
	e.jobs.now = func() time.Time { return t0 }
	closed, err := e.jobs.Close(ctx, m, ndaJob, "violates the rules")
	if err != nil || closed.Status != statusClosed {
		t.Fatalf("Close = %+v, %v", closed, err)
	}
	rows := e.accessRows(ndaJob)
	if len(rows) != 1 {
		t.Fatalf("%d log rows after the moderator closed an nda job, want 1 (Q5: the response carries the details)", len(rows))
	}
	if r := rows[0]; r.Action != "view_details" || r.AccountID != m.AccountID || r.JobID != ndaJob || r.AttachmentID != nil ||
		r.IP != "203.0.113.9" || !r.At.Equal(t0) {
		t.Fatalf("row = %+v", r)
	}

	// closing a closed job returns it unchanged, still a read of the details: logged, deduped to one an hour
	e.jobs.now = func() time.Time { return t0.Add(10 * time.Minute) }
	if again, err := e.jobs.Close(ctx, m, ndaJob, "again"); err != nil || again.Status != statusClosed || again.CloseReason != closed.CloseReason {
		t.Fatalf("second Close = %+v, %v, want the job unchanged", again, err)
	}
	if n := len(e.accessRows(ndaJob)); n != 1 {
		t.Fatalf("%d log rows after a second close within the hour, want 1", n)
	}
	e.jobs.now = func() time.Time { return t0.Add(61 * time.Minute) }
	if _, err := e.jobs.Close(ctx, m, ndaJob, "again"); err != nil {
		t.Fatal(err)
	}
	if n := len(e.accessRows(ndaJob)); n != 2 {
		t.Fatalf("%d log rows after a close 61 minutes later, want 2", n)
	}

	// a draft is read like any other nda job
	e.jobs.now = func() time.Time { return t0 }
	if _, err := e.jobs.Close(ctx, m, draftJob, "violates the rules"); err != nil {
		t.Fatal(err)
	}
	if n := len(e.accessRows(draftJob)); n != 1 {
		t.Fatalf("%d log rows after the moderator closed a draft nda job, want 1", n)
	}

	// no row: the owner closing their own job, and a public job
	if _, err := e.jobs.Close(ctx, owner, ownJob, "done"); err != nil {
		t.Fatal(err)
	}
	if _, err := e.jobs.Close(ctx, m, publicJob, "violates the rules"); err != nil {
		t.Fatal(err)
	}
	if n := len(e.accessRows(ownJob)); n != 0 {
		t.Fatalf("the owner closing their own nda job left %d log rows, want none", n)
	}
	if n := len(e.accessRows(publicJob)); n != 0 {
		t.Fatalf("a moderator closing a public job left %d log rows, want none", n)
	}
}

func TestJob_ModeratorClose_NDALogFails_ErrorAndJobStaysOpen(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	id := e.open(clientViewer(), ndaInput(tagOf()))
	m := modViewer()
	e.failAccessLogFor(m.AccountID)

	got, err := e.jobs.Close(ctx, m, id, "violates the rules")
	if err == nil || got != nil || errors.Is(err, ErrNotFound) || errors.Is(err, ErrForbidden) {
		t.Fatalf("Close = %+v, %v, want the log error and no job (fail closed, Q5)", got, err)
	}
	if j := e.stored(id); j.Status != statusOpen || j.ClosedAt != nil {
		t.Fatalf("job = status %q, closed_at %v: the close must roll back with the log write", j.Status, j.ClosedAt)
	}
	if n := len(e.accessRows(id)); n != 0 {
		t.Fatalf("%d log rows, want none", n)
	}
}

func TestJob_NDA_StoredHashDrifted_InternalErrorNotServed(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	id := e.open(clientViewer(), ndaInput(tagOf()))
	f := e.signed(id)
	if _, err := e.jobs.NDA(ctx, &f, id, 0); err != nil {
		t.Fatalf("NDA before the drift = %v", err)
	}

	// the stored hash no longer matches what the template renders (a template edit, say)
	if _, err := e.pool.Exec(ctx, `UPDATE job.jobs SET nda_hash = decode(repeat('ab', 32), 'hex') WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	got, err := e.jobs.NDA(ctx, &f, id, 0)
	if err == nil || got != nil {
		t.Fatalf("NDA = %+v, %v, want an error and no terms: nobody can sign text that does not match the stored hash", got, err)
	}
	for _, sentinel := range []error{ErrNDAChanged, ErrNotFound, ErrValidation, ErrForbidden} {
		if errors.Is(err, sentinel) {
			t.Fatalf("err = %v matches %v: it must be an internal error (500, logged), not a client error", err, sentinel)
		}
	}
	if !strings.Contains(err.Error(), id.String()) {
		t.Errorf("err = %v, want the job id for the log line", err)
	}
}

// ADR-014 changed this P0 test: the published NDA is the frozen version row, so the
// template code (and the text) come from that row, and a change to the job's own
// nda_template column does not change what is served or signed.
func TestJob_NDA_TemplateFromVersionRow_NotFromJobColumn(t *testing.T) {
	e, ctx := newEnv(t), context.Background()
	id := e.open(clientViewer(), ndaInput(tagOf()))
	f := freelancerViewer()
	before, err := e.jobs.NDA(ctx, &f, id, 0)
	if err != nil || before.Template != ndaTemplateV1 || before.Version != 1 {
		t.Fatalf("NDA = %+v, %v, want nda-v1 version 1", before, err)
	}
	if _, err := e.pool.Exec(ctx, `UPDATE job.jobs SET nda_template = 'nda-v9' WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	after, err := e.jobs.NDA(ctx, &f, id, 0)
	if err != nil || after.Template != ndaTemplateV1 || after.Text != before.Text || after.Hash != before.Hash {
		t.Fatalf("NDA after the column change = %+v, %v, want the version row unchanged", after, err)
	}
}
