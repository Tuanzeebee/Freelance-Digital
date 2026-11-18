# Báo vấn đề đơn hàng: bằng chứng trong form + khiếu nại sau hoàn tất

- **Ngày:** 17/11/2026 · **Nhánh:** `feature/order-claims` (từ `origin/main` 7f905cce)
- **Quyết định:** ADR-053 (viết ở P4). Thực hiện ADR-038 D8 và `docs/escrow/01_DESIGN.md` §8 (P7), chưa từng được code.
- **Đọc trước khi sửa:** `services/escrow-service/HANDOVER.md`, `services/dispute-service/HANDOVER.md`, ADR-006, ADR-038, ADR-051.
- **Owner đã duyệt (17/11):** Phần 1 (UX), Phần 2 (backend, giữ holdback 10%), Phần 3 (upload + kế hoạch).

## 1. Vấn đề

1. Form khiếu nại (`DisputeForm`, ADR-051 D6) không đính kèm được bằng chứng. Người mua chỉ nộp được ở trang vụ việc sau khi vụ đã mở.
2. Sau "Xác nhận đã nhận" đơn thành `COMPLETED` và nút khiếu nại biến mất. Lỗi chỉ lộ ra khi dùng thật (sau 2, 5, 7 ngày) thì người mua không còn đường nào ngoài báo cáo vi phạm.
3. Nhãn "Xác nhận đã nhận" không nói rằng bấm là chuyển tiền cho người bán.

## 2. Mục tiêu và ranh giới

- Người mua không mất quyền phản ánh vì đã xác nhận: có **khiếu nại sau hoàn tất trong 14 ngày** kể từ `orders.completed_at`, 1 lần mỗi đơn.
- Tiền hoàn sau hoàn tất **chỉ lấy từ holdback** (mặc định 10% `seller_net`, giữ 30 ngày, bảng `claim_window_policy`). Không có nợ người bán, không lấy từ quỹ dự phòng.
- Bằng chứng (ảnh, video, PDF, TXT/LOG, ZIP) đính kèm ngay trong form, cho cả hai giai đoạn.
- **Ngoài phạm vi:** rail `ONCHAIN_WALLET` (ADR-011), bù vượt holdback, giao bản sửa và kiểm bản sửa (P6), mục "mong muốn giải quyết" có cấu trúc (người mua ghi trong mô tả; người bán vẫn chọn hoàn tiền / đề nghị sửa / phản đối).
- Mã độc hoặc vi phạm bản quyền sau 14 ngày: dùng báo cáo vi phạm (ADR-006, gửi bất cứ lúc nào). Không đổi.

## 3. Trải nghiệm người mua (web)

Trang chi tiết đơn (`OrderEscrowDetail`, "Đơn hàng của tôi") là nơi duy nhất xử lý vấn đề của đơn. `CheckoutPanel` bỏ nút khiếu nại và form; chỉ còn nút "Xác nhận hoàn tất" và link "Xem đơn hàng".

**Giai đoạn 1, `CLAIM_WINDOW`:**
- Nút "Xác nhận đã nhận" → **"Xác nhận hoàn tất"**; "Khiếu nại" → **"Báo vấn đề"**.
- Dòng phụ: *"Xác nhận hoàn tất sẽ chuyển tiền cho người bán. Nếu sau đó mới phát hiện lỗi, bạn vẫn báo được trong 14 ngày."* Số ngày lấy từ server (`post_release_claim_days` của đơn), không ghi cứng.
- Đếm ngược hạn kiểm tra giữ nguyên.

**Giai đoạn 2, `COMPLETED`:**
- Khối **"Quyền lợi sau mua"**: còn N ngày, hoàn tối đa X đ, nút **"Báo lỗi sau mua"**.
- `post_release.available = false` (hết hạn, không còn holdback, rail ví): ẩn nút, hiện *"Đã hết thời hạn báo lỗi. Nếu có mã độc hoặc vi phạm bản quyền, hãy dùng Báo cáo vi phạm ở trang tài sản."* kèm link.
- Đã có claim: hiện trạng thái claim và link tới vụ việc thay cho nút.

