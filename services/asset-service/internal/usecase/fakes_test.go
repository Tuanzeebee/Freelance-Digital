package usecase

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/netip"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"

	filescan "github.com/Tuanzeebee/Freelance-Digital/packages/go-filescan"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/entity"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/redisx"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/repository"
	"github.com/Tuanzeebee/Freelance-Digital/services/asset-service/internal/storage"
)

// fakeAssetRepo mirrors pgAssetRepository semantics: unique content hash,
// compare-and-set transitions, history and outbox written together.
type fakeAssetRepo struct {
	lastList   repository.ListQuery
	grants     map[uuid.UUID]repository.Grant // by order id
	revoked    map[uuid.UUID]bool             // by order id
	audits     []string
	traffic    map[string]repository.DailyTraffic // asset|day
	byID       map[uuid.UUID]*entity.Asset
	sessions   map[uuid.UUID]*repository.UploadSession
	history    []repository.Transition
	historyErr error
	outbox     []repository.OutboxEvent
	freezes    map[uuid.UUID]fakeFreeze    // by asset id
	removed    map[uuid.UUID]*entity.Asset // RemoveForViolation, for RestoreAfterAppeal
}

type fakeFreeze struct {
	caseID    uuid.UUID
	wasListed bool
}

func newFakeAssetRepo() *fakeAssetRepo {
	return &fakeAssetRepo{byID: map[uuid.UUID]*entity.Asset{}, sessions: map[uuid.UUID]*repository.UploadSession{},
		grants: map[uuid.UUID]repository.Grant{}, traffic: map[string]repository.DailyTraffic{}}
}

func (f *fakeAssetRepo) Create(_ context.Context, a *entity.Asset, cause string, events ...repository.OutboxEvent) error {
	for _, e := range f.byID {
		if a.ContentHash != "" && e.ContentHash == a.ContentHash {
			return errors.New("unique violation: content_hash")
		}
	}
	if a.CreatedAt.IsZero() {
		a.CreatedAt = time.Now().UTC()
	}
	cp := *a
	f.byID[a.ID] = &cp
	f.history = append(f.history, repository.Transition{ID: a.ID, To: a.Status, Cause: cause})
	f.outbox = append(f.outbox, events...)
	return nil
}

