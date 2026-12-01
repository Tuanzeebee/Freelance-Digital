package usecase

import (
	"context"
	"encoding/json"
	"errors"
	"reflect"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
)

const refJSON = `"reference":{"name":"research-corpus","documents":15429,"contains_prova_assets":false}`

func TestSimilarityCheck_ZeroCompared_NotCovered(t *testing.T) {
	c := similarityCheck(json.RawMessage(`{"verdict":"NOT_COVERED","level":"","summary":{"files_scanned":0,"files_skipped":11,
		"coverage":{"status":"none","files_total":11,"files_compared":0,"skipped":{"not_source_ext":11},"languages":{},` + refJSON + `}}}`))
	if c.Status != entity.CheckNotCovered || c.Coverage != entity.CoverageNone {
		t.Fatalf("zero compared must be not_covered/none, got %s/%s", c.Status, c.Coverage)
	}
	if c.Checked["files"] != 0 || c.Checked["of_files"] != 11 || c.Skipped["not_source_ext"] != 11 || c.Legacy {
		t.Fatalf("counts lost: %+v", c)
	}
}

func TestSimilarityCheck_AllComparedNoMatch_PassedButPartial(t *testing.T) {
	c := similarityCheck(json.RawMessage(`{"verdict":"PASS","level":"very_low","summary":{"files_scanned":2,"files_skipped":0,"suspects":0,
		"coverage":{"status":"full","files_total":2,"files_compared":2,"skipped":{},"languages":{"go":2},` + refJSON + `}}}`))
	if c.Status != entity.CheckPassed {
		t.Fatalf("status %s", c.Status)
	}
	// The reference holds no Prova asset, so this check is never full (never green).
	if c.Coverage != entity.CoveragePartial || c.Reference["contains_prova_assets"] != false {
		t.Fatalf("coverage must be capped at partial: %+v", c)
	}
	if !contains(c.DoesNotProve, "originality") || !contains(c.DoesNotProve, "comparison_with_prova_assets") {
		t.Fatalf("does_not_prove: %v", c.DoesNotProve)
	}
}

func TestSimilarityCheck_Suspects_Attention(t *testing.T) {
	for _, report := range []string{
		`{"verdict":"REGISTER_FLAGGED","summary":{"suspects":1,"coverage":{"status":"full","files_total":2,"files_compared":2,` + refJSON + `}}}`,
		// flagged by the verdict alone: containment over many small matches
		`{"verdict":"PENDING_REVIEW","summary":{"suspects":0,"coverage":{"status":"full","files_total":2,"files_compared":2,` + refJSON + `}}}`,
	} {
		if c := similarityCheck(json.RawMessage(report)); c.Status != entity.CheckAttention {
			t.Errorf("want attention, got %s for %s", c.Status, report)
		}
	}
}

func TestSimilarityCheck_LegacyReport_DerivedAndMarked(t *testing.T) {
	c := similarityCheck(json.RawMessage(`{"verdict":"PASS","level":"safe","summary":{"files_scanned":0,"files_skipped":18,"suspects":0,"partial":false}}`))
	if !c.Legacy || c.Status != entity.CheckNotCovered || c.Coverage != entity.CoverageNone || c.Checked["of_files"] != 18 {
		t.Fatalf("legacy zero scan: %+v", c)
	}
	c = similarityCheck(json.RawMessage(`{"verdict":"PASS","level":"safe","summary":{"files_scanned":3,"files_skipped":1,"suspects":0}}`))
	if !c.Legacy || c.Status != entity.CheckPassed || c.Coverage != entity.CoveragePartial || c.Checked["files"] != 3 || c.Checked["of_files"] != 4 {
		t.Fatalf("legacy compared scan: %+v", c)
	}
}

// Whatever is missing or broken in a stored report, the answer is never "passed".
func TestSimilarityCheck_MissingData_NeverPassed(t *testing.T) {
	for _, report := range []string{
		``, `null`, `{}`, `[]`, `"PASS"`, `not json`,
		`{"verdict":"PASS"}`,
		`{"verdict":"PASS","level":"safe"}`,
		`{"verdict":"PASS","summary":null}`,
		`{"verdict":"PASS","summary":{}}`,
		`{"verdict":"PASS","summary":{"files_scanned":-1}}`,
		`{"verdict":"PASS","summary":{"files_scanned":"3"}}`,
		`{"verdict":"PASS","summary":{"files_scanned":5,"coverage":{}}}`, // coverage present but empty wins over the old counter
		`{"verdict":"PASS","summary":{"files_scanned":5,"coverage":{"status":"full"}}}`,
		`{"verdict":"PASS","summary":{"coverage":{"status":"full","files_compared":0}}}`,
		`{"verdict":"ERROR","error":"HTTPStatusError"}`,
		`{"verdict":"SOMETHING_NEW","summary":{"files_scanned":5}}`,
		`{"summary":{"files_scanned":5}}`,
	} {
		c := similarityCheck(json.RawMessage(report))
		if c.Status == entity.CheckPassed || c.Coverage == entity.CoverageFull {
			t.Errorf("report %q gave %s/%s", report, c.Status, c.Coverage)
		}
		if len(c.DoesNotProve) == 0 {
			t.Errorf("report %q lists nothing it does not prove", report)
		}
	}
}

