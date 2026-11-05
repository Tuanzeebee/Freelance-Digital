# Thanh toán marketplace: chạy thử luồng mua + nối SePay — kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> Chạy **native, không subagent**. Kế hoạch có 5 phần; **dừng chờ owner duyệt ở cuối mỗi phần** (⏸). Migration nào cũng cần owner duyệt riêng trước khi tạo.
>
> **Bản 2 (29/10/2026):** viết lại sau 3 vòng review của owner. Owner chốt cấu trúc 5 phần và cho chạy (29/10). Tài khoản SePay Test mode: owner tự thêm khi tới Phần 2A.

**Goal:** người mua trả tiền bằng VietQR và đơn tự chuyển sang "đã thanh toán", không cần nút giả lập. Sau đó hệ thống ghi nhận quyền tải; bấm Tải xuống thì nhận link `/api/v1/downloads/<token>` (5 phút, tối đa 3 lần); mở link thì server ghi log rồi giải mã ngay khi đang gửi file. **Plan này không bật tiền thật** (ADR-011 §3).

**Hiện trạng (đọc code 29/10/2026):** toàn bộ luồng mua đã có từ M05 (đóng 29/09, E2E 80/80). Chỉ thiếu một provider thật báo tiền vào.

| Bước | Đã có ở |
|---|---|
| Nút mua, chọn VietQR, ảnh QR + nội dung CK, đếm ngược, huỷ | `apps/web/app/components/marketplace/CheckoutPanel.tsx` (gắn trong `AssetDetailsView.tsx:145`) |
| Tạo đơn, mã đơn `FDA…` có checksum, ảnh `img.vietqr.io` | `services/escrow-service/internal/usecase/order_usecase.go`, `ordercode.go`, `internal/provider/sandbox.go` (`QRFor`) |
| Nhận tiền → match → `CLAIM_WINDOW` → `payment.completed` | `internal/usecase/funding_usecase.go` (`Fund`, idempotent theo `UNIQUE(provider, provider_txn_id)`) |
| Ghi quyền tải | `services/asset-service/internal/usecase/commerce_usecase.go` `GrantFromPayment` |
| Kiểm chủ/đã mua → link 5 phút / 3 lần | `commerce_usecase.go:218` `IssueDownload` |
| Ghi log + giải mã khi đang gửi | `commerce_usecase.go:256` `OpenDownload` → bảng `asset_download_audit` |
| **Thiếu:** webhook thật khi tiền vào STK | chỉ có provider `sandbox`; đơn chỉ được trả nhờ `POST /dev/simulate-payment` (tắt ở production) |

`docs/research/Luu_tru_ky_thuat_va_danh_gia_chi_phi_QR_Topup.md` (07/09) ghi "M19–M25 chưa có code". Tài liệu này viết trước M05 nên đã cũ.

**Architecture:**
- **Phần 1:** không viết code. Chạy lại E2E backend + owner UAT trên trình duyệt. Lỗi tìm được thành task bổ sung, chờ duyệt.
- **Phần 2A:** thăm dò SePay Test mode (owner thao tác dashboard; script thăm dò nằm ngoài repo) để chốt D1, D2', D14.
- **Phần 2B:** provider `sepay` trong escrow-service, cạnh `sandbox`. Webhook SePay (HMAC-SHA256) được dịch thành `entity.IncomingPayment` rồi đi qua `Fund()` đang có. Ảnh QR giữ nguyên. Gateway không đổi (route `POST /payments/webhook/:provider` đã public, chung mọi provider).
- **Phần 3:** S1 `provider_ref` + D15 (trùng `id` khác payload) + D16 (log từ chối tối thiểu).
- **Phần 4:** S2 kiểm soát refund (hai người duyệt ≥ 2.000.000 VND, nhận xử lý, chuyển đúng một lần).
- **Phần 5:** S3 mã hoá `description_raw`, AAD, phiên bản khoá, backfill dữ liệu cũ.
- **Ngoài plan này:** đối soát tự động (D13), plan riêng, chặn bởi Q3.

**Tech Stack:** Go 1.26 + Fiber v2 + pgx + golang-migrate (escrow-service), Python stdlib (E2E, script thăm dò). Không thêm dependency.