func (f *fakeAssetRepo) GetByID(_ context.Context, id uuid.UUID) (*entity.Asset, error) {
	if a, ok := f.byID[id]; ok {
		cp := *a
		return &cp, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeAssetRepo) GetByContentHash(_ context.Context, hash string) (*entity.Asset, error) {
	for _, a := range f.byID {
		if a.ContentHash == hash {
			cp := *a
			return &cp, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeAssetRepo) Transition(_ context.Context, t repository.Transition) error {
	a, ok := f.byID[t.ID]
	if !ok || a.Status != t.From {
		return repository.ErrStaleState
	}
	if t.ContentHash != nil {
		for _, e := range f.byID {
			if e.ID != a.ID && e.ContentHash == *t.ContentHash {
				return repository.ErrDuplicateHash
			}
		}
		a.ContentHash = *t.ContentHash
	}
	if t.SizeBytes != nil {
		a.SizeBytes = *t.SizeBytes
	}
	if t.FileCount != nil {
		a.FileCount = *t.FileCount
	}
	if t.Preview != nil {
		a.Preview = t.Preview
	}
	a.Status = t.To
	if t.DetectionVerdict != nil {
		a.DetectionVerdict = *t.DetectionVerdict
	}
	if t.DetectionLevel != nil {
		a.DetectionLevel = *t.DetectionLevel
	}
	if t.DetectionReport != nil {
		a.DetectionReport = t.DetectionReport
	}
	if t.TxHash != nil {
		a.TxHash = *t.TxHash
	}
	if t.OnchainAssetID != nil {
		a.OnchainAssetID = *t.OnchainAssetID
	}
	if t.StatusReason != nil {
		a.StatusReason = *t.StatusReason
	}
	f.history = append(f.history, t)
	f.outbox = append(f.outbox, t.Events...)
	return nil
}

func (f *fakeAssetRepo) LastTransitionAt(_ context.Context, id uuid.UUID, to, cause string) (*time.Time, error) {
	if f.historyErr != nil {
		return nil, f.historyErr
	}
	for _, h := range f.history {
		if h.ID == id && h.To == to && h.Cause == cause {
			at := time.Date(2026, 11, 13, 0, 0, 0, 0, time.UTC)
			return &at, nil
		}
	}
	return nil, nil
}

func (f *fakeAssetRepo) status(id uuid.UUID) string { return f.byID[id].Status }

func (f *fakeAssetRepo) CreateDraft(ctx context.Context, a *entity.Asset, s repository.UploadSession) error {
	a.Status = entity.StatusDraft
	if err := f.Create(ctx, a, "user"); err != nil {
		return err
	}
	s.AssetID = a.ID
	f.sessions[a.ID] = &s
	return nil
}

func (f *fakeAssetRepo) GetUploadSession(_ context.Context, id uuid.UUID) (*repository.UploadSession, error) {
	if s, ok := f.sessions[id]; ok {
		cp := *s
		return &cp, nil
	}
	return nil, repository.ErrNotFound
}

func (f *fakeAssetRepo) CompleteUploadSession(_ context.Context, id uuid.UUID) error {
	now := time.Now()
	f.sessions[id].CompletedAt = &now
	return nil
}

func (f *fakeAssetRepo) SetStagingKey(_ context.Context, id uuid.UUID, key string) error {
	f.byID[id].StagingKey = key
	return nil
}

func (f *fakeAssetRepo) CategoryExists(_ context.Context, slug string) (bool, error) {
	return slug == "web-template", nil
}

func (f *fakeAssetRepo) Seal(_ context.Context, id uuid.UUID, key string, dek []byte) (bool, error) {
	a := f.byID[id]
	if a.OriginalKey != "" {
		return false, nil
	}
	a.OriginalKey, a.DEKEncrypted, a.StagingKey = key, dek, ""
	return true, nil
}

func (f *fakeAssetRepo) ClearStagingKey(_ context.Context, id uuid.UUID) error {
	f.byID[id].StagingKey = ""
	return nil
}

func (f *fakeAssetRepo) SoftDelete(_ context.Context, id, owner uuid.UUID) error {
	a, ok := f.byID[id]
	if !ok || a.OwnerID != owner || a.Status == entity.StatusRegistering || a.Status == entity.StatusRegistered {
		return repository.ErrNotFound
	}
	delete(f.byID, id)
	return nil
}

func (f *fakeAssetRepo) ListStale(_ context.Context, status string, olderThan time.Time, _ int32) ([]*entity.Asset, error) {
	var out []*entity.Asset
	for _, a := range f.byID {
		if a.Status == status && a.UpdatedAt.Before(olderThan) {
			cp := *a
			out = append(out, &cp)
		}
	}
	return out, nil
}

// fakeStore is an in-memory ObjectStore; multipart uploads complete into
// whatever bytes the test put under pending[key].
type fakeStore struct {
	objects map[string][]byte // bucket/key
	pending map[string][]byte // key → bytes the "client" uploaded
	aborted []string
	err     error // returned by Size/Open when set (infra failure)
	opens   int   // Open calls
}

func newFakeStore() *fakeStore {
	return &fakeStore{objects: map[string][]byte{}, pending: map[string][]byte{}}
}

func (f *fakeStore) StartMultipart(context.Context, string, string) (string, error) {
	return "upload-1", nil
}
func (f *fakeStore) PresignParts(_ context.Context, _, key, _ string, parts int, _ time.Duration) ([]string, error) {
	urls := make([]string, parts)
	for i := range urls {
		urls[i] = fmt.Sprintf("https://minio/%s?part=%d", key, i+1)
	}
	return urls, nil
}
func (f *fakeStore) CompleteMultipart(_ context.Context, bucket, key, _ string, _ []storage.Part) error {
	data, ok := f.pending[key]
	if !ok {
		return storage.ErrInvalidParts
	}
	f.objects[bucket+"/"+key] = data
	return nil
}
func (f *fakeStore) AbortMultipart(_ context.Context, _, key, _ string) error {
	f.aborted = append(f.aborted, key)
	return nil
}
func (f *fakeStore) Size(_ context.Context, bucket, key string) (int64, error) {
	if f.err != nil {
		return 0, f.err
	}
	d, ok := f.objects[bucket+"/"+key]
	if !ok {
		return 0, storage.ErrNotFound
	}
	return int64(len(d)), nil
}
func (f *fakeStore) Open(_ context.Context, bucket, key string) (storage.Object, error) {
	f.opens++
	if f.err != nil {
		return nil, f.err
	}
	return nopObject{bytes.NewReader(f.objects[bucket+"/"+key])}, nil
}
func (f *fakeStore) Put(_ context.Context, bucket, key string, r io.Reader) error {
	d, err := io.ReadAll(r)
	if err != nil {
		return err
	}
	f.objects[bucket+"/"+key] = d
	return nil
}
func (f *fakeStore) PresignGetInternal(_ context.Context, bucket, key string, _ time.Duration) (string, error) {
	return "http://minio:9000/" + bucket + "/" + key + "?X-Amz-Signature=x", nil
}
func (f *fakeStore) Delete(_ context.Context, bucket, key string) error {
	delete(f.objects, bucket+"/"+key)
	return nil
}
func (f *fakeStore) DeletePrefix(_ context.Context, bucket, prefix string) error {
	for k := range f.objects {
		if strings.HasPrefix(k, bucket+"/"+prefix) {
			delete(f.objects, k)
		}
	}
	return nil
}

type nopObject struct{ *bytes.Reader }

func (nopObject) Close() error { return nil }

type fakeScanner struct {
	res      filescan.Result
	err      error
	failures int // fail this many calls with err, then succeed
	calls    int
}

func (f *fakeScanner) Scan(_ context.Context, r io.Reader) (filescan.Result, error) {
	f.calls++
	_, _ = io.Copy(io.Discard, r)
	if f.failures > 0 {
		f.failures--
		return filescan.Result{}, f.err
	}
	if f.failures < 0 { // negative: fail forever
		return f.res, f.err
	}
	return f.res, nil
}

func (f *fakeAssetRepo) SetAttestation(_ context.Context, id uuid.UUID, wallet string, att []byte) (bool, error) {
	a, ok := f.byID[id]
	if !ok || a.Status != entity.StatusPassed || !strings.EqualFold(a.SellerWallet, wallet) {
		return false, nil
	}
	a.Attestation = att
	return true, nil
}

func (f *fakeAssetRepo) Enqueue(_ context.Context, events ...repository.OutboxEvent) error {
	f.outbox = append(f.outbox, events...)
	return nil
}

func (f *fakeAssetRepo) UpdateMetadata(_ context.Context, id, owner uuid.UUID, expected time.Time, p repository.MetadataPatch, events ...repository.OutboxEvent) error {
	a, ok := f.byID[id]
	if !ok || a.OwnerID != owner || !a.UpdatedAt.Equal(expected) {
		return repository.ErrStaleState
	}
	applyPatch(a, p)
	a.UpdatedAt = a.UpdatedAt.Add(time.Millisecond)
	f.outbox = append(f.outbox, events...)
	return nil
}

func (f *fakeAssetRepo) SetSaleStatus(_ context.Context, id, owner uuid.UUID, from, to string, events ...repository.OutboxEvent) error {
	a, ok := f.byID[id]
	if !ok || a.OwnerID != owner || a.SaleStatus != from {
		return repository.ErrStaleState
	}
	if _, frozen := f.freezes[id]; frozen && to == entity.SaleListed {
		return repository.ErrStaleState
	}
	if to == entity.SaleListed && (a.Status != entity.StatusRegistered || a.PriceVND == nil || a.PriceAVAXWei == nil) {
		return errors.New("check constraint assets_listed_requires_registered")
	}
	a.SaleStatus = to
	if to == entity.SaleListed {
		now := time.Now()
		a.ListedAt = &now
	}
	a.UpdatedAt = a.UpdatedAt.Add(time.Millisecond)
	f.outbox = append(f.outbox, events...)
	return nil
}

func (f *fakeAssetRepo) ListedAssetIDs(_ context.Context, owner uuid.UUID) ([]uuid.UUID, error) {
	var ids []uuid.UUID
	for id, a := range f.byID {
		if a.OwnerID == owner && a.SaleStatus == entity.SaleListed {
			ids = append(ids, id)
		}
	}
	return ids, nil
}

func (f *fakeAssetRepo) PauseListed(_ context.Context, id uuid.UUID, delisted repository.OutboxEvent) (bool, error) {
	a, ok := f.byID[id]
	if !ok || a.SaleStatus != entity.SaleListed {
		return false, nil
	}
	a.SaleStatus = entity.SalePaused
	f.outbox = append(f.outbox, delisted)
	return true, nil
}

func (f *fakeAssetRepo) Freeze(_ context.Context, assetID, caseID uuid.UUID, delisted repository.OutboxEvent) (bool, error) {
	a, ok := f.byID[assetID]
	if _, frozen := f.freezes[assetID]; !ok || frozen {
		return false, nil
	}
	if f.freezes == nil {
		f.freezes = map[uuid.UUID]fakeFreeze{}
	}
	f.freezes[assetID] = fakeFreeze{caseID: caseID, wasListed: a.SaleStatus == entity.SaleListed}
	if a.SaleStatus == entity.SaleListed {
		a.SaleStatus = entity.SalePaused
		f.outbox = append(f.outbox, delisted)
	}
	return true, nil
}

func (f *fakeAssetRepo) Unfreeze(_ context.Context, assetID, caseID uuid.UUID, listed repository.OutboxEvent) (bool, error) {
	fr, ok := f.freezes[assetID]
	if !ok || fr.caseID != caseID {
		return false, nil
	}
	delete(f.freezes, assetID)
	a := f.byID[assetID]
	if !fr.wasListed || a.SaleStatus != entity.SalePaused || a.Status != entity.StatusRegistered {
		return false, nil
	}
	a.SaleStatus = entity.SaleListed
	f.outbox = append(f.outbox, listed)
	return true, nil
}

func (f *fakeAssetRepo) RemoveForViolation(_ context.Context, assetID uuid.UUID, delisted repository.OutboxEvent) (bool, error) {
	a, ok := f.byID[assetID]
	if !ok {
		return false, nil
	}
	delete(f.byID, assetID) // GetByID filters deleted rows
	if f.removed == nil {
		f.removed = map[uuid.UUID]*entity.Asset{}
	}
	f.removed[assetID] = a
	delete(f.freezes, assetID)
	if a.SaleStatus == entity.SaleListed {
		f.outbox = append(f.outbox, delisted)
	}
	return true, nil
}

func (f *fakeAssetRepo) RestoreAfterAppeal(_ context.Context, assetID uuid.UUID) (bool, error) {
	a, ok := f.removed[assetID]
	if !ok {
		return false, nil
	}
	delete(f.removed, assetID)
	if a.SaleStatus == entity.SaleListed {
		a.SaleStatus = entity.SalePaused
	}
	f.byID[assetID] = a
	return true, nil
}

func (f *fakeAssetRepo) IsFrozen(_ context.Context, assetID uuid.UUID) (bool, error) {
	_, ok := f.freezes[assetID]
	return ok, nil
}

// ListListed mirrors the keyset SQL of the three sorts.
func (f *fakeAssetRepo) ListListed(_ context.Context, q repository.ListQuery) ([]*entity.Asset, error) {
	f.lastList = q
	var rows []*entity.Asset
	for _, a := range f.byID {
		if a.SaleStatus != entity.SaleListed || (q.Category != nil && a.Category != *q.Category) ||
			(q.AssetType != nil && a.AssetType != *q.AssetType) {
			continue
		}
		cp := *a
		rows = append(rows, &cp)
	}
	less := func(a, b *entity.Asset) bool { // true when a comes first
		switch q.Sort {
		case repository.SortPriceAsc:
			return *a.PriceVND < *b.PriceVND || (*a.PriceVND == *b.PriceVND && a.ID.String() < b.ID.String())
		case repository.SortPriceDesc:
			return *a.PriceVND > *b.PriceVND || (*a.PriceVND == *b.PriceVND && a.ID.String() > b.ID.String())
		default:
			return a.ListedAt.After(*b.ListedAt) || (a.ListedAt.Equal(*b.ListedAt) && a.ID.String() > b.ID.String())
		}
	}
	sort.Slice(rows, func(i, j int) bool { return less(rows[i], rows[j]) })
	if q.AfterListedAt != nil || q.AfterPrice != nil {
		cur := &entity.Asset{ID: q.AfterID, ListedAt: q.AfterListedAt, PriceVND: q.AfterPrice}
		i := 0
		for i < len(rows) && !less(cur, rows[i]) {
			i++
		}
		rows = rows[i:]
	}
	if len(rows) > int(q.Limit) {
		rows = rows[:q.Limit]
	}
	return rows, nil
}

func (f *fakeAssetRepo) ListOwner(_ context.Context, owner uuid.UUID, status *string, _ *time.Time, _ uuid.UUID, limit int32) ([]*entity.Asset, error) {
	var rows []*entity.Asset
	for _, a := range f.byID {
		if a.OwnerID == owner && (status == nil || a.Status == *status) {
			cp := *a
			rows = append(rows, &cp)
		}
	}
	if len(rows) > int(limit) {
		rows = rows[:limit]
	}
	return rows, nil
}

func (f *fakeAssetRepo) ListAllListed(_ context.Context, after uuid.UUID, limit int32) ([]*entity.Asset, error) {
	var rows []*entity.Asset
	for _, a := range f.byID {
		if a.SaleStatus == entity.SaleListed && a.ID.String() > after.String() {
			cp := *a
			rows = append(rows, &cp)
		}
	}
	sort.Slice(rows, func(i, j int) bool { return rows[i].ID.String() < rows[j].ID.String() })
	if len(rows) > int(limit) {
		rows = rows[:limit]
	}
	return rows, nil
}

func (f *fakeAssetRepo) ListCategories(context.Context) ([]entity.Category, error) {
	return []entity.Category{{Slug: "web-template", NameVI: "Mẫu web", NameEN: "Web template"}}, nil
}

func (f *fakeAssetRepo) GrantEntitlement(_ context.Context, g repository.Grant) (bool, error) {
	if _, dup := f.grants[g.OrderID]; dup {
		return false, nil
	}
	f.grants[g.OrderID] = g
	if g.License != nil && g.License.Exclusive {
		if a, ok := f.byID[g.AssetID]; ok && a.SaleStatus == entity.SaleListed {
			a.SaleStatus = entity.SalePaused
			if g.Delisted != nil {
				f.outbox = append(f.outbox, *g.Delisted)
			}
		}
	}
	return true, nil
}

func (f *fakeAssetRepo) HasEntitlement(_ context.Context, assetID, accountID uuid.UUID) (bool, error) {
	for order, g := range f.grants {
		if g.AssetID == assetID && g.AccountID == accountID && !f.revoked[order] {
			return true, nil
		}
	}
	return false, nil
}

func (f *fakeAssetRepo) RevokeEntitlement(_ context.Context, orderID uuid.UUID) (bool, error) {
	if _, ok := f.grants[orderID]; !ok || f.revoked[orderID] {
		return false, nil
	}
	if f.revoked == nil {
		f.revoked = map[uuid.UUID]bool{}
	}
	f.revoked[orderID] = true
	return true, nil
}

// licenseOf returns the tier an order's grant licensed (legacy: the asset's).
func (f *fakeAssetRepo) licenseOf(g repository.Grant) *entity.IssuedLicense {
	if g.License != nil {
		return g.License
	}
	tier := ""
	if a, ok := f.byID[g.AssetID]; ok {
		tier = a.License
	}
	return &entity.IssuedLicense{Tier: tier}
}

func (f *fakeAssetRepo) IssuedSummary(_ context.Context, assetID uuid.UUID) (repository.IssuedSummary, error) {
	var s repository.IssuedSummary
	for order, g := range f.grants {
		l := g.License
		if g.AssetID != assetID || f.revoked[order] || l == nil || l.Tier != entity.LicenseExtended || l.Slots == nil {
			continue
		}
		s.ExtendedSold++
		if s.MinSlots == 0 || *l.Slots < s.MinSlots {
			s.MinSlots = *l.Slots
		}
		s.ExclusiveSold = s.ExclusiveSold || *l.Slots == 1
	}
	return s, nil
}

func (f *fakeAssetRepo) OwnsLicense(_ context.Context, assetID, accountID uuid.UUID, tier string) (bool, error) {
	for order, g := range f.grants {
		if g.AssetID == assetID && g.AccountID == accountID && !f.revoked[order] && f.licenseOf(g).Tier == tier {
			return true, nil
		}
	}
	return false, nil
}

func (f *fakeAssetRepo) ListIssuedLicenses(_ context.Context, accountID uuid.UUID, asSeller bool) ([]entity.IssuedLicense, error) {
	out := []entity.IssuedLicense{}
	for order, g := range f.grants {
		if g.License == nil || (asSeller && g.License.SellerID != accountID) || (!asSeller && g.AccountID != accountID) {
			continue
		}
		l := *g.License
		l.OrderID, l.BuyerID = order, g.AccountID
		out = append(out, l)
	}
	return out, nil
}

func (f *fakeAssetRepo) GetIssuedLicense(_ context.Context, code string) (*entity.IssuedLicense, error) {
	for order, g := range f.grants {
		if g.License != nil && g.License.Code == code {
			l := *g.License
			l.OrderID, l.BuyerID = order, g.AccountID
			if f.revoked[order] {
				now := time.Now()
				l.RevokedAt = &now
			}
			return &l, nil
		}
	}
	return nil, repository.ErrNotFound
}

func (f *fakeAssetRepo) AuditDownload(_ context.Context, assetID, accountID uuid.UUID, reason string, _ *netip.Addr) error {
	f.audits = append(f.audits, assetID.String()+"|"+accountID.String()+"|"+reason)
	return nil
}

func (f *fakeAssetRepo) UpsertTraffic(_ context.Context, rows []repository.DailyTraffic) error {
	for _, r := range rows {
		f.traffic[r.AssetID.String()+"|"+r.Day.Format(time.DateOnly)] = r
	}
	return nil
}

// RefreshPopularity: views count 1, like the SQL weights for views.
func (f *fakeAssetRepo) RefreshPopularity(context.Context) ([]uuid.UUID, error) {
	var changed []uuid.UUID
	for id, a := range f.byID {
		var p int64
		for _, t := range f.traffic {
			if t.AssetID == id {
				p += int64(t.Views + 5*t.PreviewClicks + 10*t.BuyClicks)
			}
		}
		if p != a.Popularity {
			a.Popularity = p
			changed = append(changed, id)
		}
	}
	return changed, nil
}

func (f *fakeAssetRepo) OwnerStats(_ context.Context, owner uuid.UUID, from, to time.Time, assetID *uuid.UUID) ([]entity.DailyStats, error) {
	var out []entity.DailyStats
	for _, t := range f.traffic {
		a := f.byID[t.AssetID]
		if a == nil || a.OwnerID != owner || t.Day.Before(from) || t.Day.After(to) || (assetID != nil && *assetID != t.AssetID) {
			continue
		}
		out = append(out, entity.DailyStats{AssetID: t.AssetID, Day: t.Day.Format(time.DateOnly), Views: t.Views, UniqueViewers: t.Unique})
	}
	return out, nil
}

func (f *fakeAssetRepo) ListHold(_ context.Context, limit int32) ([]*entity.Asset, error) {
	var out []*entity.Asset
	for _, a := range f.byID {
		if a.Status == entity.StatusHold {
			cp := *a
			out = append(out, &cp)
		}
	}
	return out, nil
}

// memTokens mirrors redisx.DownloadTokens (uses counted per token).
type memTokens struct {
	grants map[string]*redisx.DownloadGrant
	uses   map[string]int
}

func newMemTokens() *memTokens {
	return &memTokens{grants: map[string]*redisx.DownloadGrant{}, uses: map[string]int{}}
}

func (m *memTokens) Issue(_ context.Context, g redisx.DownloadGrant, _ time.Duration) (string, error) {
	tok := uuid.NewString()
	m.grants[tok] = &g
	return tok, nil
}

func (m *memTokens) Redeem(_ context.Context, tok string, max int) (*redisx.DownloadGrant, error) {
	g, ok := m.grants[tok]
	if !ok {
		return nil, redisx.ErrTokenGone
	}
	m.uses[tok]++
	if m.uses[tok] > max {
		return nil, redisx.ErrTokenGone
	}
	return g, nil
}

// memTraffic mirrors redisx.Tracker: dedupe per viewer/event, unique set.
type memTraffic struct {
	seen   map[string]bool
	counts map[string]*redisx.Traffic // day|asset
	uv     map[string]map[string]bool
}

func newMemTraffic() *memTraffic {
	return &memTraffic{seen: map[string]bool{}, counts: map[string]*redisx.Traffic{}, uv: map[string]map[string]bool{}}
}

func (m *memTraffic) Hit(_ context.Context, day, assetID, event, viewer string) error {
	k := assetID + event + viewer
	if m.seen[k] {
		return nil
	}
	m.seen[k] = true
	key := day + "|" + assetID
	c := m.counts[key]
	if c == nil {
		c = &redisx.Traffic{AssetID: assetID}
		m.counts[key] = c
		m.uv[key] = map[string]bool{}
	}
	switch event {
	case "view":
		c.Views++
		m.uv[key][viewer] = true
		c.Unique = len(m.uv[key])
	case "preview_click":
		c.PreviewClicks++
	case "buy_click":
		c.BuyClicks++
	}
	return nil
}

func (m *memTraffic) Snapshot(_ context.Context, day string) ([]redisx.Traffic, error) {
	var out []redisx.Traffic
	for k, c := range m.counts {
		if strings.HasPrefix(k, day+"|") {
			out = append(out, *c)
		}
	}
	return out, nil
}

func (f *fakeAssetRepo) UpdateImages(_ context.Context, id uuid.UUID, fn func(a *entity.Asset) ([]repository.OutboxEvent, error)) (*entity.Asset, error) {
	stored, ok := f.byID[id]
	if !ok {
		return nil, repository.ErrNotFound
	}
	cp := *stored
	cp.Images = append([]entity.AssetImage{}, stored.Images...)
	events, err := fn(&cp)
	if err != nil {
		return nil, err // rolled back: stored is untouched
	}
	stored.Images = cp.Images
	f.outbox = append(f.outbox, events...)
	out := *stored
	return &out, nil
}

func (f *fakeAssetRepo) ListPendingImages(_ context.Context, _ int32) ([]*entity.Asset, error) {
	var out []*entity.Asset
	for _, a := range f.byID {
		for _, img := range a.Images {
			if img.Status == entity.ImagePending {
				cp := *a
				out = append(out, &cp)
				break
			}
		}
	}
	return out, nil
}

func (f *fakeStore) PresignPut(_ context.Context, bucket, key string, _ time.Duration) (string, error) {
	return "https://minio/" + bucket + "/" + key + "?X-Amz-Signature=put", nil
}
