# Phân tích: Thuế, Hóa đơn VAT (doanh nghiệp) và lưu trữ KYC

> Ngày phân tích: 2026-10-02 · Nhánh `feature/module5-escrow-dual-rail`
> Phạm vi: đọc code + tài liệu trong repo. Không chạy hệ thống, không sửa code.
> Các điều luật nêu ở mục "Cần xác minh pháp lý" là kiến thức chung, **không** có trong `docs/rules and regulations/` — cần kế toán/luật sư xác nhận trước khi dựa vào.

## 1. Kết luận nhanh

| Câu hỏi | Trạng thái | Chi tiết |
|---|---|---|
| Thuế (VAT, TNCN, thuế sàn) | **Chưa triển khai** | Chỉ có `PlatformFee`. Không có trường/sổ cái/báo cáo thuế ở backend. Màn hình báo cáo thuế ở web là mock. |
| Xuất hóa đơn đỏ cho doanh nghiệp | **Chưa triển khai** | Không có MST, tên công ty, địa chỉ xuất hóa đơn, bảng `invoices`, hay tích hợp nhà cung cấp hóa đơn điện tử. |
| KYC lưu ở đâu | **Local (off-chain)**, không có gì lên blockchain | Ảnh giấy tờ: đĩa cục bộ, mã hóa AES-256-GCM. Metadata + kết quả OCR + hash: PostgreSQL. |
| Có dữ liệu cá nhân nào trên chain không | **Không** | Chain chỉ nhận Merkle root của hash sự kiện escrow và `AssetRegistry`. |

Hai điểm đáng chú ý nhất:
1. **KYC không chặn rút tiền/payout.** Trạng thái KYC chỉ được dispute-service dùng (đóng băng asset khi chủ bản quyền đã KYC báo cáo). Tính năng F06 "KYC theo cấp / hạn mức rút" chưa có.
2. **Kết quả OCR được lưu thô trong Postgres, kể cả số CCCD đầy đủ**, và vẫn còn sau khi ảnh gốc bị xóa. Spec nói giữ "ocr_result đã redact" — code không làm vậy (xem §3.3).

## 2. Thuế và hóa đơn

### 2.1 Hiện trạng (có bằng chứng)