**Form "Báo vấn đề"** (`DisputeForm` mở rộng, dùng chung hai giai đoạn):
1. Loại vấn đề: giữ 7 loại `DISPUTE_CATEGORIES`.
2. Mô tả 10–2000 ký tự, placeholder gợi ý bước tái hiện và kết quả mong đợi.
3. Bằng chứng: chọn hoặc kéo thả, không bắt buộc. Kiểm trên trình duyệt: ≤ 10 file, ≤ 50 MB/file, đuôi `png jpg jpeg gif webp mp4 webm mov pdf txt log zip`. Ảnh có thumbnail; bỏ từng file được.
4. Chỉ giai đoạn 2: số tiền muốn hoàn, mặc định = `post_release.max_amount`, 1 ≤ số ≤ max.
5. Tick "tôi hiểu quy định", nút "Gửi".

## 4. Upload bằng chứng

1. Gửi: giai đoạn 1 `POST /orders/:id/dispute {category, reason}`, giai đoạn 2 `POST /orders/:id/claims {category, reason, requested_amount}`.
2. Web hỏi `useMyCases(orderId)` mỗi 1 s, tối đa 20 s, tới khi có case của đơn.
3. Upload tuần tự bằng `uploadEvidenceFile` có sẵn (`lib/cases.ts`); mỗi file một trạng thái: đang tải / đang quét / xong / lỗi.
4. Xong thì mở trang vụ việc (`onOpenCase`).
5. Hết 20 s, lỗi upload, hoặc đóng tab: khiếu nại vẫn đã mở. Web báo *"Khiếu nại đã gửi; một số bằng chứng chưa tải lên được, hãy nộp lại ở mục Bằng chứng của vụ."* File không bao giờ chặn việc mở khiếu nại.

Server giữ nguyên: kiểm MIME thật từ nội dung, ClamAV, AES-256-GCM, `EVIDENCE_MAX_BYTES`, `EVIDENCE_MAX_FILES`. Không đổi backend evidence.

## 5. escrow-service (P1)

**Migration 0018:**
- `escrow.post_release_claims(order_id UUID PK REFERENCES orders, currency, requested_amount NUMERIC(78,0) CHECK > 0, approved_amount NUMERIC(78,0) NULL CHECK ≥ 0, category TEXT, reason TEXT, status TEXT CHECK IN ('OPEN','UPHELD','REJECTED','WITHDRAWN'), case_id UUID NULL, created_at, resolved_at NULL)`, index theo `status`.
- `refunds.reason` CHECK thêm `post_release_claim`.
- Grant `admin_read` view cho bảng mới (ADR-036).

**Config:** `POST_RELEASE_CLAIM_DAYS` mặc định 14 (`// DECISION-Q7`). Không kiểm với `holdback_days` lúc khởi động (giá trị chụp theo từng đơn); holdback đã nhả thì endpoint trả `NO_HOLDBACK`.

**`POST /orders/:id/claims`** (buyer, rate limit như `/dispute`). Một transaction:
- khoá đơn; phải là buyer (403), `COMPLETED` và `rail = FIAT_QR` (409 `INVALID_STATE`), `now ≤ completed_at + POST_RELEASE_CLAIM_DAYS` (409 `CLAIM_WINDOW_OVER`);
- khoá holdback; `HELD` và còn `amount > 0`, không ghim bởi violation (`clawback_pending`) (409 `NO_HOLDBACK`);
- claim đã có (409 `ALREADY_CLAIMED`, kể cả đã đóng);
- `1 ≤ requested_amount ≤ holdback còn lại`, category thuộc danh sách, reason 10–2000 rune (400);
- insert claim `OPEN`, `appendNote` vào hash chain, outbox `escrow.claim_opened {order_id, buyer_id, seller_id, asset_id, currency, requested_amount, max_amount, category, reason}`. Trả 201.

**`POST /orders/:id/dispute`** trên đơn `COMPLETED` còn hạn claim: 409 `USE_POST_RELEASE_CLAIM`. Hết hạn giữ lỗi cũ.

**`ReleaseDueHoldbacks`** bỏ qua holdback có claim `OPEN`. Claim đóng sau hạn nhả thì lần chạy kế tiếp nhả.