**Spec:**
- Yêu cầu owner 29/10/2026 (luồng mua → quyền tải → link 5 phút/3 lần → log → giải mã khi gửi); provider **SePay**; các quyết định trong 3 vòng review cùng ngày (bảng D1–D16 dưới đây là bản đã chốt).
- [ADR-011](../../decisions/011-payment-vietqr-primary-crypto-demo.md) (VietQR là kênh tiền thật duy nhất; §3: phải có tư vấn pháp lý trước tiền thật), [ADR-004](../../decisions/004-escrow-dual-rail.md) P10, [ADR-010 §3.7](../../decisions/010-independent-login-privy-wallet.md).
- [HANDOVER escrow](../../../services/escrow-service/HANDOVER.md) §1, §6, §7.
- SePay: [xác thực](https://developer.sepay.vn/en/sepay-webhooks/xac-thuc), [bảo mật](https://developer.sepay.vn/en/sepay-webhooks/bao-mat), [tạo webhook](https://developer.sepay.vn/en/sepay-webhooks/tao-webhook), [tích hợp webhook](https://developer.sepay.vn/en/sepay-webhooks/tich-hop-webhook), [xử lý lỗi/retry](https://developer.sepay.vn/en/sepay-webhooks/xu-ly-loi), [Test mode và Live](https://developer.sepay.vn/en/sepay-webhooks/test-mode/so-sanh-voi-live), [đối soát](https://developer.sepay.vn/en/sepay-webhooks/doi-soat-giao-dich).

**Điều SePay xác nhận [Docs]:** chữ ký `sha256={hex}` = HMAC-SHA256(secret, `{X-SePay-Timestamp}.{raw_body}`), khuyến nghị lệch ±5 phút; retry 8 lần gửi (1-1-2-3-5-8-13 phút, ~33 phút), item quá 5 giờ không còn xử lý; thành công = HTTP 200/201 + JSON `success: true` trong 30 s; `id` (integer) giữ nguyên qua retry/replay; `transferType` `in`/`out`; `transactionDate` giờ Việt Nam; không có STK người gửi; tiền ra chỉ gửi khi chọn Money out/Both và chỉ một số ngân hàng. **Không nói:** retry/replay có ký lại không; có cờ Test/Live không; `id` webhook có trùng `id` API đối soát không.

## Global Constraints

- Đọc `services/escrow-service/HANDOVER.md` trước khi sửa. Không phá 8 nguyên tắc ở §1. Nguyên tắc 2: chỉ webhook có chữ ký mới fund được đơn.
- **Pháp lý:** merge code hay chạy SePay Test mode **không** cho phép nhận tiền thật. Production để trống `SEPAY_WEBHOOK_SECRET`. Không gọi API Live, không chuyển tiền thật, không dùng secret Live.
- Layer `handler/ → usecase/ → repository/ → entity/`. Provider nằm trong `internal/provider`, không chạm DB.
- Error luôn wrap kèm context, không `return err` trần.
- Tiền dùng `*big.Int`, không float.
- **Log:** không ghi body webhook, `content`, `description`, STK, tên người trả, secret, chữ ký đầy đủ (tối đa 8 ký tự đầu).
- Thao tác nhiều bước → một transaction. Schema chỉ đổi qua migration `golang-migrate`; **mỗi migration cần owner duyệt riêng** (phạm vi, lý do, test, rollback ở mục S1–S3).
- Tên test Go: `TestUsecaseName_Scenario_ExpectedResult`. Coverage `internal/provider` 100%, usecase ≥ 80%.
- Test Go chạy trong container (AppControl chặn `*.test.exe`), lệnh ở HANDOVER escrow §5.
- File CRLF (`proxy.go`, `api.ts`…) sửa bằng Edit tool.
- Build Docker **từng service một**.

## Bảng quyết định

| # | Nội dung | Trạng thái |
|---|---|---|
| D1 | HMAC-SHA256 trên raw body, chuỗi ký `{timestamp}.{raw_body}`, header `X-SePay-Signature: sha256=<hex>` + `X-SePay-Timestamp`, so sánh `hmac.Equal`. Chỉ nhận HMAC. Secret Test và Live tách riêng; Live nằm trong Vault | **Đã xác nhận** (E1) (ADR-037, bằng chứng 02/11) |
| D2' | Cửa sổ timestamp | **±300 s** (retry được ký lại, E1) (ADR-037, bằng chứng 02/11) |
| D3 | Chữ ký trước; sau đó `transferType != "in"` hoặc `accountNumber` khác STK nhận → 200 ignored, không ghi gì. Cấu hình SePay chỉ "Money in" | Đã chốt |
| D4 | Mã đơn lấy từ `content` bằng `FindOrderCodes`; tắt Skip-without-code; giao dịch không khớp vào `unmatched`. Rủi ro dùng chung STK ghi ở RUNBOOK | Đã chốt |
| D5 | `transactionDate` parse theo `FixedZone("ICT", 7*3600)` → UTC | Đã chốt |
| D6 | Hoàn tiền về đúng nguồn (tra theo SePay `id` / `referenceCode`), không lấy STK người yêu cầu đưa làm căn cứ duy nhất, có audit | Đã chốt; thực hiện qua S1 + S2 |
| D7 | Handler `switch` theo tên provider, không tách interface | Đã chốt |
| D8 | Webhook sandbox chỉ bật khi `APP_ENV` ∈ {`development`, `test`}; còn lại 404. Bỏ luật bắt buộc `SANDBOX_WEBHOOK_SECRET` ở production | Đã chốt |
| D9 | Production + SePay bật mà `VIETQR_ACCOUNT_NO = 0000000000` hoặc `VIETQR_ACCOUNT_NAME = FDASMART SANDBOX` → không khởi động | Đã chốt |
| D10 | Không lọc IP trong app; allowlist IP SePay trên Cloudflare WAF là điều kiện production; người phụ trách vận hành production giữ danh sách | Đã chốt |
| D11 | ADR-037 (Proposed) tuyên bố không cho phép tiền thật, không thay thế ADR-011 | Đã chốt |
| D12 | Chỉ thêm `provider_ref` (= `referenceCode`); không lưu toàn bộ payload | Đã chốt hướng; migration S1 chờ duyệt |
| D13 | Đối soát tự động là điều kiện bắt buộc trước tiền thật; đối soát tay chỉ bổ sung | Đã chốt; plan riêng |
| D14 | Body trả về cho SePay; nếu cần ngoại lệ thì chỉ cho route `/payments/webhook/sepay` | **Giữ envelope chuẩn** (E3) (ADR-037, bằng chứng 02/11) |
| D15 | Trùng `id` mà payload khác → log `ALERT` + metric, không đổi tiền/trạng thái | Đề xuất, chạy ở Phần 3 |
| D16 | Không lưu request chưa xác thực vào DB; log metadata tối thiểu + metric `escrow_webhook_rejected_total{provider,reason}` | Đề xuất, chạy ở Phần 3 |

Câu hỏi còn mở: Q3 (ID webhook ↔ API đối soát), Q4 (cờ Test/Live), Q5 (ngân hàng có gửi webhook tiền ra), Q6 (STK đứng tên ai — chặn production), Q10 (SePay giữ delivery log bao lâu), Q14 (áp S2 cho payout seller?), Q15 (refund AVAX demo luôn cần hai người?), Q17 (Live có retry 1 lần như Test mode không?), Q16 (`payout_accounts` vào S3?).

## Review Focus

1. **Retry/replay với timestamp cũ** (D2'): không được làm rơi giao dịch thật trong ~33 phút retry; test ở Task 3 khi D2' chốt.
2. **Body response** (D14): sai thì mọi webhook bị coi là lỗi; kiểm bằng Task 2.0 E3/E4 và E2E.
3. **Trùng `id` khác payload** (D15): không đổi số tiền, trạng thái, ledger, refund, outbox. Test Task 7 `TestFund_SameTxnDifferentAmount_AlertsAndChangesNothing`.
4. **Tiền ra từ chính STK nhận** (D3): không fund, trả 200; tiền ra mà chữ ký sai là 401. Test Task 3 `TestSePayParse_OutgoingOrOtherAccount_Ignored`, Task 4 `TestWebhook_SePayOutgoingBadSignature_Unauthorized`, E2E `s2`.
5. **Sandbox ở staging / env lạ** (D8): 404. Test Task 4 `TestWebhook_SandboxInStagingProductionOrUnknownEnv_NotFound`.

---

# Phần 1 — Chạy thử luồng mua hiện có

### Task 1: E2E backend hồi quy

**Files:** không sửa file nào; test đỏ thì ghi vào Task 2, chưa sửa.

- [ ] **Step 1: Dựng stack `p3e2e`** theo `services/asset-service/test/e2e/README.md` mục Run bước 1–4 (build từng service; `COMPOSE_PROFILES=worker,chain,ai`).
- [ ] **Step 2: Chạy suite.** Run (trong `services/asset-service/test/e2e`): `python e2e_p6.py && python e2e_escrow.py`. Expected: `e2e_p6` 28/28, `e2e_escrow` 80/80.
- [ ] **Step 3: Ghi kết quả** vào `docs/backlog/2026-10-29-thanh-toan-smoke.md`, mục "E2E".

### Task 2: UAT trên trình duyệt (owner làm)

**Files:** Create/Modify `docs/backlog/2026-10-29-thanh-toan-smoke.md`

- [ ] **Step 1: Dựng stack dev:** `make up-dev`; web `npm run dev` ở `apps/web` cổng **3000**, `API_PROXY_URL=http://localhost:8080`.
- [ ] **Step 2: Owner chạy UAT:**

| # | Thao tác | Kỳ vọng |
|---|---|---|
| TT1 | A (seller) đăng asset → PASSED → đăng ký on-chain → giá VND → Niêm yết | Asset hiện ở Marketplace |
| TT2 | B (buyer) mở asset | Có "Chọn cách thanh toán" + "Chuyển khoản QR", giá đúng |
| TT3 | B bấm "Chuyển khoản QR" | QR, số tiền, STK, nội dung `FDA…`, đếm ngược 15:00 |
| TT4 | B bấm "Giả lập đã thanh toán (dev)" | ~5 s sau: "Đã thanh toán · đang bảo chứng" + nút Tải xuống |
| TT5 | B bấm Tải xuống | `.zip` mở được, đúng nội dung |
| TT6 | Mở lại link lần 4, hoặc sau 5 phút | Lần 1–3 tải được; lần 4 và sau 5 phút: 410 |
| TT7 | Tab "Đơn hàng của tôi" của B và A | B ở "Đã mua", A ở "Đã bán", cùng trạng thái |
| TT8 | B bấm "Xác nhận đã nhận" | "Hoàn tất"; Tải xuống vẫn được |
| TT9 | C (chưa mua) gọi `POST /api/v1/assets/<id>/download` | 403 |

- [ ] **Step 3: Log tải.** Run: `docker compose exec postgres psql -U freelance -d freelance -c "select asset_id, account_id, reason, created_at from asset_download_audit order by created_at desc limit 5"`. Expected: một dòng cho mỗi lần mở link thành công (`reason = entitlement` cho B); lần 410 không có dòng.
- [ ] **Step 4: Ghi lỗi** (bước UAT, hiện tượng, file nghi ngờ, đề xuất) vào file backlog.
- [ ] **Step 5: Commit** `docs(escrow-service): marketplace checkout smoke results`.

**⏸ Checkpoint 1.** Báo E2E + UAT + lỗi. Lỗi owner duyệt sửa thành Task 2a, 2b… (TDD), xong rồi mới sang Phần 2A.

---

# Phần 2A — Thăm dò SePay Test mode (Task 2.0)

Owner thao tác dashboard SePay; secret Test mode nằm trong `.env` gốc repo (git-ignored: `SEPAY_TEST_WEBHOOK_SECRET`, `SEPAY_TEST_API_TOKEN`). Script thăm dò ở **scratchpad, ngoài repo**, chỉ nghe `127.0.0.1`; owner tự mở tunnel HTTPS chỉ trong lúc thử rồi tắt. Không Live, không tiền thật.

### Task 2.0: Thí nghiệm E1–E8

- [ ] **Step 1: Script thăm dò** (Python stdlib, scratchpad): kiểm HMAC theo D1; mỗi request ghi giờ nhận, `X-SePay-Timestamp`, 8 ký tự đầu chữ ký, HMAC đúng/sai, SHA-256 body, `id`, `transferType`, tên + kiểu từng trường (không ghi giá trị `content`/`description`). Công tắc: `FAIL_FIRST=N` (trả 500 cho N lần đầu của mỗi `id`), `BODY=envelope|plain`.
- [ ] **Step 2: Owner cấu hình** webhook Test mode: Money in, HMAC-SHA256, Auto retry bật, Skip-without-code tắt, URL = tunnel.
- [ ] **Step 3: Chạy E1–E8:**

| # | Làm | Trả lời |
|---|---|---|
| E1 | `FAIL_FIRST=3`, `BODY=plain`, mô phỏng tiền vào | D1, D2': số lần gửi, khoảng cách, timestamp/chữ ký/hash body đổi hay giữ, kết quả cuối |
| E2 | Replay tay giao dịch E1 | D2': replay có ký lại không |
| E3 | `FAIL_FIRST=0`, `BODY=envelope` | D14 |
| E4 | `FAIL_FIRST=0`, `BODY=plain` (đối chứng) | D14 |
| E5 | Đọc payload E1–E4 | Kiểu thật của `id`, `transferAmount`, `code`; có cờ Test/Live không (Q4) |
| E6 | Sự kiện Both, mô phỏng tiền ra (nếu form cho phép) | D3, Q5 |
| E7 | Nếu Test mode có API: `GET /v2/transactions` bằng token test | Q3. Không có thì ghi "không xác minh được"; không gọi Live |
| E8 | Đổi secret bên SePay trước, endpoint sau | Playbook đổi secret |

- [ ] **Step 4: Bằng chứng** vào `docs/backlog/2026-10-xx-sepay-test-mode-evidence.md`: thời điểm (UTC+7), môi trường, cấu hình, kết quả đã che, kết luận, giới hạn; ảnh delivery log.

**⏸ Checkpoint 2A.** Trình D1, D2', D14 theo bảng quyết định có điều kiện (retry ký lại → ±5 phút; retry giữ timestamp → ≥ 40 phút; không nhất quán → hỏi SePay. Envelope Success → giữ; chỉ plain Success → ngoại lệ đúng một route). Owner chốt rồi mới sang 2B.

---

# Phần 2B — Provider SePay

### Task 3: Provider `sepay`

**Files:** Create `services/escrow-service/internal/provider/sepay.go`, `sepay_test.go`

**Interfaces — Produces:**
- `const SePayName = "sepay"`, `SePaySignatureHeader = "X-SePay-Signature"`, `SePayTimestampHeader = "X-SePay-Timestamp"`
- `var ErrIgnored = errors.New("provider: not an incoming transfer to the platform account")`
- `func NewSePay(secret, accountNo string) *SePay`
- `func (s *SePay) Sign(timestamp string, body []byte) string` → `"sha256=" + hex`
- `func (s *SePay) Parse(body []byte, signature, timestamp string) (entity.IncomingPayment, error)`; `IncomingPayment` thêm trường `ProviderRef string` (dùng ở Phần 3)

- [ ] **Step 1: Test đỏ.** Test vector D1 tính độc lập (Python stdlib): secret `test-secret`, timestamp `1761710913`, body đúng 279 byte `{"id":92704,"gateway":"Vietcombank","transactionDate":"2026-10-29 11:08:33","accountNumber":"0123456789","subAccount":"","code":null,"content":"CT FDA7K2Q9MX thanh toan","transferType":"in","description":"","transferAmount":300000,"accumulated":0,"referenceCode":"FT24012345678"}` → `sha256=8f49a5e1e40829565a1f929612f259dc85b1c1f53626bbe32c503d002bbe4225`.

```go
func TestSePaySign_KnownVector_Matches(t *testing.T)                  // Sign == vector trên
func TestSePayParse_ValidSignature_ReturnsIncoming(t *testing.T)
// Provider "sepay"; TxnID "92704"; Rail FIAT_QR; Amount 300000; Content nguyên văn;
// ReceivedAt == 2026-10-29T04:08:33Z; PayerAccount ""; PayerName ""; ProviderRef "FT24012345678";
// Actor ActorProviderWebhook; len(PayloadHash) == 32
func TestSePayParse_TamperedUnsignedOrWrongPrefix_BadSignature(t *testing.T)
// body sửa 1 byte; chữ ký ""; thiếu "sha256="; timestamp header khác timestamp đã ký; thiếu timestamp; secret khác
func TestSePayParse_OutgoingOrOtherAccount_Ignored(t *testing.T)     // ký đúng; "out" → ErrIgnored; STK "999" → ErrIgnored
func TestSePayParse_OutgoingBadSignature_BadSignature(t *testing.T)   // chữ ký kiểm TRƯỚC chiều giao dịch
func TestSePayParse_SignedButInvalid_BadPayload(t *testing.T)
// "not json"; id 0 / thiếu; transferAmount 0 / -5 / 1.5; transactionDate ISO / ""; referenceCode > 64 ký tự
```
Test cửa sổ timestamp viết theo D2' đã chốt ở Checkpoint 2A.

- [ ] **Step 2: Chạy, phải đỏ** (`./internal/provider/ -run SePay -v`). Expected: `undefined: NewSePay`.
- [ ] **Step 3: Code `sepay.go`.** Thứ tự: (1) chữ ký (thiếu prefix/timestamp → `ErrBadSignature`); (2) kiểm timestamp theo D2'; (3) decode `json.Decoder.UseNumber()`; (4) `out`/STK khác → `ErrIgnored`; (5) `id`, `transferAmount` khớp `^[1-9][0-9]{0,18}$`; (6) `ParseInLocation("2006-01-02 15:04:05", …, FixedZone("ICT", 7*3600)).UTC()`.
- [ ] **Step 4: Xanh + coverage 100%.**
- [ ] **Step 5: Commit** `feat(escrow-service): SePay bank-transfer webhook provider`.

### Task 4: Config, wiring, handler, gateway

**Files:** Modify `internal/config/config.go` + `_test.go`; `main.go:53`; `internal/handler/handler.go` (struct dòng 29–40, `webhook()` dòng 424) + `handler_test.go`; `services/api-gateway/internal/proxy/proxy_test.go:121`; `docker-compose.yml` (env `escrow-env`), `.env.example`, `.env.production.example`.

**Interfaces — Produces:** `Config.SePaySecret` (env `SEPAY_WEBHOOK_SECRET`, rỗng = tắt); `Config.SandboxWebhook() bool` (= `AppEnv` ∈ {development, test}); `Handler.SePay *provider.SePay`; `Handler.SandboxWebhook bool`.

- [ ] **Step 1: Test đỏ**
```go
func TestLoad_ProductionSePayWithPlaceholderAccount_Refused(t *testing.T)
func TestLoad_ProductionSePayWithDefaultAccountName_Refused(t *testing.T)
func TestLoad_ProductionWithoutSandboxSecret_Starts(t *testing.T)
func TestConfig_SandboxWebhook_OnlyDevelopmentOrTest(t *testing.T) // bảng: development,test → true; staging,production,"",prod,dev2 → false
func TestWebhook_SePayDisabled_NotFound(t *testing.T)
func TestWebhook_SePayBadSignature_Unauthorized(t *testing.T)
func TestWebhook_SePayOutgoing_200IgnoredBeforeAnyWrite(t *testing.T)   // Funding nil: lỡ gọi Fund là panic
func TestWebhook_SePayOutgoingBadSignature_Unauthorized(t *testing.T)
func TestWebhook_SandboxInStagingProductionOrUnknownEnv_NotFound(t *testing.T)
func TestWebhook_SePayWorksWhenSandboxOff(t *testing.T)                // tới bước Fund cần DB → kiểm bằng E2E; ở đây kiểm 200 ignored với "out"
```
`newApp(dev)` (5 lời gọi) → `newApp(dev, nil)`, đặt `SandboxWebhook: true`. Gateway: thêm `{"POST", "/api/v1/payments/webhook/sepay", false, 200, "escrow"}`.
- [ ] **Step 2: Chạy, phải đỏ.**
- [ ] **Step 3: Code.** `webhook()` `switch` tên provider; `ErrBadSignature` → 401 (log AUDIT có tên provider); `ErrIgnored` → 200 `{ignored: true}` (body theo D14); lỗi khác → 400. `main.go`: `SePay` chỉ khi secret khác rỗng; `SandboxWebhook: cfg.SandboxWebhook()`. Compose + env example: `SEPAY_WEBHOOK_SECRET` để trống, comment "chỉ Test mode; tiền thật cần ADR mới".
- [ ] **Step 4: Xanh:** `go test -p 1 -cover ./...` (escrow, có `TEST_DATABASE_URL`) + `go test ./internal/proxy/` (gateway). Usecase ≥ 80%.
- [ ] **Step 5: Commit** `feat(escrow-service): route SePay webhooks, sandbox webhook only in dev/test`.

### Task 5: E2E SePay + fund thiếu STK người trả

**Files:** Modify `internal/usecase/integration_test.go`; `services/asset-service/test/e2e/compose.e2e.yml` (`SEPAY_WEBHOOK_SECRET: "dev-sepay-webhook-secret"`); `e2e_escrow.py`; E2E `README.md`.

- [ ] **Step 1:** `TestFund_QRWebhookWithoutPayerAccount_Funds` (matched, `CLAIM_WINDOW`, `payer_account_enc IS NULL`).
- [ ] **Step 2:** `e2e_escrow.py` helper `sepay_webhook(txn_id, amount, content, transfer_type="in", account="0000000000", sign=True)` (ký `ts + "." + body`, `transactionDate` giờ VN, `txn_id` ngẫu nhiên). Mục "SePay" với buyer mới: `s1` không ký → 401; `s2` `out` → 200 ignored, đơn `AWAITING_PAYMENT`; `s3` `in` đúng → `matched`, `CLAIM_WINDOW`; `s4` gửi lại → `duplicate`; `s5` tải được bản gốc.
- [ ] **Step 3:** Rebuild escrow-service (một mình), chạy `python e2e_escrow.py`. Expected: **85/85**.
- [ ] **Step 4: Commit** `test(escrow-service): SePay webhook end to end and funding without payer account`.

### Task 6: ADR-037 và tài liệu

**Files:** Create `docs/decisions/037-sepay-bank-transfer-provider.md`; Modify `services/escrow-service/HANDOVER.md`, `RUNBOOK.md`, `api/openapi.yaml:392-396`, `CLAUDE.md` (dòng Module 05).

- [ ] **Step 1: ADR-037** (Proposed). Câu mở đầu: "**ADR này không cho phép nhận tiền thật và không thay thế ADR-011.** Điều kiện ADR-011 §3 giữ nguyên: phải có tư vấn pháp lý trước khi chạy tiền thật; bật tiền thật cần một ADR mới." Nội dung: D1–D16, câu hỏi mở, checklist production.
- [ ] **Step 2: HANDOVER** §1 (thêm `sepay`), §3 (`sepay.go`), §4 (sandbox chỉ dev/test), §6 (tiền ra, thiếu STK, retry ~33 phút), §7 (provider đã code chưa bật tiền thật; đối soát tự động; S2; S3).
- [ ] **Step 3: RUNBOOK** playbook: bật SePay Test mode; đổi secret (xong trong ~33 phút, quá thì replay); IP allowlist (người phụ trách vận hành production, kiểm trang IP SePay hằng tháng + khi có thông báo, thêm IP mới trước gỡ cũ sau, ghi nhật ký thay đổi); rủi ro dùng chung STK; đối soát tay hằng ngày (bổ sung).
- [ ] **Step 4: openapi** `enum: [sandbox, sepay]`, sandbox chỉ dev/test, response `ignored`, body theo D14.
- [ ] **Step 5: Commit** `docs(escrow-service): ADR-037 SePay provider, handover and runbook`.
- [ ] **Step 6: UAT Test mode** (owner): TT10 khởi động với secret test; TT11 tiền vào đúng → tự "Đã thanh toán", tải được; TT12 sai số tiền → đơn `AWAITING_PAYMENT`, refund `REQUESTED` `amount_mismatch`; TT13 tiền ra → không đổi gì; TT14 đổi secret → 401 rồi retry thành công; TT15 endpoint trả 500 ba lần rồi nhận → trả đúng một lần; TT16 replay giao dịch đã thành công → `duplicate`.

**⏸ Checkpoint 2B.**

---

> **Số migration (ghi chú 05/11/2026, [ADR-038](../../decisions/038-verified-escrow-workflow.md) D12):** escrow đã có `0012_admin_read`, mà golang-migrate không áp version nhỏ hơn version hiện tại của DB. Vì vậy các số `0008`, `0009`, `0010`, `0011` ở Phần 3–5 dưới đây **không dùng được**. Khi tạo, lấy số lớn nhất đang có + 1 và giữ nguyên thứ tự S1 → S2 → S3. Bước thực thi refund của Phần 4 có thể chuyển sang executor của ADR-038 (01_DESIGN §4.4, câu hỏi O4), chờ owner chốt Checkpoint 2B.

# Phần 3 — S1 + D15 + D16 (migration `0008`, cần duyệt)

### Task 7

**S1:** `escrow.payments` thêm `provider_ref TEXT NULL CHECK (length(provider_ref) <= 64)` + partial index `WHERE provider_ref IS NOT NULL`. PG16 thêm cột nullable không default chỉ đổi metadata; code cũ vẫn chạy. Rollback: `DROP INDEX` + `DROP COLUMN` (mất các mã đã ghi, ghi trong `.down.sql`; rollback code trước).

**D15:** khi `InsertPayment` trùng, đọc `amount`, `received_at`, `raw_payload_hash` của dòng đã lưu; lệch `amount`/`received_at` → `kind=critical`, chỉ lệch hash → `kind=raw`; log `ALERT webhook payload mismatch provider=… txn=… kind=…` + metric `escrow_webhook_payload_mismatch_total{provider,kind}`; `FundResult.Mismatch string`. Không ghi bảng tiền.

**D16:** log từ chối chỉ gồm provider, reason (`bad_signature|missing_timestamp|stale_timestamp|bad_payload|unknown_provider|ignored_out|ignored_account`), IP, độ dài body, 8 ký tự đầu SHA-256 body, tuổi timestamp; metric `escrow_webhook_rejected_total{provider,reason}`.

- [ ] Test đỏ: `TestRepository_InsertPayment_StoresProviderRef`; `TestFund_SePayWebhook_ProviderRefStored`; `TestFund_Sandbox_ProviderRefNull`; `TestFund_SameTxnDifferentAmount_AlertsAndChangesNothing` (Duplicate, Mismatch "critical", số tiền payment, trạng thái đơn, số dòng ledger/refund/outbox không đổi, metric +1); `TestFund_SameTxnRawOnlyDiffers_WarnsAndChangesNothing`; `TestWebhook_RejectedLog_HasNoContentOrFullSignature`; migration up/down/up trên DB test.
- [ ] Code → xanh → E2E thêm `s6` (cùng `id`, số tiền khác, ký hợp lệ → `duplicate`, đơn và tiền giữ nguyên) → **86/86**.
- [ ] Commit `feat(escrow-service): store bank reference, alert on conflicting redelivery`.

**⏸ Checkpoint 3.**

# Phần 4 — S2 kiểm soát refund (migration `0009`, cần duyệt)

### Task 8

Luồng:
```
REQUESTED ─approve(A)─▶ APPROVED                                             (VND < 2.000.000)
REQUESTED ─approve(A)─▶ AWAITING_SECOND_APPROVAL ─approve(B≠A)─▶ APPROVED    (VND ≥ 2.000.000; AVAX theo Q15)
APPROVED ─claim(X)─▶ EXECUTING ─mark-executed(X, ref)─▶ REFUNDED
EXECUTING ─release(X)─▶ APPROVED      EXECUTING > 24h → cảnh báo → superadmin đối chiếu sao kê → mark thay | force-release (ghi chú bắt buộc)
```
Schema: mở rộng `CHECK refunds.status`; thêm `proposed_by/at`, `approved_by/at`, `claimed_by/at`, `resolution_note`; `CHECK (approved_by IS DISTINCT FROM proposed_by)` khi cần hai người; partial UNIQUE `executed_ref`. Cấu hình `REFUND_FOUR_EYES_MIN_VND=2000000`, so sánh **≥**. Chỉ người claim mới xem hướng dẫn (ghi `pii_access_log`) và mark; mark lặp cùng `ref` → 200, khác `ref` → 409. Nội dung CK hoàn tiền chứa 8 ký tự đầu refund id. Endpoint: `POST /admin/refunds/:id/{approve,claim,release,force-release}`. Dữ liệu cũ: `REQUESTED` giữ nguyên và phải qua duyệt; trước khi tạo UNIQUE, kiểm `executed_ref` trùng, có thì migration dừng. Rollback: đưa `AWAITING_SECOND_APPROVAL/APPROVED/EXECUTING` về `REQUESTED` (mất thông tin duyệt; phải không còn `EXECUTING`), khôi phục CHECK, xoá cột/index. Không dùng lại code dispute-service (khác service/schema), chỉ dùng mẫu.

- [ ] Test đỏ: `TestRefund_Below2M_SingleAdminApproves`; `TestRefund_Exactly2M_NeedsSecondApprover`; `TestRefund_SameAdminApprovesTwice_Forbidden`; `TestRefund_ClaimedByOther_InstructionsForbidden`; `TestRefund_TwoAdminsClaimConcurrently_OneWins`; `TestRefund_MarkExecutedSameRefTwice_Idempotent`; `TestRefund_MarkExecutedDifferentRef_Conflict`; `TestRefund_DuplicateExecutedRef_Rejected`; `TestRefund_Release_BackToApproved`; `TestRefund_StaleExecuting_ForceReleaseNeedsNote`; trigger tổng refund ≤ payment vẫn đúng.
- [ ] Code → xanh → E2E dispute favor_buyer ≥ 2M đi đủ hai người duyệt; cập nhật các check refund hiện có của `e2e_escrow.py`/`e2e_dispute.py`.
- [ ] RUNBOOK playbook hoàn tiền theo nguồn + `EXECUTING` treo. UAT TT17 (một admin không tự duyệt refund 2.000.000), TT18 (admin khác không xem được hướng dẫn refund người khác đã claim).
- [ ] Commit `feat(escrow-service): four-eyes refund approval and exactly-once execution`.

**⏸ Checkpoint 4.**

# Phần 5 — S3 mã hoá `description_raw` (migration `0010`, sau đó `0011`, mỗi cái duyệt riêng)

### Task 9: Khoá có phiên bản + ghi mới đã mã hoá

`escrow.payments` thêm `description_enc BYTEA NULL`, `seal_version SMALLINT NOT NULL DEFAULT 0` (0 = định dạng cũ: `ESCROW_DATA_KEY`, không AAD). Định dạng mới: AES-256-GCM, nonce ngẫu nhiên 96 bit, AAD = `"escrow.payments." + cột + ":" + payment_id`. Khoá: `ESCROW_DATA_KEYS="1:<b64>,2:<b64>"` + `ESCROW_DATA_KEY_ACTIVE` (Vault ở prod); `ESCROW_DATA_KEY` cũ = phiên bản 0. Ghi mới: `description_enc`, `description_raw` NULL; `payer_*` cũng theo phiên bản mới. Đọc: chỉ `GET /admin/payments/unmatched` và hướng dẫn hoàn tiền, đều ghi `pii_access_log` (mở rộng `subject` thêm `'payment'`). Rollback `0010`: phải chạy job giải mã ngược trước, rồi code cũ, rồi `.down.sql`.

- [ ] Test đỏ: `TestSeal_V1_AADMismatch_Fails`; `TestSeal_V0LegacyStillOpens`; `TestSeal_UnknownVersion_Error`; `TestFund_NewPayment_DescriptionEncryptedRawNull`; `TestUnmatched_DecryptsAndLogsAccess`; `TestConfig_ProductionMissingActiveKey_Refused`.
- [ ] Code → xanh → E2E `unmatched` vẫn hiện nội dung cho admin → commit `feat(escrow-service): versioned keys and encrypted transfer content`.

### Task 10: Backfill dữ liệu cũ + xoá cột

Job escrow-worker theo lô 500, chạy lại được: mã hoá `description_raw` → `description_enc`, NULL bản rõ, mã hoá lại `payer_*` theo khoá active; metric số dòng còn lại. Xoay khoá = thêm phiên bản, đổi active, chạy lại job, xoá khoá cũ khi không còn dòng. Migration `0011` (`DROP COLUMN description_raw`) chỉ khi metric = 0 và owner duyệt. Ghi chú: bản rõ cũ vẫn còn trong tuple chết tới VACUUM, trong WAL và backup; hết hạn theo chính sách backup. Job dọn `description_enc` sau N ngày: N do pháp lý quyết.

- [ ] Test đỏ: `TestBackfill_Resumable_Idempotent`; `TestRotate_AllRowsMoveToActiveVersion`.
- [ ] Code → xanh → commit `feat(escrow-worker): backfill and re-seal payment data`. `0011` commit riêng sau khi duyệt.

**⏸ Checkpoint 5.**

---

## Checklist production (trước khi nhận tiền thật)

**Kỹ thuật:** D1, D2', D14 chốt bằng bằng chứng · Phần 2B–5 xong, `0011` đã chạy · đối soát tự động (D13, Q3) · secret Live + `ESCROW_DATA_KEYS` trong Vault, Live ≠ Test · HTTPS chứng chỉ hợp lệ · cảnh báo: delivery Failed, `unmatched`, payload mismatch, chữ ký sai tăng đột biến, refund `EXECUTING` > 24h · Q14 đã quyết.

**Vận hành:** IP allowlist WAF có người phụ trách · webhook Money in + HMAC + Auto retry + tắt Skip-without-code · diễn tập RUNBOOK (đổi secret, replay, hoàn tiền theo nguồn, `EXECUTING` treo, xoay khoá) · đối soát tay hằng ngày (bổ sung).

**Kinh doanh / pháp lý (luật sư kết luận bằng văn bản; plan này không kết luận pháp lý):** mô hình nhận tiền (mô hình C) và NĐ 52/2024 (trung gian thanh toán, thu hộ/chi hộ) · chi trả freelancer, giữ tiền thời gian khiếu nại, hoàn tiền, trách nhiệm nền tảng, điều khoản sử dụng · STK đứng tên pháp nhân nào (Q6) · khấu trừ thuế thay NĐ 117/2025, hoá đơn · các nghĩa vụ chỉ có trong ghi chú nội bộ (đăng ký sàn, lưu dữ liệu tại VN, VNeID seller) · thời hạn lưu chứng từ/dữ liệu cá nhân (N của S3), `provider_ref` có là dữ liệu cá nhân không · đọc bản ký số NĐ 52/2024 · ADR mới cho go-live.

Mức xác minh pháp lý hiện có: NĐ 52/2024 — metadata (ban hành 15/05/2024, hiệu lực 01/07/2024) từ cổng nhà nước; nội dung điều khoản chỉ từ nguồn phụ. NĐ 117/2025 — hiệu lực 01/07/2025, nguồn phụ. NĐ 68/2026, 248/2026, 333/2026, 340/2025, 284, 320/2026 — chỉ ghi chú nội bộ.