func TestEffectiveVerdict_PassNeedsAComparison(t *testing.T) {
	cases := []struct{ verdict, report, want string }{
		{"PASS", `{"summary":{"coverage":{"files_compared":1}}}`, "PASS"},
		{"PASS", `{"summary":{"files_scanned":1}}`, "PASS"},
		{"PASS", `{"summary":{"files_scanned":0,"files_skipped":18}}`, "NOT_COVERED"},
		{"PASS", `{"summary":{"files_scanned":4,"coverage":{"files_compared":0}}}`, "NOT_COVERED"},
		{"PASS", `{"verdict":"PASS"}`, "NOT_COVERED"},
		{"PASS", ``, "NOT_COVERED"},
		{"PASS", `broken`, "NOT_COVERED"},
		{"REJECT", ``, "REJECT"},
		{"PENDING_REVIEW", `{}`, "PENDING_REVIEW"},
		{"NOT_COVERED", ``, "NOT_COVERED"},
		{"", ``, ""},
	}
	for _, c := range cases {
		if got := entity.EffectiveVerdict(c.verdict, json.RawMessage(c.report)); got != c.want {
			t.Errorf("EffectiveVerdict(%q, %q) = %q, want %q", c.verdict, c.report, got, c.want)
		}
	}
}

// processed is an asset that went through the upload pipeline (its history row says so).
func processed(repo *fakeAssetRepo, owner uuid.UUID) *entity.Asset {
	a := registered(repo, owner)
	a.ContentHash, a.FileCount, a.SizeBytes = strings.Repeat("a", 64), 11, 2048
	a.DetectionReport = json.RawMessage(`{"verdict":"PASS","level":"safe","summary":{"files_scanned":0,"files_skipped":11}}`)
	repo.history = append(repo.history, repository.Transition{ID: a.ID, To: entity.StatusDetecting, Cause: "worker"})
	return a
}

func checkByID(t *testing.T, v *entity.Verification, id string) entity.Check {
	t.Helper()
	for _, c := range v.Checks {
		if c.ID == id {
			return c
		}
	}
	t.Fatalf("check %q missing: a check without data must be shown as not_run, never hidden", id)
	return entity.Check{}
}

func TestVerification_Unlisted_StrangerGets404(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner, stranger := uuid.New(), uuid.New()
	a := processed(repo, owner)
	for _, viewer := range []*uuid.UUID{nil, &stranger} {
		if _, err := m.Verification(context.Background(), viewer, false, a.ID); !errors.Is(err, repository.ErrNotFound) {
			t.Fatalf("unlisted asset, want ErrNotFound, got %v", err)
		}
	}
	if _, err := m.Verification(context.Background(), &owner, false, a.ID); err != nil {
		t.Fatalf("owner: %v", err)
	}
	if _, err := m.Verification(context.Background(), &stranger, true, a.ID); err != nil {
		t.Fatalf("moderator: %v", err)
	}
	repo.byID[a.ID].SaleStatus = entity.SaleListed
	if _, err := m.Verification(context.Background(), nil, false, a.ID); err != nil {
		t.Fatalf("guest on a listed asset: %v", err)
	}
	if _, err := m.Verification(context.Background(), nil, true, uuid.New()); !errors.Is(err, repository.ErrNotFound) {
		t.Fatalf("unknown asset: %v", err)
	}
}

func TestVerification_AlwaysListsNotChecked(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	a := processed(repo, owner)
	v, err := m.Verification(context.Background(), &owner, false, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"build", "runtime_behaviour", "dependency_vulnerabilities", "dependency_licences", "secrets",
		"image_originality", "document_originality", "authorship"}
	if !reflect.DeepEqual(v.NotChecked, want) {
		t.Fatalf("not_checked = %v", v.NotChecked)
	}
	ids := []string{}
	for _, c := range v.Checks {
		ids = append(ids, c.ID)
		if len(c.DoesNotProve) == 0 {
			t.Errorf("check %s does not say what it does not prove", c.ID)
		}
	}
	if !reflect.DeepEqual(ids, []string{"integrity", "archive", "malware", "catalogue_bundle", "catalogue_files", "similarity_reference"}) {
		t.Fatalf("checks = %v", ids)
	}
	if v.EvidenceStatus != "unavailable" || v.ContentHash != a.ContentHash || v.FileCount != 11 {
		t.Fatalf("header: %+v", v)
	}
}