**`ApplyDisputeResolved` / `ApplyDisputeWithdrawn`** đọc trường `kind` có sẵn của `caseMessage`. Với `post_release` (đơn vẫn `COMPLETED`, không gọi `transition`):
- `favor_buyer` và `amount > 0`: `clawback(min(amount, holdback còn lại))` chỉ từ holdback (phần reserve = 0, khẳng định bằng test) + refund lý do `post_release_claim`; claim `UPHELD`, `approved_amount`. Quyền tải giữ nguyên.
- `favor_seller` hoặc `amount = 0`: `REJECTED`.
- withdrawn: `WITHDRAWN`.
- claim không còn `OPEN`: bỏ qua (event đến hai lần). Mỗi nhánh `appendNote`.
- `clawback()` hiện lấy phần thiếu từ reserve; nhánh này truyền số đã kẹp nên reserve luôn 0.

**Đơn hàng trả thêm** `post_release: {available, deadline, max_amount, claim_days, claim: {status, requested_amount, approved_amount} | null}` cho buyer.

## 6. dispute-service và notification-service (P2)

**Migration 0010:** `cases.kind` CHECK thêm `post_release`; `one_open_dispute_per_order` gồm cả `post_release`. Cột tiền có sẵn `cases.amount` giữ `requested_amount` (số `accept_refund` trả). Thêm `cases.max_amount NUMERIC(78,0) NULL`, CHECK `(kind = 'post_release') = (max_amount IS NOT NULL)` và `amount ≤ max_amount`: holdback còn lại lúc mở claim, trần cho quyết định của staff (escrow vẫn kẹp lại theo holdback lúc áp).

**Consumer `escrow.claim_opened`** (queue `dispute-service.escrow`): mở case `post_release`, idempotent theo `order_id`. Quy trình như `order_dispute`:
- người bán 72 h (`RESPONSE_WINDOW`): `accept_refund` = hoàn đúng `requested_amount`; offer fix; contest; im lặng → ANALYZING/IN_REVIEW;
- rule tự động R1/R2/R3 **không áp** cho `post_release` (người mua đã dùng file; quyết định cần người);
- staff quyết `amount` trong `[0, max_amount]`, **luôn four-eyes** bất kể `MODERATOR_MAX_VND`; chữ ký EIP-712 dùng trường `amount` có sẵn (không đổi domain `version`);
- appeal window và appeal như hiện có.

**`dispute.resolved`** thêm `amount` (chuỗi số nguyên; `kind` đã có). Chỉ thêm trường. `buyer_history` (ADR-051 D7) đếm cả `post_release`.

**notification-service:** dùng event `dispute.*` có sẵn; câu chữ theo `kind` ("Người mua báo lỗi sau mua cho đơn …"). Vẫn chỉ mã vụ và enum (ADR-051 D2).

**Console staff:** case `post_release` có ô số tiền (0 → max, mặc định số người mua yêu cầu), hiện "đã hoàn tất ngày …" và holdback còn lại.

## 7. Lỗi và bảo mật

- Mọi kiểm quyền ở server; web chỉ ẩn nút.
- Số tiền là chuỗi số nguyên, Go `*big.Int`, không float.
- Lỗi wrap kèm context; không log mô tả hay tên file của người mua.
- Event lặp và race giữa claim với `ReleaseDueHoldbacks` giải bằng khoá hàng holdback trong cùng transaction.

## 8. Kế hoạch và kiểm chứng (dừng chờ duyệt sau mỗi phần)

| Phần | Nội dung | Kiểm chứng |
|---|---|---|
| P1 | escrow-service (mục 5) | Unit usecase ≥ 80%; integration Postgres thật: hết hạn, không holdback, claim thứ hai, holdback bị ghim, event lặp, không vượt holdback, `ReleaseDueHoldbacks` bỏ qua claim mở |
| P2 | dispute + notification + console API (mục 6) | Unit + integration; four-eyes bắt buộc; chữ ký có amount; thông báo theo `kind` |
| P3 | web (mục 3, 4) + console staff | Vitest: hai giai đoạn, nhãn, form + file + số tiền, upload/hết giờ/lỗi; tsc, lint |
| P4 | E2E p3e2e + ADR-053 + HANDOVER M05/M06 + CLAUDE.md | E2E: mua → xác nhận → báo lỗi sau mua kèm ảnh → seller im lặng → hai staff duyệt 50% holdback → refund `post_release_claim`; claim lần 2 → 409; CI local |
