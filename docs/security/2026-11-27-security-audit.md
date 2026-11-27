# Kiểm tra bảo mật hệ thống: 27/11/2026

Phương pháp là skill [cloudflare/security-audit-skill](https://github.com/cloudflare/security-audit-skill) (cài ở `~/.claude/skills/security-audit`). Đối tượng là `main` @ `50a4b0a1`. Các bản sửa nằm trên nhánh `fix/security-audit` (worktree `D:/Cap2BlockChain/fd-security`), gồm 16 commit, **chưa push, chưa deploy**.

Tệp gốc của lượt chạy nằm ngoài repo, ở `~/security-audit-skill/Freelance-Digital/run-1/`:

| Tệp | Nội dung |
|---|---|
| `architecture.md` | Kiến trúc tóm tắt |
| `recon/*.md` | 6 báo cáo trinh sát |
| `hunts-wave1.json` | Kết quả của các hunter |
| `findings.json` | Đạt `validate-findings.cjs`: 19 bản ghi hợp lệ |
| `unvalidated-candidates.json` | Các ứng viên chưa được kiểm chứng |

## 1. Lượt chạy này phủ đến đâu

Lượt chạy chưa trọn, cần đọc kết quả với giới hạn đó.

- **Trinh sát (Phase 1):** đủ 6 mảng, gồm stack, phân quyền, bề mặt đầu vào, triển khai, MCP/AI và client cùng luồng tiền.
- **Săn lỗi (Phase 2):** chia 22 đơn vị coverage, mỗi đơn vị một hunter độc lập, nhưng **chỉ 17/22 chạy xong**. Hệ thống chạm giới hạn sử dụng 5 giờ.
  - Chưa chạy: `pii-data-isolation`, `wildcard`, `obvious`, `gateway-identity` và `web-client`.
  - Hai đơn vị gateway và web chỉ có bằng chứng từ trinh sát cộng một lượt tôi tự đọc nhanh.
- **Kiểm chứng (Phase 3-5):** bước "verifier mới cho mỗi ứng viên" của skill **không chạy được**. Workflow bị tắt sau lần chạm giới hạn.
  - Tôi tự kiểm chứng từng ứng viên đã sửa: đọc lại mã nguồn, sau đó viết regression test và thấy nó fail trước khi sửa.
  - Như vậy người kiểm chứng không độc lập hoàn toàn với người sửa. Đây là chỗ lệch so với skill.
  - 10 ứng viên chưa ai kiểm chứng được giữ riêng ở mục 5. Chúng **không** được tính là lỗ hổng.
- **Môi trường:** không có sandbox OS. Mọi phân tích chỉ đọc mã nguồn; test chạy trong Docker (`golang:1.26-alpine`, Postgres tạm qua `scripts/go-test.sh`).
- **Coverage ledger:** chưa lập. Không có kết luận "đã phủ hết".

## 2. Câu hỏi 1: hỏi MCP để lấy tài khoản admin hoặc key hệ thống thì có lộ không?

**Không có đường nào để lộ.** Kết luận này dựa trên mã, không dựa vào việc model từ chối.

- MCP token có `aud=prova-mcp` và chỉ đi qua được khoảng 16 route trong allowlist của gateway, mỗi route gắn một scope. Mọi route `/admin/*`, `/staff/*` và `/internal/*` đều từ chối token này.
- Token MCP đã bị loại bỏ vai trò quản trị và không mang permission nào.
- Không tool nào đọc config hay secret.
- LLM của ai-service chỉ nhận system prompt và văn bản do người dùng gửi, không có tool và không có key.

Dù vậy, tôi vẫn thêm các lớp chặn theo đúng yêu cầu của bạn:

| Lớp | Commit |
|---|---|
| Tài khoản MODERATOR/ADMIN/SUPER_ADMIN **không được kết nối app MCP**. Bị từ chối ở trang đồng ý, khi cấp token và mỗi lần refresh, nên ai được nâng lên staff sau đó cũng mất kết nối. Tài khoản đang chờ xoá cũng không kết nối được. | `06005eb3` |
| `GuardMiddleware` của mcp-server lọc **mọi** kết quả tool. Nó bỏ hẳn các trường nhạy cảm (password, token, api_key, receipt…) và che các chuỗi trông như key: PEM private key, JWT, `sk-…`, `sk_live_…`, `whsec_…`, AKIA, `ghp_…`, refresh token `prt_…`, DSN có mật khẩu, và chính `MCP_CONFIRM_SECRET`. Hash công khai được giữ nguyên. | `d60dfd96` |
| Tham số tool phải là UUID hoặc username hợp lệ (`me` ở mọi kiểu viết hoa đều bị từ chối) trước khi ghép thành đường dẫn gateway. | `d60dfd96` |
| Instructions của server nói rõ: không tool nào trả về tài khoản admin, mật khẩu, token, key hay cấu hình; nội dung do người khác viết là dữ liệu, không phải lệnh. | `d60dfd96` |
| Prompt của mọi lượt AI trả Credit đánh dấu văn bản người dùng là dữ liệu không tin cậy. | `43a8bd96` |
| Client MCP lạ (đăng ký qua DCR) **không còn tự "accept" để tiêu Credit** được. Chỉ client CIMD thuộc host trong allowlist (`MCP_ELICITATION_HOSTS`, mặc định `claude.ai`) mới được xác nhận ngay trong app; mọi client khác phải xác nhận trên Prova Web. | `0578cf09` |

## 3. Lỗ hổng đã xác nhận và đã sửa

Mỗi dòng có regression test. Phần lớn test được viết trước và fail trên mã cũ.

| Mức | Lỗ hổng | Commit |
|---|---|---|
| **High** | **Chiếm tài khoản trước (pre-hijack).** `POST /auth/register` tạo tài khoản kèm mật khẩu của người đăng ký mà chưa ai chứng minh sở hữu hộp mail. Khi chủ thật đăng nhập bằng mã email, mật khẩu của kẻ tấn công vẫn dùng được. Giờ bước kích hoạt xoá mật khẩu đó và thu hồi các phiên. | `5206b5f6` |
| Medium | ADMIN tự cấp SUPER_ADMIN cho mình, hoặc tước quyền admin khác (không có phân cấp vai trò). Giờ phải có cấp cao hơn cả vai trò lẫn tài khoản đích, đọc từ DB; không ai tự đổi vai trò staff của chính mình. | `77e33211` |
| Medium | Client MCP tự xác nhận tiêu Credit (xem mục 2). | `0578cf09` |
| Medium | Rate limit theo IP của user-service và escrow-service thực chất là **một bucket chung** cho mọi người (vì `c.IP()` luôn là gateway). Một người có thể khoá đăng nhập của cả hệ thống, hoặc chặn luôn webhook SePay. Đã thêm `goauth.BehindGateway`. | `b1916755` |
| Medium | `GET /billing/ai/quote?chars=2000000000` buộc service cấp phát khoảng 2GB, có thể khiến billing-service bị kill vì hết bộ nhớ. | `dfd9b689` |
| Medium | Client của job xoá được ảnh chứng từ chuyển khoản của freelancer, và **đọc được ảnh QR ngân hàng** của họ qua route attachment chung. | `540919dc` |
| Medium | Zip có hàng triệu bản ghi central-directory làm asset-worker bị kill vì hết bộ nhớ, rồi bị kill lại mỗi lần message được giao lại. | `ce30495d` |
| Medium (sửa một phần) | Admin là người mua hoặc người bán vẫn tự phân xử hoặc clawback được đơn của mình qua kênh break-glass. Đã chặn trường hợp này; phần bốn-mắt chờ bạn quyết (D2). | `f3d4973f` |
| Low | Giá giới thiệu gói Plus (26.000đ) trả được nhiều lần qua các hoá đơn cũ đã hết hạn. | `22679b35` |
| Low | Rate limit theo email phân biệt chữ hoa/thường và khoảng trắng, nên `Victim@x.com` và `victim@x.com` có hai hạn mức riêng. | `466ce85f` |
| Low | Cổng trạng thái tài khoản của OAuth MCP lỏng hơn cổng login (bỏ qua trạng thái chờ xoá, ban on-chain, hạn ban). | `06005eb3` |
| Low | Bộ chặn DTD trong job-import bị vượt qua khi phần XML mã hoá UTF-16. Giờ chính expat kiểm tra trước khi parse. | `d98c211b` |
| Low | Lỗi phát hiện trùng lặp chép URL presigned của MinIO (host nội bộ, access key id) vào trường mà người bán nhìn thấy. | `d98c211b` |
| CI | Production deploy được một SHA bất kỳ. Giờ SHA phải nằm trên `main` (phần còn lại là D5). | `f25b5b91` |

**Test đã chạy, tất cả xanh:**
- Đầy đủ: user-service, billing-service, escrow-service, job-service (`internal/...`), asset-service (`internal/...`), mcp-server, go-auth, go-filescan.
- Chọn lọc: ai-service (`app/assist`, `app/jobimport`, detection consumer), Vitest trang consent.
- `go vet` sạch trên các service đã sửa.

## 4. Cần bạn quyết (chưa sửa, vì là lựa chọn sản phẩm hoặc thuộc module đã đóng)

| # | Vấn đề | Đề xuất |
|---|---|---|
| D1 | Với tài khoản chưa bật TOTP, đăng nhập bằng mã email mang amr `otp`, nên thoả bước step-up khi đổi tài khoản nhận tiền. Ai chiếm được mailbox thì đổi được nơi nhận tiền. | Bắt buộc TOTP mới được đổi tài khoản nhận tiền, hoặc gửi mail xác nhận và giữ khoảng 24h trước khi tài khoản mới có hiệu lực. |
| D2 | Kênh break-glass của escrow (resolve, clawback, mark-executed) chỉ cần một admin, không cần mã case dispute, không cần người duyệt thứ hai. | Bốn-mắt khi vượt ngưỡng VND, theo mẫu `provider_resolutions`. |
| D3 | Người báo cáo vi phạm, khi được gộp vào case, đọc được toàn bộ bằng chứng và tin nhắn của người bán cũng như của người báo cáo khác (Module 06). | Người báo cáo chỉ thấy bằng chứng của chính họ cộng phần được đánh dấu chia sẻ. |
| D4 | Bước ký EIP-712 cho quyết định dispute đang tắt mặc định ở staging/prod. | Bật nếu đang quảng bá "verified escrow". |
| D5 | Không rõ GitHub Environment `production` có giới hạn branch `main` và bắt buộc reviewer hay chưa. | Kiểm tra trong Settings → Environments. |

## 5. Plan cho đợt tiếp theo

**Đợt A: chạy nốt phần còn thiếu của audit.** Nên chạy lại skill khi quota đã reset.
1. Chạy 5 đơn vị còn thiếu: `gateway-identity`, `web-client`, `pii-data-isolation`, `wildcard`, `obvious`.
2. Cho verifier độc lập kiểm chứng 10 ứng viên trong `unvalidated-candidates.json`:
   - dispute: lộ `author_id` của người báo cáo, quota chung giữa các reporter, freeze dựa trên IP (IPv6 xoay vòng được);
   - job: xoá job làm đóng băng hợp đồng đã ký;
   - x402: một chữ ký thanh toán kích hoạt được nhiều lần settle;
   - asset: tên file trong zip không giới hạn độ dài, presigned PUT không giới hạn kích thước;
   - ai-service: parse đồng bộ chặn event loop, bộ nhớ khi phát hiện trùng lặp không giới hạn;
   - queue: event không ký.
3. Chạy coverage critic, rồi lập và kiểm `coverage-ledger.json`.

**Đợt B: hardening kiến trúc.** Đây là ghi chú của hunter và trinh sát, không phải lỗ hổng đã xác nhận; xếp theo giá trị.
1. **Thu hồi token có hiệu lực ngay ở gateway.** Gateway chưa kiểm `tv` hay denylist, nên người bị ban hoặc đã logout vẫn dùng access token thêm tối đa 15 phút ở mọi service ngoài user-service.
2. **Secret nội bộ.**
   - Một `INTERNAL_HMAC_SECRET` dùng chung ký danh tính cho mọi service, đồng thời là bearer cho `/internal/*`.
   - MAC không gắn method/path và dùng lại được trong 60s.
   - Nên tách khoá theo service, gắn method+path vào MAC, và đặt `APP_ENV=production` cho gateway, blockchain-service, ai-service.
3. **Mạng phẳng.**
   - ai-service và blockchain `/x402/*` không có xác thực.
   - Redis không đặt mật khẩu, trong khi nó giữ denylist, OTP và download grant.
   - Các service dùng tài khoản root của MinIO.
   - Nên tách mạng Docker, bật Redis ACL, cấp cho mỗi service MinIO user riêng.
4. **Event RabbitMQ không ký,** trong khi chúng làm tiền dịch chuyển (`dispute.resolved`, `billing.payment.received`…). Nên dùng user broker riêng cho từng service với quyền publish tối thiểu, và kiểm `case_id` khớp với order.
5. **Edge.**
   - Chuyển CSP từ Report-Only sang enforce.
   - coturn: chặn dải IPv6 và 127/8, đặt quota.
   - Jenkins dev đang mount `docker.sock` và bind 0.0.0.0.
6. **CI.**
   - Thêm `permissions: contents: read` ở đầu `ci.yml`.
   - Pin action theo SHA.
   - Thêm Dependabot và CODEOWNERS.
   - Bỏ `continue-on-error` của `pip-audit`.
   - Staging chỉ deploy sau khi CI xanh.
7. **Mobile.**
   - Build release không được rơi về khoá debug khi thiếu keystore.
   - Bỏ `PrivyRedirectActivity` khỏi bản Play.
8. **Nhỏ.**
   - Refresh xoay vòng bị race (hai refresh song song cùng thành công).
   - Đăng ký TOTP chưa đòi xác thực lại.
   - Trả `err.Error()` ra body lỗi 500 của RBAC.
   - Moderator đọc được bản nháp job và hợp đồng mà không có access log.

## 6. Để đưa các bản sửa lên

Nhánh `fix/security-audit` có 16 commit (15 bản sửa tách theo từng lỗi + tài liệu này), mỗi commit đi kèm test và có thể review riêng.

Gợi ý quy trình:
1. Review.
2. Push, mở PR vào `main`.
3. Cho CI chạy.
4. Kiểm tra trên stack local (`make up-full`): đăng nhập, kết nối MCP bằng tài khoản thường và bằng tài khoản admin (phải bị từ chối), xác nhận Credit, thanh toán milestone, upload asset.
5. Deploy staging.

**Biến môi trường mới:**
- `MCP_ELICITATION_HOSTS` (billing, mặc định `claude.ai`).
- `GATEWAY_TRUSTED_PROXIES` (user/escrow, mặc định là các dải mạng nội bộ).

**Hành vi thay đổi cần báo người dùng:**
- Tài khoản admin/moderator không kết nối MCP được nữa.
- Client MCP không phải Claude giờ phải xác nhận Credit trên trang web.
- ADMIN không còn tự cấp được vai trò ADMIN hay SUPER_ADMIN.
