# IPFS/Pinata: chi phí, lựa chọn miễn phí, và nơi lưu file hiện tại

Ghi chú tra cứu ngày 29/10/2026. Giá lấy từ các nguồn bên thứ ba (danh sách ở cuối). Chưa đối chiếu được với trang giá chính thức của Pinata, nên kiểm tra lại trước khi chốt.

## Tóm tắt

- Hiện tại dự án **không dùng IPFS**. Mọi file đều nằm trên MinIO (private, có mã hoá) theo [ADR-003](decisions/003-asset-management-v2.md) Q4. Lúc đăng ký on-chain, trường `cid` gửi lên chain là chuỗi rỗng, và đây là cố ý ([registrar.go:147](../services/blockchain-service/internal/registrar/registrar.go#L147): *"CID empty: originals are private"*).
- Dòng "IPFS qua Pinata SDK" trong bảng tech stack của `CLAUDE.md` là thiết kế cũ ([ADR-001](decisions/001-code-ownership-detection-pipeline.md)) và chưa được cập nhật theo ADR-003.
- **Đề xuất:** giữ mã nguồn trên MinIO. Nếu cần IPFS cho đề tài, chỉ đưa **metadata công khai** lên (tên, mô tả, preview, hash) rồi ghi CID lên chain. Việc này cần một ADR mới.

## 1. Chi phí khi dùng IPFS/Pinata

IPFS chỉ là giao thức nên bản thân nó miễn phí. Tiền nằm ở chỗ **giữ cho file luôn online** (pin) và **băng thông tải về** qua gateway.

### Pinata

| Gói | Giá | Giới hạn |
|---|---|---|
| Free | 0 đ | 1 GB tổng dung lượng, 500 file, 10 GB băng thông gateway và 10.000 lượt request mỗi tháng, 1 gateway |
| Picnic | khoảng 20 USD/tháng | 1 TB lưu trữ, 500 GB băng thông, tới 1.000.000 request mỗi tháng; vượt mức tính thêm |
| Fiesta / Carnival | khoảng 100 / 500 USD/tháng | Dành cho quy mô lớn |
| Enterprise | Thoả thuận riêng | Có SLA, hạ tầng riêng |

Một số nguồn năm 2026 nói gói Free đã bị thu hẹp nhưng không đưa ra con số cụ thể.

### Các khoản tốn tiền

- Tiền giữ pin hàng tháng, kéo dài suốt thời gian còn bán tài sản.
- Băng thông mỗi lần người mua tải về. File code thường vài chục tới vài trăm MB, nên dễ vượt mức 10 GB của gói Free.
- Phí vượt mức (overage) khi quá giới hạn của gói.
- Công sức dev: tích hợp API, retry, theo dõi, viết ADR.

### Nguồn miễn phí (đủ cho demo, không đủ cho người dùng thật)

| Dịch vụ | Gói miễn phí | Ghi chú |
|---|---|---|
| Filebase | 5 GB (dùng chung cho object storage và IPFS), khoảng 500 file pin, 10 GB băng thông | Không cần thẻ. Một bài cũ ghi 1.000 file, có thể giới hạn đã giảm |
| Storacha (tên cũ là web3.storage) | Khoảng 5 GB lưu trữ, 5 GB băng thông | Có nguồn nói phải gắn thẻ; gói trả phí khoảng 10 USD/tháng cho 100 GB |
| Lighthouse | 5 GB, lưu trên Filecoin | Không cần thẻ |
| Pinata Free | 1 GB, 500 file | Như bảng ở trên |
| Tự chạy node IPFS (Kubo) | Phần mềm miễn phí | Tốn ổ đĩa, băng thông và công vận hành của server mình |

## 2. Những điều cần lưu ý

1. **IPFS là công khai.** Ai có CID là tải được file, và rất khó xoá hẳn vì node khác có thể đã giữ bản sao. Mã nguồn bắt buộc phải mã hoá trước khi đưa lên, và khoá giải mã vẫn phải nằm trên server của mình.
2. **Không gỡ được nội dung.** Khi có tranh chấp bản quyền hay vi phạm (Module 06), không thể gỡ file trên IPFS như đang làm được với MinIO.
3. **Pháp lý về nơi lưu dữ liệu.** Bản rà soát pháp lý trước đây của nhóm ghi NĐ 333 yêu cầu lưu dữ liệu tại Việt Nam, trong khi IPFS phân tán ra nhiều nước. Cần hỏi người tư vấn pháp lý.
4. **Gateway công cộng chậm và hay giới hạn tốc độ.** Muốn ổn định thì phải dùng gateway riêng, mà gateway riêng tính tiền theo băng thông.
5. **Phụ thuộc nhà cung cấp.** Ngừng trả tiền mà không có node nào khác pin thì file biến mất.

## 3. Người mua tải file về thế nào nếu dùng IPFS?

File trên IPFS là bản đã mã hoá, nên người mua cầm CID cũng không mở được. Quy trình vẫn phải là: server kiểm tra quyền → lấy file từ IPFS → giải mã → gửi cho người mua. Như vậy phần tải về **gần như y hệt hiện tại**, chỉ đổi nơi lấy file từ MinIO sang IPFS, mà lại chậm hơn và tốn thêm băng thông gateway.

## 4. File trong dự án hiện nằm ở đâu

Mọi file đều nằm trên **MinIO**, một kho lưu trữ tương thích S3 chạy trong Docker, dữ liệu nằm trong volume `minio-data` trên server. Tất cả bucket đều **private** (`mc anonymous set none` trong `docker-compose.yml`). Mỗi loại file đi qua một bucket "staging" (tự xoá sau 1 ngày) rồi mới vào bucket chính sau khi quét xong.

| Loại file | Luồng | Bucket chính | Bảo vệ |
|---|---|---|---|
| Source code của tài sản (.zip) | Trình duyệt tải thẳng lên `asset-staging` qua link ký sẵn (presigned), chia nhiều phần → worker quét ClamAV, chặn zip-bomb và đường dẫn độc → mã hoá | `asset-originals` | AES-256-GCM, mỗi tài sản một khoá riêng (DEK); DEK lại được bọc bằng một khoá chủ (KEK) |
| File đính kèm của job (tài liệu brief) | `job-staging` → ClamAV → mã hoá | `job-attachments` | Mã hoá AES-256 ([attachment_usecase.go:258](../services/job-service/internal/usecase/attachment_usecase.go#L258)). Chỉ người được phép mới xem; job có NDA thì phải ký NDA trước |
| File PDF NDA của job | Cùng luồng trên, đánh dấu `purpose=nda` | `job-attachments` | Chỉ phục vụ qua một endpoint NDA riêng, không lẫn với file brief |
| Bằng chứng tranh chấp | `dispute-staging` → quét → niêm phong | `dispute-evidence` | Mã hoá và niêm phong |
| Cập nhật tiến độ trên bảng task | Theo code đọc được, phần này lưu **đường link** (GitHub, Drive…), không lưu file lên server | Không có bucket | Chỉ kiểm tra URL hợp lệ |

### Người mua tải source code về như thế nào (hiện tại)

1. Người mua trả tiền qua VietQR, hệ thống ghi nhận quyền tải (entitlement).
2. Bấm Tải xuống → server kiểm tra người đó là chủ hoặc đã mua ([commerce_usecase.go:218](../services/asset-service/internal/usecase/commerce_usecase.go#L218)) → cấp link `/api/v1/downloads/<token>`, **hết hạn sau 5 phút và dùng tối đa 3 lần**.
3. Mở link thì server ghi log ai tải lúc nào, rồi **giải mã ngay khi đang gửi** về cho người mua. File gốc chưa mã hoá không bao giờ nằm trên đĩa.

Trước khi mua, người mua chỉ xem được cây thư mục và file README.

## Nguồn

- [How much does an IPFS Pinning Service Cost? (Pinata)](https://pinata.cloud/blog/how-much-does-an-ipfs-pinning-service-cost/)
- [Pinata IPFS Free Tier 2026: Limits, Pricing & What Changed](https://agentdeals.dev/vendor/pinata-ipfs)
- [free-tier-hub: pinata-ipfs-free](https://github.com/ePlus-DEV/free-tier-hub/issues/317)
- [Pinata Plans Pricing — apis.io](https://apis.io/plans/pinata/pinata-plans-pricing/)
- [Decentralized Storage Services — BlockEden](https://blockeden.xyz/blog/2025/09/23/decentralized-storage-services/)
- [The Best Pinata Alternatives in 2026 — Tarlo](https://tarlo.app/blog/pinata-alternative-2026/)
- [Filebase pricing](https://filebase.com/pricing/)
- [Is IPFS Storage Free? — Filebase](https://filebase.com/blog/is-ipfs-storage-free/)
- [IPFS Pinning Services Compared — Lighthouse](https://lighthouse.storage/blogs/IPFS%20Pinning%20Services%20Compared:%20Pinata,%20Filebase,%20Infura%20and%20Lighthouse)
- [Best IPFS Pinning Services and Storage Providers](https://mudassirkhan.me/ipfs)