- Tài liệu tự ghi nhận chưa làm: [scope-decision.md:88](../research/scope-decision.md#L88) ("F44 Hóa đơn/VAT … đã nhận diện, chưa triển khai"), [Luu_tru_ky_thuat…QR_Topup.md:35](../research/Luu_tru_ky_thuat_va_danh_gia_chi_phi_QR_Topup.md#L35) (M25 Ledger & Payout, F44: ❌ NOT IMPLEMENTED), [Ke_hoach_thuc_thi_M19_M20_M21…md:67](../research/Ke_hoach_thuc_thi_M19_M20_M21_Dual_Rail_Checkout.md#L67) (ngoài phạm vi), [PROVA_TONG_QUAN_DE_BAO_VE.md:446](../PROVA_TONG_QUAN_DE_BAO_VE.md#L446).
- Spec chức năng F44 chỉ mô tả ý định: [Kien_truc_He_thong_Feature_Module.md:381](../research/Kien_truc_He_thong_Feature_Module.md#L381) — hóa đơn cho người mua doanh nghiệp + báo cáo thu nhập người bán để kê khai TNCN. Ưu tiên `Important`, ghi chú "Bắt buộc pháp lý" (dòng 718).
- Đơn hàng chỉ có tiền, không có thuế: [order.go:55-66](../../services/escrow-service/internal/entity/order.go#L55) — `Amount`, `PlatformFee`, `HoldbackAmount`, `SellerNet`. Công thức tách tiền ở [money.go:14-39](../../services/escrow-service/internal/usecase/money.go#L14): `fee = amount × feeBps / 10000`; `seller_net = amount − fee`. Phí này **không tách VAT**.
- Sổ cái ([order.go](../../services/escrow-service/internal/entity/order.go), nhóm `Account*`) có `platform_revenue`, `seller_payable`, `holdback_liability`, `reserve_fund`… nhưng **không có** `vat_output_payable` hay `tax_withheld_payable`.
- Không tìm thấy trong migrations/entity: `tax_code`, `company`, `billing`, `legal_name`, `enterprise`. Người mua doanh nghiệp không có chỗ khai thông tin xuất hóa đơn.
- `Order.Currency` là `VND` hoặc `AVAX_WEI`. Đơn ví AVAX **không lưu tỷ giá quy đổi VND** → không đủ dữ liệu để lập hóa đơn (hóa đơn phải bằng VND).
- Web: [FinancialReportExportView.tsx](../../apps/web/app/components/workspace/FinancialReportExportView.tsx) là UI tĩnh — chỉ `useState`, khoảng ngày và "Statement ID: #PROVA-TAX-2025-05" hard-code (dòng 47, 494), không gọi API. [PricingPage.tsx:131](../../apps/web/app/components/landing/PricingPage.tsx#L131) quảng cáo "On-chain tax, bookkeeping & accounting export formats" — **tính năng chưa có phía sau**. Nên sửa lời quảng cáo hoặc gắn nhãn demo.
- Chi phí cổng thanh toán VietQR có "+ VAT" (tài liệu research) — đây là chi phí của nền tảng, không phải hóa đơn của nền tảng cho người dùng.

### 2.2 Ba dòng tiền thuế cần phân biệt

| # | Quan hệ | Ai xuất hóa đơn | Trạng thái |
|---|---|---|---|
| A | Phí sàn: nền tảng → seller (hoặc buyer) | Nền tảng (VAT trên `PlatformFee`) | Chưa có |
| B | Bán tài sản số: seller → buyer doanh nghiệp | Seller (nếu là doanh nghiệp/hộ kinh doanh) — nền tảng có thể hỗ trợ/ủy quyền | Chưa có |
| C | Thuế thu nhập của seller cá nhân | Seller tự kê khai, hoặc nền tảng khấu trừ/kê khai thay nếu có chức năng thanh toán | Chưa có (chỉ có ý tưởng F44 "báo cáo thu nhập") |

Hệ quả kiến trúc: mô hình hiện tại nền tảng **giữ tiền** (treasury, `escrow_liability`, payout thủ công — ADR-004 P8). Việc này làm câu hỏi C (nghĩa vụ khấu trừ/kê khai thay) trở nên thực sự có thể áp dụng, không chỉ là tùy chọn.

### 2.3 Đề xuất thiết kế (khi quyết định làm)

Đặt trong **escrow-service** (đã có sổ cái và `COMPLETED`), không tạo service mới; tuân thủ layered architecture và migration `golang-migrate`.

1. **Dữ liệu**: `escrow.billing_profiles` (buyer: loại cá nhân/doanh nghiệp, tên pháp lý, MST, địa chỉ, email nhận hóa đơn); `escrow.invoices` (order_id, loại A/B, số tiền chưa thuế, thuế suất, tiền thuế, trạng thái, mã tra cứu của nhà cung cấp, `replaces_invoice_id` cho hóa đơn điều chỉnh/thay thế). Thêm vào `orders`: `fx_rate_vnd` + `fx_rate_at` snapshot lúc tạo đơn ví AVAX.
2. **Sổ cái**: thêm `vat_output_payable` (và `tax_withheld_payable` nếu khấu trừ); tách `PlatformFee` thành phần chưa thuế + VAT trong cùng `SplitAmount` để vẫn thỏa `Fee + Holdback + Payout == Amount`.
3. **Thời điểm xuất**: khi `COMPLETED` (sau claim window), **không** khi tiền về — vì đơn còn có thể `REFUNDED`. Refund/dispute sau xuất phải sinh hóa đơn điều chỉnh, không sửa bản ghi cũ (nhất quán với event append-only).
4. **Nhà cung cấp hóa đơn điện tử**: dùng adapter qua outbox/RabbitMQ như `anchor.requested`, retry 3 lần backoff theo CLAUDE.md; lỗi xuất hóa đơn **không** chặn dòng tiền (cùng nguyên tắc với anchor).
5. **Báo cáo**: endpoint xuất CSV/PDF thu nhập theo kỳ cho seller (nguồn: sổ cái + invoices), thay thế mock ở web.
6. **PII**: MST/địa chỉ doanh nghiệp mã hóa cột như `account_number_enc` ([0003_payouts.up.sql:15](../../services/escrow-service/migrations/0003_payouts.up.sql#L15)) và ghi `pii_access_log` khi đọc. **Không đưa MST/tên lên chain hay vào event.**

### 2.4 Cần xác minh pháp lý (không có trong repo)

- Hóa đơn điện tử: Nghị định 123/2020/NĐ-CP, Thông tư 78/2021/TT-BTC và các văn bản sửa đổi mới (kiểm tra bản còn hiệu lực).
- Trách nhiệm của sàn TMĐT/nền tảng có chức năng thanh toán trong khấu trừ/kê khai thuế thay cho cá nhân bán hàng (Luật Quản lý thuế 2019 và nghị định hướng dẫn mới nhất; có thay đổi từ 2025–2026).
- Thuế suất/miễn thuế GTGT theo loại tài sản số (phần mềm, template, asset 3D…) và việc coi phí sàn là dịch vụ chịu VAT.
- Việc nhận AVAX/crypto làm phương tiện thanh toán hàng hóa tại Việt Nam và cách quy đổi VND (xem `law_Phân tích chuyên sâu các rủi ro pháp lý khi tích hợp USDT…md`).

## 3. KYC: lưu trữ

### 3.1 Sơ đồ

```
Client ──multipart──▶ user-service (KYCUsecase.Submit)
                        │ 1. magic-bytes + re-encode (xóa EXIF)      imaging.ProcessDocument
                        │ 2. sha256(ảnh đã chuẩn hóa)  ──────────────▶ kyc_submissions.doc_hashes (Postgres)
                        │ 3. AES-256-GCM (nonce‖ciphertext)
                        ▼
              Đĩa local KYC_DIR (/data/kyc-docs)   ← key: kyc/{account}/{submission}/{front|back|selfie}.jpg.enc
              (volume docker `kyc-data` / PVC helm RWO)

        Postgres: kyc_submissions (status, ocr_result, ocr_confidence, reviewed_by…) + profiles.kyc_status
        Outbox  : profile.kyc_submitted (chỉ KEY, không có bytes ảnh) → ai-service OCR
                  kyc.ocr_completed  → ai_passed / ai_flagged (ngưỡng 0.85)
                  admin.kyc_reviewed → Review(): đổi trạng thái + XÓA ảnh gốc
                  profile.kyc_reviewed → dispute-service (chỉ cờ verified true/false)
```

### 3.2 Chi tiết đã xác minh trong code

| Hạng mục | Thực tế | Nguồn |
|---|---|---|
| Nơi lưu ảnh | Đĩa local qua `storage.NewDisk(cfg.KYCDir, "")`, không có public URL, quyền `0700/0600` | [main.go:187](../../services/user-service/main.go#L187), [storage.go:41-62](../../services/user-service/internal/storage/storage.go#L41) |
| Mã hóa | AES-256-GCM, khóa `KYC_ENC_KEY` (32 byte base64). Bắt buộc ngoài `development`; dev dùng khóa tạm (mất khóa = không đọc được ảnh) | [kyc_usecase.go:137-143](../../services/user-service/internal/usecase/kyc_usecase.go#L137), [config.go:177-180](../../services/user-service/internal/config/config.go#L177), [main.go:175-182](../../services/user-service/main.go#L175) |
| DB | `kyc_submissions` (key ảnh, `ocr_result`, `ocr_confidence`, `status`, `doc_hashes` JSONB) | [0005_profile_module.up.sql:184](../../services/user-service/migrations/0005_profile_module.up.sql#L184), [0006_kyc_hashes.up.sql](../../services/user-service/migrations/0006_kyc_hashes.up.sql) |
| Retention | Xóa ảnh gốc ngay sau quyết định, **cả approve lẫn reject**; giữ `doc_hashes` | [kyc_usecase.go:326-328](../../services/user-service/internal/usecase/kyc_usecase.go#L326) |
| Giới hạn | 3 lần nộp / 24h / tài khoản, đếm bằng DB | [kyc_usecase.go:99-106](../../services/user-service/internal/usecase/kyc_usecase.go#L99) |
| Admin đọc ảnh | Giải mã trong service, **mỗi lần đọc ghi audit** `kyc.image_read` | [kyc_usecase.go:374-417](../../services/user-service/internal/usecase/kyc_usecase.go#L374) |
| Trả về client | Số CCCD che còn 4 số cuối; kiểu lạ bị che hoàn toàn (fail closed) | [kyc_usecase.go:205-239](../../services/user-service/internal/usecase/kyc_usecase.go#L205) |
| Sự kiện | Chỉ chứa key/ID; không có bytes ảnh | [kyc_usecase.go:158-163](../../services/user-service/internal/usecase/kyc_usecase.go#L158) |
| Hạ tầng | Docker volume `kyc-data`; Helm PVC `ReadWriteOnce` riêng (không scale ngang; ghi chú chờ S3/MinIO) | [docker-compose.yml:125-131](../../docker-compose.yml#L125), [pvc.yaml](../../infrastructure/helm/user-service/templates/pvc.yaml) |

### 3.3 Blockchain có liên quan không?

**Không.** Tìm `kyc` trong `contracts/` và blockchain-service: 0 kết quả. Thứ duy nhất lên chain:
- Merkle root của hash sự kiện đơn hàng (tx tự chuyển 0 AVAX, `data` = root 32 byte) — ADR-004, [004-escrow-dual-rail.md:166](../decisions/004-escrow-dual-rail.md#L166). Event chỉ chứa trạng thái + `evidence_hash` ([hashchain.go:21](../../services/escrow-service/internal/usecase/hashchain.go#L21)).
- `AssetRegistry` (hash nội dung asset, commitment) — không có danh tính.

Nên giữ như vậy: dữ liệu trên chain bất biến và công khai, mâu thuẫn với quyền xóa/rút lại dữ liệu cá nhân (Nghị định 13/2023, F63). Nếu sau này cần "bằng chứng đã KYC" trên chain, chỉ nên neo **hash có muối** hoặc cờ boolean, không bao giờ dữ liệu giấy tờ.

dispute-service chỉ giữ một bản chiếu `dispute.kyc_accounts(account_id, verified, reviewed_at)` ([violation.go:64](../../services/dispute-service/internal/repository/violation.go#L64), [violation_usecase.go:357](../../services/dispute-service/internal/usecase/violation_usecase.go#L357)) — không có PII.

### 3.4 Vấn đề và khoảng trống

| # | Mức | Vấn đề | Gợi ý |
|---|---|---|---|
| K1 | **Cao** | `HandleOCRCompleted` lưu `evt.Fields` thô ([kyc_usecase.go:264](../../services/user-service/internal/usecase/kyc_usecase.go#L264)); `redactOCR` chỉ che khi **trả ra ngoài**. Sau khi xóa ảnh, họ tên/số CCCD/ngày sinh đầy đủ vẫn nằm plaintext trong JSONB. Trái spec §6.4 bước 7 ("giữ hash + ocr_result đã redact"). | Redact (hoặc mã hóa cột) **trước khi lưu**, hoặc xóa `ocr_result.fields` khi `Review()`. Cần quyết định có phải giữ số CCCD đầy đủ vì lý do pháp lý không (xem K2). |
| K2 | **Cao** | Mâu thuẫn retention: code xóa ngay (retention 0), nhưng tài liệu pháp lý trong repo nói nghĩa vụ AML/KYC thường yêu cầu lưu hồ sơ 5–10 năm (`law_…USDT…md:28`) và F63 nói giữ hóa đơn theo luật kế toán. | Chốt chính sách: dữ liệu nào giữ (trường trích xuất, mã hóa) bao lâu, ảnh gốc xóa. Ghi thành ADR. |
| K3 | Cao | KYC **không gating payout/rút tiền**; chỉ có 4 trạng thái `none/pending/approved/rejected`, không có cấp bậc/hạn mức. escrow-service không tham chiếu KYC. F06 chưa làm. | Thêm bản chiếu `kyc_status` vào escrow (cùng pattern dispute-service) và chặn/giới hạn `payout` khi chưa `approved`. |
| K4 | Trung bình | Chưa có quản lý dữ liệu cá nhân (xem/tải/xóa) cho KYC và payout account; không tìm thấy endpoint tương ứng. | Làm cùng F63. |
| K5 | Trung bình | Chống một giấy tờ nhiều tài khoản (ví dụ F06) chưa làm: `doc_hashes` là hash ảnh, không so khớp theo số giấy tờ, và không thấy index/tra cứu. Hash ảnh khác nhau mỗi lần chụp nên không dùng được cho việc này. | Lưu HMAC (khóa riêng) của số CCCD đã chuẩn hóa, UNIQUE. |
| K6 | Trung bình | Lưu trên một ổ đĩa/PVC RWO: không scale ngang, không có sao lưu/DR đã mô tả; mất `KYC_ENC_KEY` làm hỏng mọi ảnh đang chờ duyệt. Spec yêu cầu signed URL TTL 60s trên bucket S3 — hiện thay bằng giải mã trong service. | Chuyển S3/MinIO + SSE khi lên production; quản lý khóa bằng Vault; có quy trình xoay khóa. |
| K7 | Thấp | Xóa ảnh là best-effort, không retry ([kyc_usecase.go:332-344](../../services/user-service/internal/usecase/kyc_usecase.go#L332)); lỗi xóa để lại ảnh mã hóa mồ côi. | Job quét định kỳ ảnh của submission đã quyết định. |
| K8 | Thấp | Web `KycVerificationView.tsx` còn dữ liệu mẫu (`setTimeout`, "mock document drop"), chưa chắc nối API thật. | Kiểm tra trước khi demo như tính năng thật. |

### 3.5 Các dữ liệu nhạy cảm local khác (liên quan thuế/thanh toán)

- Số tài khoản ngân hàng seller: `escrow.payout_accounts.account_number_enc` (AES-256-GCM, khóa `ESCROW_DATA_KEY`), chỉ giữ 4 số cuối ở dạng rõ; bản rõ chỉ có ở endpoint admin `/instructions` và mỗi lần đọc ghi `escrow.pii_access_log` (append-only) — [0003_payouts.up.sql](../../services/escrow-service/migrations/0003_payouts.up.sql), ADR-004 dòng 148.
- Đây là mẫu tốt để tái dùng cho MST/thông tin hóa đơn (§2.3).

## 4. Việc nên làm theo thứ tự

1. **Quyết định chính sách** (ADR mới): retention KYC (K2), nền tảng có khấu trừ/kê khai thuế thay seller hay không, VAT trên phí sàn. Cần ý kiến kế toán/luật sư.
2. **Sửa K1** (rẻ, rủi ro PII cao nhất): không lưu OCR thô sau duyệt.
3. **Gating payout theo KYC** (K3) — nhỏ, nối hai service qua event có sẵn `profile.kyc_reviewed`.
4. **Hóa đơn/thuế** theo §2.3: bắt đầu từ `fx_rate` snapshot và tách VAT trong `SplitAmount` (dữ liệu không thể bổ sung lại sau này cho đơn đã tạo).
5. Gỡ/ghi chú lời quảng cáo thuế ở `PricingPage.tsx` và nhãn "demo" cho `FinancialReportExportView` cho đến khi có backend.

> Nếu đây là phạm vi luận văn/Eureka (xem `scope-decision.md`), mục 4.4 có thể tiếp tục để ở "đã nhận diện, chưa triển khai"; mục 4.2–4.3 và 4.5 vẫn nên làm vì ảnh hưởng độ tin cậy khi demo.