// Anything short of full coverage names what it left out, in the API itself and not
// only in the web page: an empty list next to "not_run" reads as "nothing was left out".
func TestVerification_WithoutFullCoverage_SaysWhatWasNotChecked(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	ran, bypassed := processed(repo, owner), registered(repo, owner)
	for _, id := range []uuid.UUID{ran.ID, bypassed.ID} {
		v, err := m.Verification(context.Background(), &owner, false, id)
		if err != nil {
			t.Fatal(err)
		}
		for _, c := range v.Checks {
			if c.Coverage != entity.CoverageFull && len(c.NotChecked) == 0 {
				t.Errorf("%s is %s/%s with an empty not_checked", c.ID, c.Status, c.Coverage)
			}
			if c.Coverage == entity.CoverageFull && len(c.NotChecked) != 0 {
				t.Errorf("%s has full coverage and not_checked %v", c.ID, c.NotChecked)
			}
		}
	}
}

// The staging listings: 11 unsupported files, stored as PASS/safe before this change.
func TestVerification_OldPassSafeListing_IsNotCovered(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	a := processed(repo, owner)
	v, err := m.Verification(context.Background(), &owner, false, a.ID)
	if err != nil {
		t.Fatal(err)
	}
	c := checkByID(t, v, "similarity_reference")
	if c.Status != entity.CheckNotCovered || c.Coverage != entity.CoverageNone || !c.Legacy {
		t.Fatalf("%+v", c)
	}
	if b, _ := json.Marshal(v); strings.Contains(string(b), `"safe"`) {
		t.Fatalf("the report must not say safe: %s", b)
	}
}

func TestVerification_PipelineFacts_ComeFromTheHistoryRow(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	a := processed(repo, owner)
	v, _ := m.Verification(context.Background(), &owner, false, a.ID)

	if c := checkByID(t, v, "archive"); c.Status != entity.CheckPassed || c.Coverage != entity.CoverageFull || c.PerformedAt == nil || !c.Legacy {
		t.Errorf("archive: %+v", c)
	}
	// The ClamAV signature version of an old scan was never stored, so it is not full coverage.
	if c := checkByID(t, v, "malware"); c.Status != entity.CheckPassed || c.Coverage != entity.CoveragePartial || !contains(c.NotChecked, "signature_version_not_recorded") {
		t.Errorf("malware: %+v", c)
	}
	if c := checkByID(t, v, "catalogue_bundle"); c.Status != entity.CheckPassed || c.Coverage != entity.CoverageFull {
		t.Errorf("catalogue_bundle: %+v", c)
	}
	// Nobody has re-hashed the sealed file yet: recording a hash is not checking it.
	if c := checkByID(t, v, "integrity"); c.Status != entity.CheckNotRun || c.Coverage != entity.CoverageNone {
		t.Errorf("integrity: %+v", c)
	}
	if c := checkByID(t, v, "catalogue_files"); c.Status != entity.CheckNotRun {
		t.Errorf("catalogue_files: %+v", c)
	}
}

// Demo originals and rows older than the pipeline have a content hash but never met ClamAV.
func TestVerification_BypassedPipeline_NothingPassed(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	a := processed(repo, owner)
	a.DetectionReport = nil
	for name, history := range map[string][]repository.Transition{
		"no history":          nil,
		"retried by the cron": {{ID: a.ID, To: entity.StatusDetecting, Cause: "cron"}},
		"another asset":       {{ID: uuid.New(), To: entity.StatusDetecting, Cause: "worker"}},
		"worker rejected it":  {{ID: a.ID, To: entity.StatusUploadFailed, Cause: "worker"}},
	} {
		repo.history = history
		v, err := m.Verification(context.Background(), &owner, false, a.ID)
		if err != nil {
			t.Fatal(err)
		}
		for _, c := range v.Checks {
			if c.Status != entity.CheckNotRun || c.Coverage != entity.CoverageNone {
				t.Errorf("%s: %s is %s/%s", name, c.ID, c.Status, c.Coverage)
			}
		}
	}
}

func TestVerification_HistoryWithoutContentHash_NothingPassed(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	a := processed(repo, owner)
	a.ContentHash, a.DetectionReport = "", nil
	v, _ := m.Verification(context.Background(), &owner, false, a.ID)
	for _, c := range v.Checks {
		if c.Status == entity.CheckPassed {
			t.Errorf("%s passed without a content hash", c.ID)
		}
	}
}

func TestVerification_HistoryLookupFails_IsAnErrorNotAPass(t *testing.T) {
	m, repo, _ := marketFixture(t)
	owner := uuid.New()
	a := processed(repo, owner)
	repo.historyErr = errors.New("db down")
	if v, err := m.Verification(context.Background(), &owner, false, a.ID); err == nil || v != nil {
		t.Fatalf("want an error, got %+v", v)
	}
}

func TestPublicAsset_DetectionLevelAbsent(t *testing.T) {
	a := &entity.Asset{ID: uuid.New(), DetectionLevel: "safe"}
	for name, v := range map[string]any{"public": a.Public(), "owner": a} {
		if b, _ := json.Marshal(v); strings.Contains(string(b), "detection_level") || strings.Contains(string(b), "safe") {
			t.Errorf("%s view still publishes the level: %s", name, b)
		}
	}
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}
