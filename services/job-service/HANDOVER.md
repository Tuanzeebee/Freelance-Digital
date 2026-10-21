# Module Job Posting — job-service: Handover

> **Trạng thái:** XONG phần code và kiểm chứng (Task 0–19, ngày 15/10/2026): go-filescan + vá ClamAV/RTLO, job-service (job, file đính kèm, kiểm duyệt, proposal tối thiểu D13), AI Matching (match card -> ai-service -> `POST /matching/match`), nối UI (wizard, quản lý job, bảng job freelancer, gợi ý/matching). Đợt sửa sau review cuối (C1, I1–I5, M1–M10, ruling 38–42) xong cùng ngày, xem mục 5b. Chờ **CHECKPOINT CUỐI** của người dùng: dòng "Module đã hoàn tất" trong `CLAUDE.md` CHƯA thêm (cần người dùng duyệt), chưa merge. Sửa dòng này mỗi khi xong một phần.
> **Luồng A P0 (job bảo mật, [ADR-012](../../docs/decisions/012-job-confidentiality.md), 18/10/2026):** code và kiểm chứng XONG trên nhánh `feature/luong-a-p0` (Task 1–10, số liệu mục 5a). Chờ **CHECKPOINT P0** của owner: chạy tay UAT U1–U15 (mục 9, chưa ai chạy) và duyệt ADR-012 (đang Proposed). `nda-v1` là bản demo, chưa qua luật sư. Chưa merge; P1 chưa có plan. Review cuối nhánh tìm 4 lỗi Important (I1–I4) và 6 Minor (M1–M6), đã sửa hết trong một đợt ngày 18/10/2026 (nguyên tắc 16–18, 20–21; số liệu đo lại ở mục 5a).
> **Đợt 0 thông báo ([ADR-015](../../docs/decisions/015-notifications-outbox-websocket-auth.md), 20/10/2026):** code và kiểm chứng XONG trên nhánh `feature/notifications` (outbox `job.outbox`, relay, ba sự kiện `job.*`; nguyên tắc 29–30; e2e_job 74/74). Chờ owner duyệt ADR-015 (đang Proposed) và chạy tay UAT U23–U27 (mục 9). Chưa push, chưa merge.
> **Đợt 2 phần A ([ADR-017](../../docs/decisions/017-contracts-nda-lock-chain.md), 21/10/2026):** code và kiểm chứng XONG trên nhánh `feature/contracts-dot2` (từ `develop` `c134bd7`): hợp đồng client–freelancer không có tiền, khoá NDA theo hợp đồng, hash chain neo lên Avalanche (Anvil trong E2E), màn Hợp đồng ở web; nguyên tắc 35–44; e2e_job 110/110. Owner duyệt phần A ngày 21/10 (ADR-017 Accepted); UAT U36–U42 (mục 9) chưa chạy. Phần B (bảng task) chưa bắt đầu, plan chờ owner duyệt. Chưa push, chưa merge.
> **Đợt 2 phần B ([ADR-018](../../docs/decisions/018-task-board.md), 21/10/2026):** code và kiểm chứng XONG trên nhánh `feature/contracts-dot2` (tiếp phần A): bảng task kiểu Trello cho hợp đồng đã ký (freelancer sửa, client và moderator chỉ đọc), `board_events` là nguồn thứ bảy của hash chain, tin `board.changed` đẩy qua WebSocket; nguyên tắc 45–50; e2e_job 122/122. Chờ owner duyệt ADR-018 (đang Proposed) và chạy tay UAT U43–U50 (mục 9). Chưa push, chưa merge.
> **Đọc file này trước** khi sửa bất cứ gì liên quan tới job, file đính kèm của job, link Figma/link bị gắn cờ, khoá đăng job (`POSTING_BLOCKED`) hay hàng chờ kiểm duyệt job, mức hiển thị job (`visibility`), NDA hay log truy cập, dù người sửa là người hay AI.
> Tài liệu liên quan:
> - Quyết định: [ADR-008](../../docs/decisions/008-job-posting.md). Phần nào xung đột thì ADR thắng.
> - Job bảo mật (Luồng A P0): [ADR-012](../../docs/decisions/012-job-confidentiality.md), [spec](../../docs/superpowers/specs/2026-10-15-job-contract-escrow-rights-design.md) §4, [plan](../../docs/superpowers/plans/2026-10-18-luong-a-p0-confidential-jobs.md) (Phụ lục A là kịch bản UAT).
> - Thông báo (Đợt 0): [ADR-015](../../docs/decisions/015-notifications-outbox-websocket-auth.md), [spec](../../docs/superpowers/specs/2026-10-19-dot0-thong-bao-design.md), [README notification-service](../notification-service/README.md).
> - Hợp đồng, khoá NDA, hash chain (Đợt 2 phần A): [ADR-017](../../docs/decisions/017-contracts-nda-lock-chain.md), [spec](../../docs/superpowers/specs/2026-10-21-dot2-hop-dong-design.md), [plan](../../docs/superpowers/plans/2026-10-21-dot2-hop-dong.md).
> - Bảng task (Đợt 2 phần B): [ADR-018](../../docs/decisions/018-task-board.md), [plan](../../docs/superpowers/plans/2026-10-21-dot2-phan-b-bang-task.md) (bảng quyết định B1–B16 và giới hạn), [spec](../../docs/superpowers/specs/2026-10-21-dot2-hop-dong-design.md) §7.
> - Phân tích gốc: [Phan_tich_Plan_Dang_Job.md](../../docs/research/Phan_tich_Plan_Dang_Job.md) (§9 an toàn file và link).
> - Kế hoạch: [2026-10-13-job-posting.md](../../docs/superpowers/plans/2026-10-13-job-posting.md).
> - Package quét file dùng chung: [`packages/go-filescan`](../../packages/go-filescan).
> - E2E: [asset-service/test/e2e](../asset-service/test/e2e/README.md) (`e2e_job.py`).
> - Khuôn của file này: [dispute-service/HANDOVER.md](../dispute-service/HANDOVER.md).

---

## 1. Nguyên tắc không được phá

1. **Không file nào tự PASS (fail-closed).** Một file chỉ thành `clean` sau khi: khớp size + SHA-256 đã khai, qua `filescan.Inspect` (đuôi + magic byte + luật zip/docx/PDF), được clamd trả "sạch", và bản **đã mã hoá** nằm trong bucket `job-attachments`. clamd lỗi, hết giờ hay không với tới được ⇒ file **giữ `pending`**, API trả 503 `SCAN_UNAVAILABLE`. Không có nhánh nào ghi `clean` khi chưa quét. Đã thử tay trên stack E2E: dừng ClamAV ⇒ `complete` 503, DB `pending`, publish 409 `ATTACHMENTS_PENDING`, khách tải 404; bật lại ⇒ `complete` 200 `clean`.
2. **Inspection chạy trước clamd.** File bị `Inspect` từ chối (`type_mismatch`, `archive`, `macro`, `active_content`) không bao giờ tới clamd. File bị từ chối: **bytes bị bỏ, hàng DB giữ lại** làm bản ghi strike. File `rejected` không bao giờ hiện cho freelancer hay khách, và `Content` của nó là 404 cho **mọi người, kể cả chủ job**.
3. **Strike chỉ tính verdict malware lúc upload.** `CountStrikes` đếm file `infected` (chỉ `infected`, ruling 39: `heuristic` là "không kiểm tra được an toàn", vẫn `rejected` nhưng không phải strike) mà `coalesce(scanned_at, created_at) < created_at + RescanAfter`. Verdict của lần quét lại (chỉ xảy ra khi lần quét cuối đã quá `RescanAfter` = 168h, tức là chữ ký mới bắt được file cũ) **không phải strike**. File đã bị chủ job xoá **vẫn tính**. Verdict không có `scanned_at` vẫn tính (fail-safe). Đủ `STRIKE_LIMIT` (2) trong `STRIKE_WINDOW` (720h) ⇒ 403 `POSTING_BLOCKED` ở tạo nháp, publish và xin link upload. `heuristic`/`type_mismatch`/`archive`/`macro`/`active_content`/`size` **không** là strike. Quét lại mà ClamAV trả `Heuristics.Limits.*` (quét không xong) ⇒ 503 `SCAN_UNAVAILABLE`, file giữ `clean` và bản mã (ruling 41).
4. **Cờ kiểm duyệt ẩn với người không phải chủ job hay moderator.** `publicJob` che `flags`/`flagged_at` bằng field rỗng `omitempty` nên JSON của khách **không có key** (không phải `null`). Đừng trả thẳng `entity.Job` cho người khác ở bất kỳ route mới nào; đi qua `toView`/`toPage`. Cờ tính lại ở **mỗi lần sửa**, kể cả job đã `open` (`applyInput` → `LinkFlags`); `flagged_at` giữ lần gắn cờ đầu tiên (`markFlagged`).
5. **Cổng tải file và cổng quét.** Tải file cần **tài khoản đã đăng nhập** bất kỳ (gateway RequireAuth, ruling 40; khách vẫn thấy danh sách file); với job `nda` mà người tải chưa ký thì 403 `NDA_REQUIRED` (Q7), không phải 404. Tối đa `maxDownloads = 4` lượt tải và `maxScans = 2` lượt `Complete` đồng thời **mỗi process**, vì mỗi lượt giữ cả file (≤ 50MB) trong RAM (ngân sách bộ nhớ ở mục 5b). Hết slot ⇒ 503 (dùng chung mã `SCAN_UNAVAILABLE`; web và E2E tự thử lại). Slot chỉ lấy **sau khi** id hợp lệ (`TestAttachmentContent_BadIDs_DoNotTakeASlot`, `TestCompleteAttachment_AllSlotsBusy_503ScanUnavailable`). Tải về luôn là `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`; `.docx` lấy MIME theo tên vì sniffer coi nó là zip.
6. **Cửa sổ upload 24h.** Link PUT sống 15 phút (`ATTACH_UPLOAD_TTL`), nhưng `Complete` còn được gọi tới 24h sau `Submit` (bucket staging tự xoá object sau 1 ngày). Quá 24h ⇒ `ErrUploadMismatch` (400 `VALIDATION_ERROR`, "upload window expired"). Size/hash lệch cũng trả mã này và **để file `pending`** để client PUT lại trong lúc link còn hạn.
7. **`RescanAfter` / `StrikeLimit` / `StrikeWindow` phải dương, nếu không constructor `panic`** (`mustStrikeSettings`, gọi trong cả `NewJobUsecase` và `NewAttachmentUsecase`). Giá trị 0 sẽ âm thầm tắt khoá đăng job, hoặc biến mọi verdict thành "quét lại" (không còn strike nào). `config.Load` cũng từ chối ≤ 0. Đừng bỏ guard để "cho test dễ"; test dùng giá trị dương (`settings_test.go`).
8. **Quyền do chữ ký gateway quyết định** (`goauth.InternalAuth`). Header `X-User-*` không có chữ ký trên route optional ⇒ khách; chữ ký sai ⇒ 401. Người không phải chủ job chạm vào thao tác của chủ ⇒ **404** (không lộ sự tồn tại); thiếu vai trò ⇒ 403 `FORBIDDEN`. Moderator đóng job qua cùng `Close` của chủ job, lý do được gắn tiền tố `moderation: `. `Close` trả nguyên job, nên moderator đóng (hay đóng lại) một job `nda` là đã đọc chi tiết của nó và bị ghi log theo nguyên tắc 18.
9. **Mã hoá tại chỗ:** AES-256-GCM, nonce ngẫu nhiên đứng đầu (`internal/crypto`), khoá `JOB_DATA_KEY` (base64 của 32 byte). Không đặt khoá thì dev dùng **khoá công khai** `devDataKey` (log WARNING); `APP_ENV=production` mà thiếu khoá ⇒ process không khởi động. Chưa có xoay khoá: đổi khoá là mất khả năng đọc file cũ.
10. **Không fetch link người dùng đưa vào** (SSRF). Link Figma là ô riêng, chặn cứng và chuẩn hoá (`NormalizeFigmaURL`: chỉ `https`, host `figma.com`/`www.figma.com`, kind ∈ file/design/proto/board/slides, key ≥ 10 ký tự alnum, bỏ mọi query trừ `node-id`). Link khác trong mô tả chỉ **gắn cờ**, không chặn. Không upload file lên VirusTotal (lộ brief của client).
11. **Tên chữ ký malware và `Detail` của `Inspect` chỉ vào log** (`SECURITY: ...`), không bao giờ vào response (có thể phản chiếu tên entry do kẻ tấn công chọn). Tên file luôn qua `filescan.CleanFilename` (bỏ ký tự `Cf` như U+202E, từ chối đuôi kép kiểu `*.pdf.exe`).
12. **Soft delete, không hard delete.** `jobs.deleted_at`, `attachments.deleted_at`. Hạn mức 10 job/ngày **đếm cả job đã xoá mềm** (xoá không trả lại hạn mức). Mọi thao tác nhiều bước chạy trong một transaction: `lockJob` (`FOR UPDATE`) cho Update/Publish/Close/Delete/Submit/Remove; `LockPosting` (advisory lock theo account) cho tạo nháp để strike + quota + insert không xen nhau; `lockAttachment` cho `Complete`/`Remove`/rescan.
13. **Tiền là VND `int64`.** Luồng job không có USDC/USDT/ETH và không có phí sàn (ADR-008 D2, D6).
14. **Test tích hợp chỉ chạy trên Postgres dùng một lần** (mục 5). Không bao giờ trỏ `TEST_DATABASE_URL` vào DB của stack dev (`freelance-digital`) hay làm E2E trên stack dev: strike và job test sẽ nằm lại ở đó cả tháng.
15. **`readAccess` là cổng đọc duy nhất** (`usecase/access.go`, ADR-012 P2). Chi tiết job và nội dung file đều phải đi qua nó (`Get`, `Content`, và `NDA`/`AcceptNDA` qua `readable`); trả `AccessNone` / `AccessSummary` / `AccessFull` / `AccessOwner`. Chủ job = owner; moderator đọc như người đã ký; người khác chỉ đọc job `open`; job `nda` chỉ cho `AccessSummary` cho tới khi có dòng `nda_acceptances` khớp **hash hiện tại** của job (chữ ký trên văn bản cũ không tính). Job `nda` đang `open` mà không có hash cũng chỉ ra `AccessSummary`. Lỗi DB ⇒ `AccessNone` kèm error và caller phải trả lỗi, không được bỏ qua. `anonymous` đọc như `public` ở P0 (Q9). `ListOpen` luôn trả `summaryView` cho job `nda` (Q6). Hàng chờ kiểm duyệt (`ListFlagged`) không qua `readAccess` vì chỉ moderator vào được và nhận đủ nội dung, nhưng ghi log theo nguyên tắc 18. `publicJob` che thêm `client_id` (mở rộng nguyên tắc 4: JSON không có key). Route mới đọc job hay file mà không qua `readAccess` là mở lại đúng lỗ hổng đã vá.
16. **Văn bản `nda-v1` đóng băng khi đã có job publish theo nó.** `templates/nda-v1.txt`, `canonicalText` và `formatVND` cùng quyết định hash. Sửa một ký tự thì `NDA()` render hash mới ≠ `jobs.nda_hash` đã lưu, nên mọi `AcceptNDA` sau đó trả 409 `NDA_CHANGED`, còn người đã ký vẫn nằm trên hash cũ. Đổi câu chữ = thêm `nda-v2` (file mới, hằng số mới, `jobs.nda_template` ghi mã), không sửa `nda-v1`. Văn bản chỉ chứa job ID, mức phạt và phạm vi bổ sung (Q3): đừng đưa tiêu đề, mô tả hay `summary` vào. Sau publish, `visibility`, `nda_penalty_vnd` và `nda_extra_terms` khoá (Q1, so giá trị hiệu lực, R1); `summary` vẫn sửa được (R5). **Hai lớp chặn việc sửa nhầm:** `TestRenderNDA_V1Golden_HashPinned` ghim SHA-256 của văn bản `nda-v1` (job cố định, phạt 5.000.000, một dòng phạm vi bổ sung): sửa mẫu, `canonicalText` hay `formatVND` thì test đỏ kèm lời nhắc "add nda-v2 instead". Chỉ đổi hằng số khi đang thêm `nda-v2`, đừng đổi nó cho test xanh. Lớp hai: `NDA()` render lại văn bản của job đã publish và so với `jobs.nda_hash`; lệch thì trả lỗi nội bộ (500, `fail()` ghi log) thay vì phát văn bản không ai ký được, và `Template` lấy từ `j.NDATemplate`. `RenderNDA` hiện luôn dùng mẫu v1: `nda-v2` phải chọn mẫu theo `j.NDATemplate`.
17. **`job.nda_acceptances` và `job.access_log` chỉ-ghi-thêm.** Trigger `job.forbid_mutation` từ chối UPDATE/DELETE (SQLSTATE `55000`). Trigger hàng không bắt `TRUNCATE`, nên `0004_append_only_truncate` thêm trigger câu lệnh `BEFORE TRUNCATE` (cũng SQLSTATE `55000`). Đừng viết code hay migration sửa hoặc dọn hàng; `0003_confidential.down.sql` xoá cả hai bảng nên nó **từ chối chạy** khi còn dữ liệu bảo mật (nguyên tắc 20). Ký lần hai trả hàng đầu (idempotent), nên `accepted_at`, IP và user agent là của lần ký đầu.
18. **Ghi log truy cập là fail-closed.** Mỗi lần trả chi tiết hay file của job `nda` cho người không phải chủ job (kể cả moderator) phải ghi `access_log` trước (`logRead`); ghi lỗi ⇒ trả lỗi, không trả dữ liệu (Q5). `view_details` tối đa 1 dòng mỗi tài khoản mỗi job mỗi giờ; mỗi lần tải file ghi một dòng. Hàng chờ kiểm duyệt `GET /moderation/jobs` (`ListFlagged`) cũng tính: nó trả đủ nội dung cho moderator, nên mỗi job `nda` trên trang được ghi một `view_details` (cùng dedupe, IP của moderator; chủ job là moderator thì không ghi) và ghi lỗi ⇒ không trả trang (ruling R8). Job `public`/`anonymous` không ghi. `Close` của moderator (cả `POST /jobs/:id/close` lẫn `POST /moderation/jobs/:id/close`) cũng tính, kể cả khi đóng lại job đã đóng: nó ghi `view_details` ngay trong transaction đóng, nên ghi lỗi ⇒ không đóng, không trả job. Phải ghi bằng `Tx.LogAccess` (`logRead` nhận `accessLogger`, `Store` và `Tx` đều thoả); gọi `Store.LogAccess` khi đang giữ `LockJob` thì treo vĩnh viễn, vì FK `access_log.job_id` đòi khoá chia sẻ trên đúng hàng job mà transaction đang khoá.
19. **Không có IP hay user agent trong response hay log.** `NDAAcceptance.{NDAHash,IP,UserAgent}` và `AccessEntry.{ContentHash,IP}` đều `json:"-"` (Q8). IP lấy từ `X-Forwarded-For` do gateway đóng dấu, qua `cleanIP` (không phải địa chỉ ⇒ rỗng, không bao giờ 500); user agent qua `cleanUserAgent` (≤ 512 ký tự, bỏ ký tự điều khiển). Không log nội dung NDA, IP hay user agent. Đừng thêm hai trường này vào DTO nào.
20. **Không chạy job-service cũ (trước migration 0003) trên DB đã có job `nda`, và không rollback 0003 khi còn dữ liệu bảo mật.** Code cũ không biết `visibility`, nên nó phát chi tiết và file của mọi job `open` cho bất kỳ ai; rollback chỉ image (không đụng DB) gây đúng hậu quả đó, rollback DB thì còn xoá cả bằng chứng. `0003_confidential.down.sql` mở đầu bằng khối `DO $$` phát `RAISE EXCEPTION 'refusing to roll back 0003_confidential: …'` khi còn một job `nda`, một chữ ký hay một dòng log; DB chưa từng có dữ liệu bảo mật vẫn rollback được. Lưu ý golang-migrate ghi `dirty` **trước** khi chạy thân file, nên sau lần bị từ chối bảng `job_service_schema_migrations` còn `version 2, dirty` dù schema và dữ liệu nguyên vẹn (đã thử trên `job-test-pg`: cột `visibility` và 641 chữ ký còn nguyên); gỡ bằng `migrate … force 3` rồi `up` (nếu đã `down 2` từ 4 thì 0004 đã gỡ trước khi 0003 từ chối, và `up` đặt lại trigger đó). Guard chỉ chặn đường migration; chặn image cũ là quy ước của người triển khai.
21. **Cache web gắn theo tài khoản.** `apps/web/app/providers.tsx` gọi `queryClient.clear()` mỗi khi `useSession()?.accountId` đổi (đăng nhập, đăng xuất, hết phiên, đổi tài khoản); không xoá ở lần render đầu và không xoá khi cùng tài khoản nhận object session mới (đổi vai trò, refresh token). Đăng xuất là điều hướng SPA nên nếu không có cơ chế này, tài khoản kế tiếp trong cùng tab thấy lại `access: 'full'` (mô tả, tệp, Figma) và `/me/jobs` của người trước. Test: `providers.test.tsx`.
22. **`summary` và `nda_extra_terms` không được chứa ký tự vô hình.** Hai ô này hiện cạnh văn bản NDA (extra terms còn nằm trong hash), nên ngoài ký tự điều khiển còn bị cấm ký tự định dạng Unicode (Cf: RLO U+202E, ZWSP, BOM), thứ có thể đảo thứ tự hay giấu chữ trong văn bản được ký. Server: `checker.shown` trong `validate.go`; web: `shown` trong `validateStep` (`lib/jobs.ts`). Hai bên phải giữ cùng luật. `nda_extra_terms` hiện công khai cùng văn bản NDA nên wizard nhắc đừng ghi thông tin mật vào đó.
23. **Mẫu NDA đã có job publish thì đóng băng (ADR-014 D2).** `templates/{general-v2,software-v1,game-v1,uiux-v1}.json` và `nda-frame-v2.txt` được ghim bằng golden hash (`TestRenderNDA_EachV2Template_Golden`). Muốn đổi chữ thì tạo mã mẫu mới. `nda-v1` vẫn theo nguyên tắc 16. Bốn mẫu đều là **BẢN DEMO**; nhãn này nằm trong văn bản được hash. Phải có luật sư xem trước khi dùng thật.
24. **`job.nda_versions` chỉ-ghi-thêm, và mỗi chữ ký thuộc về một phiên bản.** Trigger chặn UPDATE, DELETE và TRUNCATE. FK `(job_id, nda_hash) → nda_versions(job_id, hash)` nên không có chữ ký nào cho một hash chưa publish. `jobs.nda_hash` là phiên bản hiện hành. Không bao giờ ghi thẳng `jobs.nda_hash`: nếu hash không có hàng phiên bản tương ứng thì `NDA()` trả 500.
25. **Mọi phiên bản NDA đều được client xác nhận bằng hash (C2).** Publish job NDA cần `nda_confirmed_hash`. Phiên bản mới đi qua preview, rồi `confirm: true` kèm `nda_confirmed_hash` và `base_version`, tất cả dưới `lockJob`. Chỉ gọi API thôi chưa phải là xác nhận: hash phải khớp với nội dung server render lại ngay trong transaction đó.
26. **Quyền đọc so với phiên bản hiện hành, trong SQL (C3).** `HasCurrentNDAAcceptance` so `a.nda_hash = j.nda_hash` ngay lúc câu SQL chạy. `readAccess` và `Submit` (trong khoá hàng) đều dùng hàm này. Không thay bằng cách so với một hash đã đọc ở bước trước.
27. **File NDA (`purpose = 'nda'`) chỉ đi qua `NDAFile` (D6, C4).** `Content` trả 404 cho file NDA. Danh sách đính kèm và `CountAttachments` bỏ qua file NDA. `NDAFile` cho mọi người đọc được job, kể cả người chưa ký, và ghi `download_nda` **mỗi lần** cho người không phải chủ job (không dedupe, fail-closed). Đọc NDA không mở thêm quyền nào khác: brief vẫn 403.
28. **0005 down từ chối khi đã có dữ liệu ADR-014** (phiên bản > 1, xác nhận khác `backfill_p0`, `nda_mode`, file NDA hoặc log `download_nda`). Không chạy image job-service trước 0005 trên DB đã migrate 0005: code cũ không biết phiên bản và FK.
29. **Mọi thay đổi trạng thái mà người khác cần biết phải đi qua `Tx.Enqueue` trong cùng transaction với thay đổi đó** (ADR-015, `usecase/events.go` `enqueueJobEvent`). Rollback thì không có sự kiện; commit thì chắc chắn có dòng trong `job.outbox`, dù RabbitMQ đang chết. Hiện có bốn chỗ gọi: `ProposalUsecase.Submit`/`Withdraw` và `JobUsecase.Close`/`Delete`. **Payload chỉ chứa khoá có trong danh sách cho phép** (`jobEvent`): `event_id`, `schema_version`, `job_id`, `job_title`, `client_id`, `proposal_id`, `freelancer_id`, `closed_by`, `reason`, `applicant_ids`, `occurred_at`. Không mô tả, bàn giao, thư ứng tuyển, giá hay số ngày, vì chi tiết job `nda` không được rời job-service qua tin nhắn. Thêm khoá mới vào payload phải đi kèm đổi `schema_version`, cập nhật `usecase/build.go` bên notification-service và test `data` chỉ chứa khoá cho phép (E2E 18g kiểm khoá trong `data` của thông báo, không đọc payload sự kiện). Dòng outbox có `seq` để giữ thứ tự và `FOR UPDATE SKIP LOCKED` để nhiều pod chạy relay cùng lúc.
30. **Không bao giờ publish thẳng RabbitMQ từ usecase** (ADR-015). Chỉ relay (`queue.RunOutboxRelay`) được publish, và nó chỉ đánh dấu `published_at` sau khi broker ack (publisher confirms, `mandatory=true`, chờ tối đa 10 giây). Hệ quả cần nhớ: routing key `job.*` mà không có queue nào gắn thì dòng ở lại `pending` và **chặn các dòng sau** (head-of-line), không mất sự kiện. notification-service bind cả ba key lúc khởi động; thêm routing key `job.*` mới thì phải thêm binding ở đó cùng lúc, và binding phải được **triển khai trước** khi job-service phát key đó. Nếu job-service lên trước trong lúc rolling deploy, relay nhận `basic.return` và outbox đứng chờ cho tới khi có binding.
31. **Freelancer không bao giờ thấy `client_status`** (ADR-016 D4). Mọi response về đề xuất của chính họ đi qua `toOwnProposal` (`handler/proposals.go`): `GET /me/proposals`, nộp, rút và xác nhận lại. Họ chỉ biết mình bị loại qua cờ `rejected` và thông báo `job.proposal_rejected`. Test: `TestHandler_OwnProposal_NeverCarriesClientStatus`, E2E 19h và 19m.
32. **Payload sự kiện chỉ có tên trường, không có giá trị** (ADR-016 D15). `job.updated` mang `revision`, `changed_fields` và `important`; `job.nda_version_created` mang `version` và `recipient_ids`; `job.invitation_created` không mang lời nhắn. Muốn xem giá trị cũ/mới thì đọc `GET /jobs/:id/revisions`, route này kiểm quyền như phần chi tiết job. Test: `TestUpdate_EventPayload_HasNoValues`, `TestCreateNDAVersion_EnqueuesRecipients`, E2E 20f.
33. **`job.job_revisions` chỉ ghi thêm** (ADR-016 D12). Trigger chặn UPDATE, DELETE và TRUNCATE; `0008.down` từ chối khi đã có revision. Revision chỉ được ghi trong transaction của `Update`, sau `SaveJob`, khi job `open` (`recordRevision`). Danh sách trường theo dõi và trường quan trọng nằm ở **hai nơi phải sửa cùng nhau**: `trackedFields`/`importantFields` (`usecase/revisions.go`) và `TRACKED_FIELDS`/`IMPORTANT_FIELDS` (`apps/web/lib/jobs.ts`), vì web tự tính hộp xác nhận trước khi `PUT`.
34. **Xác nhận lại phải kèm revision đã đọc** (ADR-016 D13). `Reconfirm` khoá job rồi mới khoá đề xuất (`ProposalJobID` → `lockJob` → `LockProposal`, cùng thứ tự với `Update`) và trả 409 `JOB_CHANGED` khi `revision` khác `reconfirm_revision`. Với job NDA, giữ đề xuất cũng cần đã ký NDA hiện hành (`HasCurrentNDAAcceptance`, như `Submit`), không thì 403 `NDA_REQUIRED`. Đừng bỏ hai phép kiểm này: không có chúng, freelancer có thể "giữ" một bản job họ chưa xem hoặc không đọc được. Đọc `GET /jobs/:id/revisions` của job NDA ghi `view_details` như đọc chi tiết (fail-closed). Test: `TestReconfirm_StaleRevision_JobChanged`, `TestReconfirm_NDAJob_NeedsTheCurrentNDA`, `TestRevisions_NDASigned_LoggedAndFailClosed`, E2E 20d, 20i.
35. **Hợp đồng không có tiền** (ADR-017, spec Đợt 2 D1). Milestone chỉ là điều khoản (tiêu đề, số tiền VND, hạn, nghiệm thu, số lần sửa); không có `order_id`, trạng thái tiền hay AVAX, và job-service không gọi escrow-service. Văn bản và mọi màn hợp đồng ghi "Bản demo: Prova chưa thu, giữ hay chi tiền cho hợp đồng này." và "Mẫu hợp đồng chưa được luật sư xem." (`CONTRACT_NOTICES` ở `apps/web/lib/contracts.ts`). Muốn nối tiền thì cần ADR mới sau khi có giải pháp NĐ 52/2024.
36. **Văn bản `contract-v1` đóng băng khi đã có hợp đồng gửi đi.** `templates/contract-v1.txt`, `RenderContract` và `canonicalText` quyết định `contract_hash`; `TestRenderContract_V1Golden_HashPinned` ghim hash. Đổi chữ thì thêm `contract-v2` (cột `contracts.template`), như nguyên tắc 16 của NDA.
37. **Chữ ký gắn với `(version, contract_hash)`.** Mọi thay đổi nội dung (điều khoản, milestone, thông tin pháp lý, NDA áp dụng) đi qua `revise`: render lại, so hash, khác thì version tăng và thêm một hàng `contract_versions`. Chữ ký trên version cũ ở lại trong bảng nhưng không còn tính; đủ hai chữ ký trên **cùng** version hiện hành mới là `signed`. Không ghi thẳng `contracts.version` hay `contract_hash`. `Sign` nhận version và hash người ký đang xem, lệch thì 409 `CONTRACT_CHANGED`.
38. **Bảng hợp đồng và hash chain chỉ ghi thêm.** `contract_versions`, `contract_signatures`, `contract_status_log`, `chain_events`, `anchor_leaves` có trigger `job.forbid_mutation` (UPDATE, DELETE, TRUNCATE). `0009.down` từ chối khi còn hợp đồng, `0010.down` từ chối khi còn chain event. Chữ ký lưu IP và user agent làm bằng chứng nhưng hai trường này `json:"-"`, như chữ ký NDA (nguyên tắc 19).
39. **Mỗi job tối đa một hợp đồng sống** (`draft`, `sent`, `signed`), do unique index `uq_contracts_live_job` bảo đảm; vi phạm thành 409 `CONTRACT_EXISTS`, không kiểm trước. Mọi thao tác ghi đi qua `locked`: khoá job rồi khoá hợp đồng, cùng thứ tự với `Update`/`Close` của job. `Close` (cả của moderator) và `Delete` của job huỷ hợp đồng `draft`/`sent` trong cùng transaction (`cancelLiveContract`, lý do `job_closed`). Freelancer rút đề xuất thì hợp đồng `draft`/`sent` của chính đề xuất đó bị huỷ và client được báo (`cancelContractOfProposal`, lý do `proposal_withdrawn`); vì vậy `Withdraw` khoá job trước đề xuất. Test: `TestProposalWithdraw_SentContract_CancelledAndClientTold`.
40. **Freelancer chỉ thấy hợp đồng từ lần gửi đầu tiên** (`sent_at` khác NULL). Trước đó là 404, kể cả trong `/me/contracts`. Người ngoài nhận 404, moderator chỉ đọc. Mỗi bên chỉ sửa thông tin pháp lý của mình; chỉ client sửa điều khoản, và sửa khi `sent` thì hợp đồng về `draft`. Freelancer được thuê đọc job đã đóng ở mức đầy đủ (`HiredOn` trong `readAccess`); với job NDA lần đọc vẫn ghi `access_log`.
41. **Khoá NDA (mục 4B):** khi job có hợp đồng `sent`, tạo hay xem trước phiên bản NDA trả 409 `NDA_LOCKED_BY_CONTRACT` (`nextNDA` → `HasSentContract`). Đổi NDA: sửa hợp đồng (về nháp), tạo phiên bản NDA, gửi lại; `send` render lại nên văn bản ghi NDA mới và hai bên ký lại.
42. **Sự kiện hợp đồng chỉ có id, tiêu đề job, version và người nhận** (`contractEvent`). Không điều khoản, số tiền hay thông tin pháp lý. Sáu routing key `job.contract_*` đã có binding ở notification-service; thêm key mới thì thêm binding trước (nguyên tắc 30).
43. **Hash chain dựng lười từ sáu bảng chỉ ghi thêm (bảng thứ bảy, `board_events`, ở nguyên tắc 50)** (`nda_versions`, `nda_acceptances`, `access_log`, `contract_versions`, `contract_signatures`, `contract_status_log`), dưới advisory lock (`LockChaining`). Công thức và trường của `canonicalChainEvent` (`subject_type, subject_id, seq, kind, payload_hash, created_at`) phải khớp `scripts/verify_contract_proof.py`; đổi một bên là mọi proof cũ không kiểm được nữa. Proof không có id tài khoản, tên hay địa chỉ; `GET /contracts/:id/proof` công khai, `GET /jobs/:id/proof` chỉ chủ job và moderator.
44. **`anchor.requested` là sự kiện duy nhất publish không `mandatory`** (`queue.Mandatory`, có test). Không có blockchain-service thì yêu cầu neo rơi và được yêu cầu lại sau `ANCHOR_RETRY_AFTER`, thay vì chặn mọi sự kiện `job.*` phía sau (nguyên tắc 30). `anchor.confirmed`/`anchor.failed` về queue `job-service.anchors`; `MarkAnchored` khớp theo id batch và Merkle root; kết quả của batch dispute hay escrow không khớp hàng nào nên chỉ được ack và bỏ qua.
45. **Chỉ freelancer của hợp đồng sửa bảng** (ADR-018 B9). `writerCheck`: freelancer ghi, client và moderator đọc (ghi thì 403 `FORBIDDEN`), người ngoài 404. Mọi thao tác ghi đi qua `BoardUsecase.lockedBoard`: khoá job, rồi hợp đồng, rồi bảng (`FOR UPDATE`), cùng thứ tự với `ContractUsecase.locked`, nên không deadlock với `Cancel`. Hợp đồng `cancelled` ⇒ 409 `BOARD_LOCKED` (đọc vẫn được, `locked: true`); chưa `signed` ⇒ 409 `INVALID_STATE`. Test: `TestBoardGet_ClientAndModeratorReadOnly_StrangerNotFound`, `TestBoardWrite_ContractCancelled_BoardLocked`, `TestBoardMoveCard_Concurrent_PositionsStayContiguous`.
46. **Mỗi thao tác ghi để lại đúng một dòng `job.board_events` và một `job.board_changed`**, cùng transaction (`BoardUsecase.record`). `board_events` chỉ ghi thêm (trigger UPDATE, DELETE, TRUNCATE; `0011.down` từ chối khi còn dòng). Dòng thời gian của client chỉ hiện bốn action: `card_created`, `card_moved` (đổi cột), `card_done` (vào cột "Xong"), `checklist_checked` (`timelineActions`, 50 dòng); đổi chữ, lưu trữ, đổi tên cột… vẫn được ghi nhưng không hiện, và chuyển trong cùng một cột là `card_reordered` (ẩn). Thêm action mới thì sửa CHECK ở migration, và quyết định có hiện trên dòng thời gian hay không. Test: `TestBoardWrite_OneEventAndOneOutboxRow`, `TestBoardTimeline_OnlyProgressActions`.
47. **Vị trí liền mạch 0..n-1 trong từng cột** (`renumber`, trong transaction sau mỗi lần chuyển). Thẻ lưu trữ không giữ chỗ (`position` về 0, bị bỏ khỏi đánh số) và khôi phục về cuối cột cũ; vị trí ngoài khoảng bị kẹp chứ không báo lỗi, vì tab khác có thể đã đổi cột. Cột chỉ xoá được khi rỗng, kể cả thẻ lưu trữ (409 `COLUMN_NOT_EMPTY`); cột "Xong" không xoá được (409 `INVALID_STATE`) nhưng dời được dấu sang cột khác; luôn đúng một cột `is_done` (unique index một phần, `SaveColumns` bỏ dấu cũ trước khi đặt dấu mới); 1–6 cột. Id cột, thẻ, milestone hay màu nhãn không thuộc bảng này ⇒ 404 hoặc 400 và không ghi gì.
48. **% hoàn thành tính theo đơn vị ở server, một chỗ** (`SummarizeBoard`, B7): mỗi mục checklist là một đơn vị, thẻ không checklist là một; thẻ ở cột "Xong" thì mọi đơn vị của nó xong, ở cột khác thì chỉ mục đã tick (thẻ không checklist chưa xong); làm tròn xuống; thẻ lưu trữ không tính; bảng chưa có thẻ ⇒ 0% kèm "Chưa có thẻ". Quá hạn (B8) là hạn trước hôm nay giờ VN, không ở cột "Xong", chưa lưu trữ. `/me/contracts` dùng cùng hàm (`ContractUsecase.boardBriefs`); web không tự tính %.
49. **`job.board_changed` là tín hiệu, không phải thông báo** (B13). Payload chỉ có id (`job_id`, `contract_id`, `recipient_ids` = client và freelancer; nguyên tắc 42), không tiêu đề thẻ. notification-service không lưu gì, không đụng `unread_count`, chỉ đẩy `{"type":"board.changed","contract_id":"…"}` qua fan-out tới hai bên; web tải lại đúng bảng đó (không đụng chuông) và vẫn làm mới mỗi 15 giây phòng khi mất tin. Binding `job.board_changed` ở notification-service phải được triển khai trước job-service (nguyên tắc 30). Test: `TestBoardWrite_OneEventAndOneOutboxRow`, `TestIngest_BoardChanged_NoStoredNotification_SignalPushed`, E2E 22j.
50. **Hash chain có nguồn thứ bảy: `board_events`** (subject `contract`, kind `board_event`; `0011` nới CHECK của `chain_events.kind`). Dòng `unchainedSQL` thứ bảy chép cả `data` (tiêu đề thẻ, tên cột) vào payload để tính `payload_hash`, nhưng proof công khai chỉ có kind, thời điểm và hash, và `verify_contract_proof.py` không đổi. Vì bảng chỉ ghi thêm, tiêu đề thẻ không xoá được: coi nó như thông tin pháp lý ở "Việc còn mở". Test: `TestChain_BoardEvents_ChainedUnderContract_ProofHasNoCardText`, E2E 22l.

## 2. Việc từng phần

| Phần | Đã làm | Kiểm chứng |
|---|---|---|
| Task 0 | ADR-008 (D1–D13, K1–K6, giới hạn `[GIẢ ĐỊNH]`) | duyệt 13/10 |
| Task 1–3 (Part A, Bước 0) | `packages/go-filescan` (clamd client, `CleanFilename`, `Inspect`); asset-service và dispute-service chuyển sang package này; clamd bật cờ fail-closed (`HeuristicAlerts`, `AlertEncrypted`, `AlertOLE2Macros`, `AlertExceedsMax`, `AlertBrokenExecutables`); vá RTLO | CHECKPOINT A; `e2e_p3.py` 35/35, `e2e_dispute.py` 137/137 |
| Task 4 | Khung service `:8088`, migration `0001_jobs` (schema `job`), config fail-closed, compose/k8s/CI/Makefile/`.dockerignore`, bucket `job-staging`/`job-attachments` | build + health |
| Task 5 | `validate.go` (taxonomy, giới hạn, deadline theo giờ VN), `links.go` (Figma + cờ link) | unit |
| Task 6 | Repository + `JobUsecase`: nháp/sửa/publish/đóng/xoá/đọc/liệt kê, khoá đăng job, hạn mức, phân trang keyset | integration (`job_integration_test.go`) |
| Task 7 | `AttachmentUsecase`: presigned PUT, Complete (hash → Inspect → clamd → seal), Remove, Content + quét lại sau 168h | integration (`attachment_integration_test.go`) |
| Task 8 | Handler, rate limit (đọc 120 / ghi 30 / upload 20 mỗi phút), route gateway | `handler_test.go`, `proxy_test.go` |
| Task 9 | `e2e_job.py` + `compose.e2e.yml` + README + file này | E2E job/file 21 assert, chạy hai lần liên tiếp |
| Task 10 | Proposal tối thiểu (D13): nộp, rút, liệt kê, `applicants_count` | `proposal_*_test.go`; `e2e_job.py` đủ **34/34** |
| Task 11 | user-service phát `profile.match_card` (card không hoạt động chỉ mang định danh), kịch bản `scripts/backfill_match_cards.sql` | `match_card_test.go` |
| Task 12 | ai-service: consumer `ai-service.match-cards`, `FreelancerBM25Index.upsert/remove`, chỉ mục sống `bm25_platform.pkl`, snapshot-swap | `app/matching/tests` 53 test |
| Task 13 | Gateway `POST /matching/match` (RequireAuth, đúng một route tới ai-service) | `proxy_test.go` |
| Task 14 | Client web `lib/jobs.ts` (kiểu, validate, hook React Query), `lib/api.ts` | `jobs.test.ts`, `api.test.ts` |
| Task 15–18 | Web: wizard đăng job, quản lý/đóng job + panel ứng viên, bảng job + gợi ý + ứng tuyển của freelancer, AI Suggest + AI Matching (U1–U8) | vitest 137 test |
| Task 19 | Chạy đủ bộ kiểm tra, đo p95 matching, tài liệu, graphify | mục 5a |
| Sửa sau review cuối | C1 web đọc JSON thô của matching; I1 k8s ai-service 1 replica + PVC; I2 chặn zip nhiều entry trước `NewReader` + cổng 2 `Complete` + k8s 1Gi; I3 heuristic không là strike; I4 giới hạn request matching + 30/phút/account ở gateway; I5 bỏ freelancer không chung từ nào; M1–M10 | mục 5b |
| Luồng A P0, Task 1 | Migration `0003_confidential` (cột `visibility`/`summary`/`nda_*`, bảng `nda_acceptances`, `access_log`, trigger append-only), entity, `repository/nda.go` | `nda_integration_test.go` (repository), `319596a` |
| Luồng A P0, Task 2 | Mẫu `nda-v1`, `RenderNDA`, luật trường NDA, hash chốt lúc publish, khoá sau publish | `nda_test.go`, `validate_test.go`, `job_integration_test.go`; `01a5489`, `792bedf` |
| Luồng A P0, Task 3 | `readAccess`, `summaryView`, `ListOpen` tóm tắt, cổng chung cho `Content` | `access_integration_test.go`; `5c5226d` |
| Luồng A P0, Task 4 | `NDA`, `AcceptNDA`, `AccessLog`, `logRead` fail-closed, proposal vào job `nda` cần ký | `nda_integration_test.go`; `924134f` |
| Luồng A P0, Task 5 | Route `/nda`, `/nda/accept`, `/access-log`, ẩn `client_id`, mã `NDA_REQUIRED`/`NDA_CHANGED`; gateway chỉ thêm dòng test | `handler_test.go`, `proxy_test.go`; `2a8c85e`, `b1107e8` |
| Luồng A P0, Task 6–9 | Web: kiểu + hook (`lib/jobs.ts`), bước 1 của wizard + xem trước NDA, `useDialogFocus`, cổng NDA ở chi tiết job, panel "Ai đã xem / tải" | vitest; `69e6eb4`, `33afa72`, `ce3181d`, `9579cb2`, `f2fd9c2` |
| Luồng A P0, Task 10 | E2E `e2e_job.py` thêm 16a–16n | 49/49; `feeea2d` |
| Luồng A P0, Task 11 | HANDOVER, ADR-012, bảng UAT (mục 9) | mục 5a |
| Luồng A P0, Task 11 fix 1 | R8: `ListFlagged` ghi `view_details` cho moderator, fail-closed | `TestJob_ListFlagged_NDAJob_LoggedForModerator`, `TestJob_ListFlagged_NDALogFails_ErrorAndNoPage`; `097f3a7` |
| Luồng A P0, sửa sau review cuối | I1 `Close` của moderator ghi log trong transaction (`Tx.LogAccess`); I3 golden `nda-v1` + `NDA()` từ chối khi lệch hash; I4 guard ở `0003.down`; M4 `0004` chặn TRUNCATE; M3 + M6 cấm ký tự Cf, `InsertNDAAcceptance` một câu lệnh; M5 sửa comment; web: I2 xoá cache khi đổi tài khoản, M1 gợi ý ô phạm vi bổ sung, M2 dòng "Đang hiện 50 lượt mới nhất.", M3 mirror ký tự Cf | bảng rủi ro 8–13; `0a92a41`, `66c45dc`, `997f694`, `937028a`, `919271b`, `258f234` |
| Đợt 0 thông báo, T1–T2 | Migration `0006_outbox`, `Tx.Enqueue`, relay RabbitMQ (publisher confirms, `mandatory`), ba sự kiện `job.proposal_submitted`/`job.proposal_withdrawn`/`job.closed` (xoá job `open` còn đề xuất cũng phát `job.closed`) | `outbox_integration_test.go`, `events_integration_test.go`, `rabbitmq_test.go`, `relay_test.go`; `cd4e9bd`, `73b7fdc`, `1ea5b49` |
| Đợt 0 thông báo, T3–T7 | notification-service lưu thông báo, REST + WS, fan-out nhiều pod; gateway proxy WS có xác thực; chuông thật ở web; E2E 18a–18k | `e2e_job.py` 74/74; `98ee7ef`, `659d7fd`, `6280386`, `dc13126`, `cefde13`, `74ff587`, `f7c4515`, `7542432` |
| Đợt 0 thông báo, T8 | ADR-015, nguyên tắc 29–30, UAT U23–U27, README notification-service | owner duyệt |
| Đợt 1 phần A, T1–T9 | Migration `0007_triage_invitations` (`client_status`, `job.invitations`), triage phía client, lời mời và hạn mức, `GET /me/jobs/stats`, lọc access log theo `action`; user-service `/profile-cards`; ai-service `/matching/score`; notification-service thêm 4 loại thông báo; web `project-ui`, trang ứng viên, mời ứng tuyển, "Đề xuất của tôi", "Lời mời"; E2E 19a–19m | `e2e_job.py` 87/87; owner duyệt 20/10; `938b30f..63ebadb` |
| Đợt 1 phần B, T10–T15 | Migration `0008_revisions_reconfirm`, revision và cờ xác nhận lại, `job.updated`, `job.nda_version_created`; web so sánh NDA, trang sửa job một trang, xác nhận lại đề xuất; E2E 20a–20i; ADR-016, nguyên tắc 31–34, UAT U28–U35; sửa sau self-review: đọc revision của job NDA có ghi log, giữ đề xuất ở job NDA cần NDA hiện hành (`167728c`) | `e2e_job.py` 96/96; `5b9be76..` |
| Đợt 2 phần A, T1–T12 | Migration `0009_contracts`, `0010_chain`; hợp đồng (soạn, gửi, thông tin pháp lý, ký, từ chối, huỷ), job đóng `hired`, khoá NDA theo hợp đồng, sáu sự kiện `job.contract_*`, hash chain + neo + proof công khai, script kiểm proof; gateway, notification-service; web nút Thuê và màn Hợp đồng (xoá mockup); E2E 21a–21n; ADR-017, nguyên tắc 35–44, UAT U36–U42 | `e2e_job.py` 110/110; `1c95d66..` |
| Đợt 2 phần B, T1–T11 | Migration `0011_boards` (năm bảng, `board_events` chỉ ghi thêm, nới CHECK `chain_events.kind`), luật bảng (mẫu cột VN/EN, kiểm trường, % theo đơn vị, quá hạn giờ VN), `BoardUsecase` (mười hai thao tác ghi, khoá job→hợp đồng→bảng), `board_event` vào hash chain, `board` trong `/me/contracts`, mười ba route, `job.board_changed` và tin `board.changed` ở notification-service, web (tab "Bảng task", kéo thả HTML5, nút ←/→, "Đang làm" và "Đang thực hiện"), E2E 22a–22l, ADR-018, nguyên tắc 45–50, UAT U43–U50 | `go test -race -p 1 -cover ./...` xanh (usecase 88.2%); e2e_job 122/122; Vitest 592/592; `3e196ff`…`30d9d4a` |

### Spec tests / Review Focus đã có test chặn

| # | Rủi ro | Test |
|---|---|---|
| 1 | Client đóng tab khi file đang upload ⇒ file kẹt `pending`, job không publish được | `TestAttachment_RemovePending_UnblocksPublish`; E2E 6a/6b (409 `ATTACHMENTS_PENDING` + `pending_ids`, rồi xoá file) |
| 2 | Sửa job đã `open` để chèn `t.me`/Zalo | `TestJob_UpdateOpenAddsContact_Flagged` |
| 3 | Bấm Publish hai lần / thử lại sau lỗi mạng | `TestJob_PublishTwice_Idempotent`; E2E 9 |
| 4 | Deadline sát nửa đêm (tính theo giờ Việt Nam) | `TestValidatePublish_DeadlineTodayVN_Rejected` |
| 5 | Index matching trống / ai-service chết | `test_match_empty_index_returns_empty_list` (200 + `matches: []`); FE: `ClientAIMatchingView.test.tsx` (trạng thái rỗng và lỗi) |

### Luồng A P0: rủi ro đã có test chặn

| # | Rủi ro | Test |
|---|---|---|
| 1 | Web luôn PUT nguyên body: sửa tiêu đề job `nda` đang `open` mà giữ nguyên trường NDA phải ra 200, chỉ đổi giá trị NDA mới 400 | `TestJob_UpdateOpenNDA_SameNDAFields_OK`; E2E 16j |
| 2 | `nda_extra_terms` gõ trên Windows (`\r\n`, khoảng trắng cuối dòng) phải cho cùng hash với bản LF | `TestRenderNDA_CRLFAndTrailingSpaces_SameHash`; E2E 16a, 16c |
| 3 | Nháp wizard lưu trước bản này (không có `visibility`) phải mở ra là `public` | `jobDraft.test.ts` "opens a draft saved before the NDA fields existed as public" |
| 4 | `nda_hash` sai định dạng (rỗng, không phải hex, 31 byte) ra 400 `fields.nda_hash`, không phải 409 hay 500 | `TestJob_AcceptNDA_MalformedHash_ValidationError`; E2E 16e |
| 5 | Khách chưa đăng nhập bấm "Ký NDA": gateway 401, web hiện lời nhắc đăng nhập | `NdaGate.test.tsx` "asks a guest to sign in…"; `TestRoutes_NDAAndAccessLog_RequireIdentity`; E2E 16c |
| 6 | Ma trận đọc (visibility × người xem × trạng thái) | `TestReadAccess_VisibilityViewerMatrix_ExpectedLevel`, `TestReadAccess_DraftOrClosed_NoneForStrangers`, `TestReadAccess_OpenNDAJobCancelledContext_ErrorAndNone` |
| 7 | Mọi lần trả chi tiết job `nda` cho người không phải chủ job đều ghi log, kể cả hàng chờ kiểm duyệt; ghi lỗi thì không trả dữ liệu | `TestJob_Get_LogRules_OwnerAndPublicNotLogged`, `TestJob_Get_NDALogFails_ErrorAndNoData`, `TestJob_ListFlagged_NDAJob_LoggedForModerator`, `TestJob_ListFlagged_NDALogFails_ErrorAndNoPage` |
| 8 | Moderator đóng (hay đóng lại) job `nda` nhận nguyên job: phải ghi log một dòng mỗi giờ, chủ job và job công khai không ghi, ghi lỗi thì không đóng | `TestJob_ModeratorClose_NDAJob_LoggedOnce`, `TestJob_ModeratorClose_NDALogFails_ErrorAndJobStaysOpen` |
| 9 | Sửa mẫu `nda-v1` làm mọi lần ký sau ra 409 và chữ ký cũ không dựng lại được | `TestRenderNDA_V1Golden_HashPinned`, `TestJob_NDA_StoredHashDrifted_InternalErrorNotServed`, `TestJob_NDA_StoredTemplate_ReturnedAsStored` |
| 10 | `TRUNCATE` xoá bằng chứng (trigger hàng không bắt); rollback 0003 biến job `nda` thành công khai | `TestStore_AppendOnly_Truncate_Rejected`; guard của `0003.down` thử tay, nguyên tắc 20 |
| 11 | Cache web sống qua đăng xuất hoặc đổi tài khoản | `apps/web/app/providers.test.tsx` |
| 12 | RLO, ZWSP, BOM trong tóm tắt và phạm vi bổ sung đổi thứ tự hay giấu chữ của văn bản được ký | `TestValidatePublish_NDARules` (ca `right-to-left override`, `zero-width space`, `byte order mark`), `TestValidateDraft_NDAFields_InvisibleFormatCharacter_Refused`; `jobs.test.ts` |
| 13 | Hai request ký giống hệt chạy song song: lần sau vẫn nhận hàng đầu, không phải "no rows" | `TestStore_NDAAcceptance_ConcurrentSame_SecondGetsFirstRow` |

### E2E (`e2e_job.py`, qua gateway, tài khoản thật)

34 assert, gồm 21 assert job/file (14 bước của brief (1–14, các bước 6/10/12 tách a/b/c/d) cộng một dòng setup) và 13 assert proposal (cuối đoạn). Phủ job/file: nháp 201; PNG sạch qua presigned PUT → `clean` (`image/png`); EICAR trong zip → `rejected/infected` do ClamAV thật (`Eicar-Test-Signature`); zip chứa `setup.exe` → `rejected/archive`; `brief.rar` → 400 `fields.filename`; file khai nhưng chưa PUT → publish 409 `ATTACHMENTS_PENDING` kèm `pending_ids` → xoá 204; `figma.com.evil.io` → 400 `fields.figma_url`; Figma hợp lệ (chuẩn hoá, bỏ `utm_source`) + publish 200; publish lần hai 200 cùng `published_at`; khách thấy đúng 1 file nhưng tải về là 401, freelancer đã đăng nhập tải về đúng byte, `nosniff` + `attachment`; chủ job thấy 3 file, freelancer chỉ thấy 1; file EICAR 404 cho freelancer và chủ; freelancer `POST /jobs` 403; job `t.me/x` có cờ `off_platform_contact`, moderator thấy trong `/moderation/jobs` (client thường 403, khách không thấy key `flags`), moderator đóng ⇒ biến mất khỏi `/jobs`; tài khoản riêng upload hai EICAR ⇒ `POST /jobs` 403 `POSTING_BLOCKED`; MinIO `job-attachments` không chứa header PNG hay byte riêng của file. Proposal: freelancer nộp 201 (không lộ cờ kiểm duyệt), nộp lần hai 409 `ALREADY_APPLIED`, client và khách thấy `applicants_count` 1, chỉ chủ job liệt kê được proposal, rút rồi nộp lại được, chủ job `BOTH` tự ứng tuyển 403 `OWN_JOB`, job đã đóng 409, đóng job không đụng proposal (freelancer vẫn rút được).

**Không nằm trong E2E (đã có test integration/unit, không có trên stack thật):** quét lại sau 168h, cửa sổ 24h, giới hạn 10 file, hết slot tải, rate limit 429, hạn mức 10 job/ngày, giới hạn trường, `clamd` chết (đã thử tay, xem nguyên tắc 1).

**Luồng A P0 (Task 10):** `e2e_job.py` nay có 49 assert; đoạn 16a–16n là phần job bảo mật. Phủ: `client_id` ẩn với khách và freelancer; job `nda` chỉ ra tóm tắt cho khách và người chưa ký (cả `GET /jobs/:id` lẫn danh sách, kể cả với người đã ký); văn bản NDA và hash cần đăng nhập (401); ứng tuyển và tải file trước khi ký ⇒ 403 `NDA_REQUIRED`; hash sai ⇒ 409 `NDA_CHANGED`; hash hỏng ⇒ 400 `fields.nda_hash`; chủ job chỉ-`CLIENT` ký ⇒ 403 `FORBIDDEN` (R2); ký hai lần ra cùng `accepted_at`; người đã ký đọc đủ, tải đúng byte, ứng tuyển được; chủ job sửa tiêu đề được nhưng đổi mức phạt ⇒ 400 `fields.nda_penalty_vnd`; access log chỉ chủ job đọc, không có `ip`, chủ job không bị ghi, moderator bị ghi (16n, R7); `DELETE` trên `access_log` bị trigger chặn và hàng chữ ký giữ `ip` + `user_agent`. Đặt `PYTHONIOENCODING=utf-8` khi chạy trên Windows (mục 6).

## 3. Bản đồ code

| Muốn sửa | Mở file |
|---|---|
| Taxonomy, giới hạn trường, deadline giờ VN, `ValidateDraft`/`ValidatePublish` | `internal/usecase/validate.go` |
| Link Figma (`NormalizeFigmaURL`), cờ link (`LinkFlags`: phone, off_platform_contact, shortener, ip_host, punycode, download_link…) | `internal/usecase/links.go` |
| Vòng đời job: tạo nháp, sửa, publish, đóng, xoá, đọc, liệt kê (mine/open/flagged), cursor, khoá đăng job (`checkNotBlocked`), `mustStrikeSettings` | `internal/usecase/job_usecase.go` |
| Pipeline file: `Submit`, `Complete`, `verdict`, `Remove`, `Content`, `rescan`, `completeWindow`, `malware()` | `internal/usecase/attachment_usecase.go` |
| Sentinel error, `ValidationError`, `PendingError` | `internal/usecase/errors.go` |
| Proposal: `Submit` (khoá hàng job, bắt vi phạm unique index), `Withdraw`, `ListForJob`, `ListMine`, `validateProposal` | `internal/usecase/proposal_usecase.go` |
| SQL proposal + `ApplicantsCount` (một query gộp cho cả trang) | `internal/repository/proposals.go` |
| Handler proposal, `toProposal` (ẩn `flags` với người không phải moderator) | `internal/handler/proposals.go` |
| Vai trò (`isClient`, `isFreelancer`, `isModerator`; SUPER_ADMIN tính là ADMIN) | `internal/usecase/viewer.go` |
| Route, rate limit (`rateLimit`, `clientIP`), `fail()` (sentinel → mã HTTP), `jobRequest`, `publicJob`/`toView`, header tải về (`sendAttachment`), semaphore tải | `internal/handler/handler.go` |
| Envelope `{success,data,error,meta}` | `internal/handler/response.go` |
| SQL job, `CountStrikes`, `CountJobsSince`, `OpenJobs` (ILIKE), `FlaggedJobs`, advisory lock | `internal/repository/store.go` |
| SQL attachment (`CountAttachments` bỏ file rejected/đã xoá, `PendingAttachmentIDs`, lock) | `internal/repository/attachments.go` |
| Struct và JSON ẩn (`json:"-"` cho `storage_key`, `content_hash`, `uploaded_by`) | `internal/entity/job.go` |
| Mã hoá AES-256-GCM | `internal/crypto/seal.go` |
| MinIO: presign bằng endpoint **công khai**, mọi request thật qua endpoint nội bộ | `internal/storage/minio.go` |
| Rate limiter (Redis, khoá `job:rl:*`; **fail-open** khi Redis lỗi) | `internal/redisx/redis.go` |
| Env / mặc định / fail-closed ở production | `internal/config/config.go` |
| Wiring, `/health`, `/metrics` (hiện chỉ `job_service_up`), `BodyLimit` 64KiB | `main.go` |
| Schema | `migrations/0001_jobs.up.sql`, `0002_proposals.{up,down}.sql` (bảng `migrate`: `job_service_schema_migrations`) |
| Allowlist đuôi/magic, luật zip/docx/PDF (`zipRecordBound` đếm entry trước `NewReader`, `externalRel` cho `.rels` của docx, `unsafeEntryName`), `CleanFilename`, client clamd | `packages/go-filescan/{inspect,name,clamd}.go` |
| Cờ fail-closed của clamd (đổi xong phải `--force-recreate clamav`) | `infrastructure/docker/clamav/clamd.conf` + ConfigMap `clamd-config` |
| Route gateway (`GET /jobs`, `/jobs/:id` optional; còn lại, kể cả tải file, RequireAuth; đã forward sẵn `/me/proposals*`) | `services/api-gateway/internal/proxy/proxy.go` |
| Lọc `skills` không phân biệt hoa thường (`lower(s) = ANY(...)`) | `internal/repository/store.go` `OpenJobs` |
| Match card (phát từ profile, card không hoạt động chỉ có định danh) | `services/user-service/internal/usecase/match_card.go`, `scripts/backfill_match_cards.sql` |
| Consumer match card, upsert/remove BM25, `POST /match`, đường truy hồi `bm25` / `bm25_translated` / `sbert_fallback` | `services/ai-service/app/matching/{consumer,router}.py`, `services/bm25_index.py` |
| Route `POST /matching/match` và `POST /pricing/job-budget`, mỗi route 30/phút/account (`perAccountLimit`) | `services/api-gateway/internal/proxy/proxy.go` |
| Ngân sách gợi ý (ADR-013, thay ADR-009): đơn giá ngày công × ngày công, build, endpoint | `services/ai-service/app/pricing/{job_budget.py,vn_day_rates.json,job_estimate_tables.json,src/job_budget/build.py,router.py}` |
| Giới hạn request matching (`MatchRequest`), lọc freelancer không chung từ (`shares_a_term`) | `services/ai-service/app/matching/{schemas,router}.py`, `services/bm25_index.py` |
| Web: kiểu + hook + validate + `demoPriceTiers` / `aiPriceTiers` / `useJobBudgetSuggestion` | `apps/web/lib/jobs.ts`, `apps/web/lib/api.ts` |
| Web: wizard / quản lý + panel ứng viên / đóng job | `apps/web/app/components/client/{ClientPostJobView,ClientManageJobs,JobApplicantsPanel,ClientCloseJob}.tsx` |
| Web: bảng job, gợi ý, ứng tuyển | `apps/web/app/components/freelancer/{FreelancerJobListView,FreelancerRecommendations,FreelancerApplyJobView}.tsx` |
| Web: AI Suggest + AI Matching | `apps/web/app/components/client/{ClientAISuggest,ClientAIMatchingView}.tsx` |
| Hạ tầng | `docker-compose.yml` (job-service, `minio-init`), `.dockerignore` (`!services/job-service/`), `Makefile` (`job`), `.github/workflows/ci.yml`, `infrastructure/k8s/{deployments,services,configmaps,secrets}/job-*` |
| E2E | `services/asset-service/test/e2e/e2e_job.py`, `compose.e2e.yml`, `README.md` |
| Luồng A P0: cổng đọc `readAccess`, `Access*`, `summaryView`, `JobView.Access` | `internal/usecase/access.go` |
| Luồng A P0: mẫu NDA, `RenderNDA`, `canonicalText`, `formatVND`, `ndaTemplateV1` | `internal/usecase/nda.go`, `internal/usecase/templates/nda-v1.txt` |
| Luồng A P0: `NDA`, `AcceptNDA`, `AccessLog`, `readable`, `logRead` (log fail-closed), `cleanIP`, `cleanUserAgent` | `internal/usecase/nda_usecase.go` |
| Luồng A P0: luật trường NDA (`visibility`, `summary`, mức phạt, `nda_extra_terms`), hash lúc publish, khoá sau publish (`ndaLocked`), `ListOpen` tóm tắt, `ListFlagged` ghi log cho moderator | `internal/usecase/validate.go`, `internal/usecase/job_usecase.go` |
| Luồng A P0: nộp proposal vào job `nda` (`tx.HasNDAAcceptance`), tải file qua `readAccess` + `logRead` | `internal/usecase/proposal_usecase.go`, `internal/usecase/attachment_usecase.go` |
| Luồng A P0: SQL chữ ký và log (`HasNDAAcceptance`, `InsertNDAAcceptance` một câu lệnh CTE + đọc lại khi thua race, `LogAccess` dedupe, `Tx.LogAccess`, `AccessLog` keyset) | `internal/repository/nda.go` |
| Luồng A P0: route `/nda`, `/nda/accept` (limiter `nda` 10/phút), `/access-log`; `viewerOf` (IP), `publicJob` (che `client_id`), `fail()` ↔ `NDA_REQUIRED`/`NDA_CHANGED` | `internal/handler/handler.go` |
| Luồng A P0: schema | `migrations/0003_confidential.{up,down}.sql` (down có guard, nguyên tắc 20), `migrations/0004_append_only_truncate.{up,down}.sql` |
| Luồng A P0: web, xoá cache khi đổi tài khoản | `apps/web/app/providers.tsx`, `apps/web/app/providers.test.tsx` |
| Luồng A P0: web, kiểu + hook (`JobVisibility`, `NdaTerms`, `AccessEntry`, `useJobNda`, `useAccessLog`, `acceptNda`, `NDA_DISCLAIMER`, trường wizard) | `apps/web/lib/jobs.ts` |
| Luồng A P0: web, bước 1 wizard (3 mức hiển thị, ô NDA, khoá sau publish) + xem trước NDA | `apps/web/app/components/client/{ClientPostJobView,NdaPreviewDialog}.tsx` |
| Luồng A P0: web, cổng NDA ở chi tiết job, nhãn trong bảng job | `apps/web/app/components/freelancer/{NdaGate,FreelancerApplyJobView,FreelancerJobListView}.tsx` |
| Luồng A P0: web, nút + panel "Ai đã xem / tải" | `apps/web/app/components/client/{ClientManageJobs,JobAccessLogPanel}.tsx` |
| Luồng A P0: web, bẫy tiêu điểm dùng chung cho hộp thoại | `apps/web/lib/useDialogFocus.ts` |
| Luồng A P0: test dòng route của gateway | `services/api-gateway/internal/proxy/proxy_test.go` |
| ADR-014: mẫu theo ngành (`NDATemplates`, `ndaTemplateByCode`), `renderTemplateNDA`, `%PENALTY%`, dispatch v1/template trong `RenderNDA` | `internal/usecase/nda.go`, `internal/usecase/templates/*.json`, `nda-frame-v2.txt` |
| ADR-014: luật articles (`checker.articles`, điều khoá), chế độ `file`, `validateNDA`, `tidy` theo chế độ | `internal/usecase/validate.go`, `internal/usecase/job_usecase.go` |
| ADR-014: `NDA(version)`, `versionFor` (ai đọc phiên bản nào), `draftTerms`, `versionTerms`, `ndaFileHash`, `confirmNDA`, `PreviewNDAVersion`, `CreateNDAVersion`, `nextNDA` | `internal/usecase/nda_usecase.go` |
| ADR-014: `NDAFile` (log `download_nda`), `purpose` khi upload, `Content`/`Remove` với file NDA | `internal/usecase/attachment_usecase.go` |
| ADR-014: SQL phiên bản (`InsertNDAVersion`, `NDAVersion`, `NDAVersionByHash`, `SignedVersions`, `HasCurrentNDAAcceptance`, `NDAFileInUse`) | `internal/repository/nda_versions.go` |
| ADR-014: schema + backfill + FK + guard down | `migrations/0005_nda_versions.{up,down}.sql`; test: `internal/usecase/migration_integration_test.go` |
| ADR-014: route `nda-templates`, `nda/file`, `nda/versions[/preview]`, `fail()` ↔ `NDA_FILE_SCANNING`/`NDA_FILE_REJECTED`/`NDA_UNCHANGED`/`NDA_VERSION_EXISTS` | `internal/handler/handler.go` |
| ADR-014: web, trang A4, pdf.js, sửa điều, hộp thoại phiên bản | `apps/web/app/components/nda/{NdaDocument,PdfViewer,NdaArticleEditor,NdaVersionDialog,NdaTermsView}.tsx` |
| ADR-014: web, bước 1 wizard (chế độ, mẫu, PDF), publish qua xác nhận, ký lại ở `NdaGate`, nút phiên bản mới | `apps/web/app/components/client/{ClientPostJobView,NdaPreviewDialog,ClientManageJobs}.tsx`, `apps/web/app/components/freelancer/NdaGate.tsx` |
| ADR-014: worker pdf.js (copy lúc `predev`/`prebuild`, nằm trong gitignore và eslint ignore) | `apps/web/package.json`, `apps/web/public/pdf.worker.min.mjs` |
| ADR-015: payload và routing key các sự kiện job (`jobEvent`, `proposalEvent`, `closedEvent`, `enqueueJobEvent`, `TopicProposalSubmitted`/`TopicProposalWithdrawn`/`TopicJobClosed`) | `internal/usecase/events.go` |
| ADR-015: chỗ phát sự kiện (cùng transaction) | `internal/usecase/proposal_usecase.go` (`Submit`, `Withdraw`), `internal/usecase/job_usecase.go` (`Close`, `Delete`), `SubmittedFreelancerIDs` ở `internal/repository/proposals.go` |
| ADR-015: `Tx.Enqueue`, `Store.PublishPending` (`FOR UPDATE SKIP LOCKED`, tăng `attempts` khi lỗi) | `internal/repository/outbox.go` |
| ADR-015: relay (`RunOutboxRelay`: vòng 1 giây, lô 100, lỗi thì chờ 5 giây) và publisher (`RabbitPublisher`: confirm, `mandatory`, `MessageId` = id dòng outbox) | `internal/queue/{relay,rabbitmq}.go`; wiring ở `main.go`, `RABBITMQ_URL` ở `internal/config/config.go` |
| ADR-015: schema outbox | `migrations/0006_outbox.{up,down}.sql` (down từ chối khi còn dòng chưa publish) |
| ADR-015: nghe sự kiện, lưu thông báo, REST, WS, hub, fan-out, DLQ | `services/notification-service` (xem README của service) |
| ADR-015: route `GET /api/v1/ws` (token trong subprotocol), `perAccountLimit`, route REST thông báo | `services/api-gateway/internal/proxy/{proxy,ws}.go` |
| ADR-015: web, chuông thật, socket theo phiên, dịch câu chữ theo `kind` | `apps/web/lib/notifications.ts`, `apps/web/app/components/notifications/NotificationBell.tsx`, `apps/web/app/components/workspace/DashboardHeader.tsx` |
| ADR-015: E2E thông báo (18a–18k, qua gateway, gồm cả dừng/bật RabbitMQ) | `services/asset-service/test/e2e/e2e_job.py` |
| ADR-016: triage phía client (`SetClientStatus`), xác nhận lại (`Reconfirm`, `checkTerms`) | `internal/usecase/proposal_usecase.go` |
| ADR-016: lời mời (`Invite` và hạn mức 20/24 giờ, 50/job; `ForJob`, `Mine`, `Decline`; `viewed` khi đọc job, `applied` khi nộp) | `internal/usecase/invitation_usecase.go`, `internal/repository/invitations.go`, `internal/handler/invitations.go` |
| ADR-016: số liệu Quản lý job (`Stats`), lọc access log theo `action` | `internal/usecase/job_usecase.go`, `internal/usecase/nda_usecase.go` (`AccessLog`) |
| ADR-016: revision (`trackedFields`, `importantFields`, `jobChanges`, `recordRevision`, `Revisions`) | `internal/usecase/revisions.go`, `internal/repository/revisions.go` |
| ADR-016: báo NDA mới (`announceNDAVersion`, `NDASignerIDs`) | `internal/usecase/nda_usecase.go`, `internal/repository/nda_versions.go` |
| ADR-016: response riêng cho freelancer (`toOwnProposal`), route `client-status`, `revisions`, `reconfirm`; `fail()` ↔ `INVITATION_LIMIT`/`JOB_CHANGED` | `internal/handler/{proposals,handler}.go` |
| ADR-016: schema | `migrations/0007_triage_invitations.{up,down}.sql`, `migrations/0008_revisions_reconfirm.{up,down}.sql`; test: `internal/usecase/migration_integration_test.go` |
| ADR-016: web, component dùng chung (`StatCard`, `FilterTabs`, `ProgressBar`, `ProjectCard`, `DetailsLayout`, `Dialog`) | `apps/web/app/components/project-ui/` |
| ADR-016: web, Quản lý job, trang ứng viên, mời ứng tuyển | `apps/web/app/components/client/{ClientManageJobs,JobApplicantsView,InviteDialog,ClientAIMatchingView}.tsx` |
| ADR-016: web, màn của freelancer (kèm xác nhận lại) | `apps/web/app/components/freelancer/{MyProposalsView,MyInvitationsView}.tsx` |
| ADR-016: web, trang sửa job một trang | `apps/web/app/components/client/{ClientPostJobView,EditJobConfirmDialog}.tsx` (`layout="edit"`); `jobChanges`, `fieldLabel`, `formatFieldValue` ở `apps/web/lib/jobs.ts` |
| ADR-016: web, so sánh NDA | `apps/web/lib/ndaDiff.ts`, `apps/web/app/components/nda/NdaDiffView.tsx`, `apps/web/app/components/freelancer/NdaGate.tsx` |
| ADR-016: web, mở màn theo id job và đích khi bấm thông báo | `apps/web/lib/nav.ts` (`requestOpen`, `useOpenRequests`), `apps/web/app/components/workspace/DashboardView.tsx` (`openJob`), `apps/web/lib/notifications.ts` |
| ADR-016: E2E 19a–19m, 20a–20i | `services/asset-service/test/e2e/e2e_job.py` |
| ADR-017: luật trường, render văn bản (`validateContract`, `validateParty`, `contractDoc`, `RenderContract`) và mẫu | `internal/usecase/contract.go`, `internal/usecase/templates/contract-v1.txt` |
| ADR-017: vòng đời hợp đồng (`Create`, `Update`, `SetParty`, `Send`, `Sign`, `Decline`, `Cancel`, `Get`, `ForJob`, `Mine`; `revise`, `locked`, `cancelLiveContract`) | `internal/usecase/contract_usecase.go` |
| ADR-017: khoá NDA (`nextNDA` → `HasSentContract`), job đóng đọc được bởi người được thuê (`HiredOn`) | `internal/usecase/nda_usecase.go`, `internal/usecase/access.go` |
| ADR-017: sự kiện `job.contract_*` (`contractEvent`) | `internal/usecase/events.go` |
| ADR-017: hash chain (`ChainEventHash`, `VerifyChainEvents`, `payloadHash`), Merkle (bản chép thứ ba, `ponytail:`), neo và proof (`ChainUsecase.Run`, `ApplyConfirmed`, `ApplyFailed`, `ContractProof`, `JobProof`) | `internal/usecase/{chain,merkle,chain_usecase}.go` |
| ADR-017: SQL hợp đồng; nguồn của chuỗi (`unchainedSQL`), batch neo | `internal/repository/{contracts,chain}.go` |
| ADR-017: consumer `job-service.anchors`, `Mandatory` | `internal/queue/consumer.go`, `internal/queue/rabbitmq.go` |
| ADR-017: route hợp đồng và proof; `fail()` ↔ `CONTRACT_EXISTS`/`CONTRACT_CHANGED`/`PARTY_INFO_REQUIRED`/`NDA_LOCKED_BY_CONTRACT` | `internal/handler/{contracts,handler}.go` |
| ADR-017: schema | `migrations/0009_contracts.{up,down}.sql`, `migrations/0010_chain.{up,down}.sql`; test: `internal/usecase/contract_migration_integration_test.go` |
| ADR-017: script kiểm proof độc lập (chép từ dispute-service) | `scripts/verify_contract_proof.py` |
| ADR-017: web, kiểu, luật trường (mirror server), hook | `apps/web/lib/contracts.ts` |
| ADR-017: web, nút Thuê và huy hiệu trên trang ứng viên | `apps/web/app/components/client/JobApplicantsView.tsx` |
| ADR-017: web, màn Hợp đồng (danh sách, chi tiết, trình soạn của client, ký, từ chối, huỷ, trạng thái neo) | `apps/web/app/components/contracts/{ContractsView,ContractDetail}.tsx`; `?contract=` ở `apps/web/lib/nav.ts`, `openContract` ở `DashboardView.tsx` |
| ADR-017: E2E 21a–21n | `services/asset-service/test/e2e/e2e_job.py` |
| ADR-018: schema | `migrations/0011_boards.{up,down}.sql`; test: `internal/usecase/board_migration_integration_test.go` |
| ADR-018: entity và SQL (`LockBoard`, `Board`, cột, thẻ, checklist, `InsertBoardEvent`, `BoardTimeline`, `BoardRows` cho danh sách); nguồn thứ bảy của chuỗi | `internal/entity/board.go`, `internal/repository/boards.go`, `internal/repository/chain.go` (`unchainedSQL`) |
| ADR-018: luật thuần (mẫu cột `boardTemplates`, `SuggestedTemplate`, `validateCard`, `validateColumnName`, `validateLabelNames`, `SummarizeBoard`, `boardBriefs`) | `internal/usecase/board.go`; test: `board_test.go` |
| ADR-018: nghiệp vụ (`BoardUsecase`: `Create`, `Get`, `SetLabels`, cột, thẻ; `lockedBoard`, `record`, `renumber`, `BoardView`) | `internal/usecase/board_usecase.go`; test: `board_integration_test.go` |
| ADR-018: sự kiện `job.board_changed` (`boardChangedEvent`); lỗi `ErrBoardExists`/`ErrBoardLocked`/`ErrColumnNotEmpty` | `internal/usecase/{events,errors}.go` |
| ADR-018: route bảng (mười ba), limiter `board`, `fail()` ↔ `BOARD_EXISTS`/`BOARD_LOCKED`/`COLUMN_NOT_EMPTY` | `internal/handler/boards.go`, `internal/handler/handler.go`; `h.Boards` ở `main.go`; test: `internal/handler/boards_test.go` |
| ADR-018: notification-service (`BuildSignals`, `Signal`, tin `board.changed`, binding) | `services/notification-service/internal/{usecase/build.go,usecase/notification_usecase.go,consumer/consumer.go,consumer/fanout.go}`; README ở đó |
| ADR-018: web, kiểu, luật trường (mirror server), hook, socket | `apps/web/lib/boards.ts`; `onmessage` ở `apps/web/lib/notifications.ts`; khoá `ctab` ở `apps/web/lib/nav.ts`; `board` trong `ContractListItem` ở `lib/contracts.ts` |
| ADR-018: web, màn bảng (tab, tiến độ, cột và thẻ kéo thả, hộp thẻ, danh sách "Đang làm" / "Đang thực hiện") | `apps/web/app/components/contracts/{BoardTab,BoardView,BoardProgress,CardDialog,InProgressView}.tsx`; tab ở `ContractDetail.tsx`; `ClientManageJobs.tsx`; `DashboardView.tsx` (`in-progress`, `contractTab`) |
| ADR-018: E2E 22a–22l | `services/asset-service/test/e2e/e2e_job.py` |

## 4. API & cấu hình

**HTTP** (`/api/v1`, qua gateway; rate limit: đọc 120, ghi 30, upload 20 mỗi phút, khoá theo account hoặc IP từ `X-Forwarded-For`):
- Khách (optional auth): `GET /jobs?category=&q=&skills=a,b&cursor=` (chỉ job `open`, chỉ file `clean`), `GET /jobs/:id`.
- Mọi tài khoản đã đăng nhập: `GET /jobs/:id/attachments/:aid/content` (ruling 40; khách nhận 401 ở gateway).
- Client (`CLIENT`/`BOTH`): `POST /jobs` (201), `PUT /jobs/:id`, `POST /jobs/:id/publish`, `POST /jobs/:id/close {reason}`, `DELETE /jobs/:id` (204), `GET /me/jobs?status=&cursor=`, `POST /jobs/:id/attachments {filename,size,sha256}` (201 + `upload_url`), `POST /jobs/:id/attachments/:aid/complete`, `DELETE /jobs/:id/attachments/:aid` (204; xoá được ở mọi trạng thái, kể cả `pending`).
- Freelancer (`FREELANCER`/`BOTH`): `POST /jobs/:id/proposals {price_vnd,days,cover_letter}` (201), `GET /me/proposals` (mới nhất trước, kèm `job_title`/`job_status`, mọi trạng thái), `POST /me/proposals/:pid/withdraw` (200, gọi lại vẫn 200).
- Chủ job: `GET /jobs/:id/proposals` (chỉ proposal `submitted`, mới nhất trước, tối đa 200, chưa phân trang). Người khác (kể cả moderator) và job không tồn tại đều trả `NOT_FOUND`.
- Luật proposal: giá 100.000–2.000.000.000 VND, 1–365 ngày, cover letter 50–1000 ký tự (đếm rune sau TrimSpace, cấm control char trừ `\n`, `\r`, `\t`, UTF-8 hợp lệ). Job phải `open` (không thì `INVALID_STATE`); chủ job ứng tuyển ⇒ `OWN_JOB` 403 (kiểm trước trạng thái); đã có proposal `submitted` ⇒ `ALREADY_APPLIED` 409, bắt từ vi phạm unique index `uq_proposals_active` (không pre-check nên 2 request song song chỉ 1 thắng); rút rồi nộp lại được (tạo hàng mới). Đóng job không đổi proposal, vẫn rút được. `flags = LinkFlags(cover_letter)` nhưng **không trả về** trong response trừ moderator (`toProposal`). `applicants_count` = số proposal `submitted`, điền ở `Get`/`ListMine`/`ListOpen` bằng một query gộp mỗi trang.
- Moderator (`MODERATOR`/`ADMIN`/`SUPER_ADMIN`): `GET /moderation/jobs` (với job `nda` trên trang, mỗi lần đọc ghi `view_details` vào access log, nguyên tắc 18), `POST /moderation/jobs/:id/close {reason}` (trả nguyên job, nên với job `nda` cũng ghi `view_details` cho moderator, kể cả khi đóng lại job đã đóng; nguyên tắc 18).
- Lỗi: `VALIDATION_ERROR` 400 (`details.fields`), `FORBIDDEN`/`POSTING_BLOCKED`/`OWN_JOB` 403, `NOT_FOUND` 404, `INVALID_STATE`/`ATTACHMENTS_PENDING` (`details.pending_ids`)/`ATTACHMENT_LIMIT`/`ALREADY_APPLIED` 409, `RATE_LIMITED` 429, `SCAN_UNAVAILABLE` 503.
- **Luồng A P0 (ADR-012), route mới** (đều `requireIdentity`; khách nhận 401 ở gateway):
  - `GET /jobs/:id/nda` (đọc 120/phút): `{text, nda_hash, template, accepted}` cho ai đọc được job; chủ job nhận bản xem trước của nháp; job không phải `nda` ⇒ 400 `fields.visibility`.
  - `POST /jobs/:id/nda/accept {nda_hash}` (`FREELANCER`/`BOTH`, **10 lần/phút/tài khoản**): 201 `{job_id, account_id, accepted_at}`; gọi lại vẫn 201 và trả hàng đầu. Thứ tự kiểm: hash 64 ký tự hex (400 `fields.nda_hash`) → vai trò (403 `FORBIDDEN`) → job tồn tại với người gọi (404) → chủ job (403 `OWN_JOB`) → job không `nda` (400 `fields.visibility`) → hash khác hash hiện tại của job (409 `NDA_CHANGED`).
  - `GET /jobs/:id/access-log?cursor=` (chủ job hoặc moderator; người khác 404): 50 dòng mỗi trang, mới nhất trước, mỗi dòng `{id, job_id, account_id, attachment_id, action (view_details|download), at}`; **không** có IP hay hash (Q8).
- **Trường mới:** `POST/PUT /jobs` nhận `visibility` (`public|anonymous|nda`, mặc định `public`), `summary` (≤ 300, bắt buộc khi `nda`), `nda_penalty_vnd` (100.000–2.000.000.000 VND, bắt buộc khi `nda` lúc publish), `nda_extra_terms` (≤ 2000). `summary` và `nda_extra_terms` không được chứa ký tự điều khiển hay ký tự định dạng Unicode (Cf) ⇒ 400 "contains control or invisible formatting characters". Job trả thêm `visibility`, `summary`, `nda_penalty_vnd`, `nda_extra_terms`, `nda_template`; `GET /jobs` và `GET /jobs/:id` trả thêm `access` (`"full"` | `"summary"`). `nda_hash` không ra JSON. Với người không phải chủ job hay moderator, JSON **không có key** `client_id`.
- **Hành vi đọc:** job `nda` đang `open` mà chưa ký ⇒ `access: "summary"` (không mô tả, deliverables, đối tượng, Figma, file). `GET /jobs` luôn là tóm tắt với job `nda`, kể cả cho người đã ký (Q6). Tải file hay nộp proposal khi chưa ký ⇒ 403 `NDA_REQUIRED` (Q7). Sau publish, đổi `visibility`, `nda_penalty_vnd` hay `nda_extra_terms` ⇒ 400 `fields.<tên>`; gửi lại đúng giá trị đã lưu thì 200.
- **Mã lỗi thêm ở P0:** `NDA_REQUIRED` 403, `NDA_CHANGED` 409. `GET /jobs/:id/nda` trả 500 `INTERNAL` (có log `nda terms: …`) nếu văn bản render lại của một job đã publish không còn khớp `nda_hash` đã lưu (nguyên tắc 16).
- **ADR-014, route mới** (đều `requireIdentity`):
  - `GET /jobs/nda-templates` (đọc): `[{code, name, articles:[{title, body, locked}]}]`. Route này được khai báo trước `/jobs/:id`.
  - `GET /jobs/:id/nda?version=n` (`n` từ 1 đến 1.000.000; bỏ trống nghĩa là phiên bản hiện hành) trả `{version, current, mode, template, text, articles, file, penalty_vnd, nda_hash, confirmed_at, accepted, signed_versions}`. Nếu là nháp thì `version` = 0. Phiên bản cũ mà người đọc chưa ký thì trả 404.
  - `GET /jobs/:id/nda/file?version=n`: PDF dạng `attachment` (`nosniff`, `no-store`), có dùng slot tải. Mỗi lần tải ghi `download_nda`.
  - `POST /jobs/:id/nda/versions/preview {nda_mode, nda_template, nda_articles, nda_penalty_vnd, nda_file_id}` (limiter `nda` 10/phút) trả 200 `{base_version, terms}` và không ghi gì.
  - `POST /jobs/:id/nda/versions` gửi cùng body, cộng `{base_version, nda_confirmed_hash, confirm: true}`, nhận về 201 phiên bản mới.
- **ADR-014, thay đổi:** `POST /jobs/:id/publish {nda_confirmed_hash}` bắt buộc khi job là NDA (thiếu thì 400 `fields.nda_confirmed_hash`; hash cũ thì 409 `NDA_CHANGED`). `POST/PUT /jobs` nhận thêm `nda_mode` (`template|file`), `nda_template`, `nda_articles`, `nda_file_id`. Body upload nhận thêm `purpose` (`brief|nda`; nếu là `nda` thì file phải là `.pdf`). Kết quả `AcceptNDA` có thêm `version`.
- **Mã lỗi ADR-014:** `NDA_FILE_SCANNING` 409; `NDA_FILE_REJECTED` 422 (`details.reject_reason`); `NDA_UNCHANGED` 409; `NDA_VERSION_EXISTS` 409 (`details.version`).

- **Đợt 1 (ADR-016), route mới** (đều `requireIdentity`):
  - Chủ job:
    - `PUT /jobs/:id/proposals/:pid/client-status {status}` (`viewed|shortlisted|rejected`, limiter `triage` 120/phút). Đã `rejected` thì 409; job không `open` thì 409.
    - `POST /jobs/:id/invitations {freelancer_ids (1–20), message (≤ 500)}` trả 201 `{invited, skipped}`, với `skipped[].reason` là `already_invited`, `already_applied` hoặc `own_account`. Vượt 20/24 giờ hay 50/job thì 429 `INVITATION_LIMIT` (`details.daily_left`, `details.total_left`) và không ghi gì. Lời nhắn có số điện thoại, email hay link liên hệ thì 400 `fields.message`.
    - `GET /jobs/:id/invitations`; `GET /me/jobs/stats` trả `{draft, open, closed, new_applicants, pending_invitations, nda_open}`; `GET /jobs/:id/access-log?action=view_details|download|download_nda` (giá trị khác thì 400).
  - Freelancer:
    - `GET /me/invitations`; `POST /me/invitations/:iid/decline` (gọi lại vẫn 200; sau khi nộp thì 409; lời mời của người khác thì 404).
    - `POST /me/proposals/:pid/reconfirm {revision, price_vnd, days}` trả 200. Không có gì chờ, job không `open` hay đề xuất đã bị loại thì 409 `INVALID_STATE`; job NDA mà chưa ký bản hiện hành thì 403 `NDA_REQUIRED`; revision cũ thì 409 `JOB_CHANGED`. Giá và số ngày theo luật lúc nộp.
    - `GET /me/proposals` và response nộp, rút, xác nhận lại không có `client_status`; danh sách có cờ `rejected`; đề xuất có `reconfirm_revision`, `reconfirmed_at`.
  - Ai đọc được chi tiết job: `GET /jobs/:id/revisions` trả `{items:[{revision, changed:{field:[old,new]}, important, created_at}]}`, mới nhất trước, tối đa 200. Người chỉ đọc được tóm tắt job NDA nhận 403 `NDA_REQUIRED`; người khác chủ job đọc job NDA thì được ghi `view_details` (một lần mỗi giờ, ghi lỗi thì không trả dữ liệu).
- **Đợt 2 phần A (ADR-017), route mới** (đều `requireIdentity`, trừ proof hợp đồng; ghi dùng limiter `write` 30/phút):
  - Chủ job: `POST /jobs/:id/contracts {proposal_id}` (201, nháp v1 với một milestone lấy giá và số ngày của đề xuất), `GET /jobs/:id/contracts` (mọi hợp đồng của job, mới nhất trước), `PUT /contracts/:id {rights_kind, license_term_months, territory, field, portfolio, portfolio_days, milestones[]}`, `POST /contracts/:id/send`, `GET /jobs/:id/proof` (chủ job, moderator).
  - Mỗi bên: `PUT /contracts/:id/party {legal_name, address, background[]}` (`background` chỉ freelancer, ≤ 30 mục), `POST /contracts/:id/sign {version, contract_hash}`, `POST /contracts/:id/cancel {reason}` (client khi `draft`/`sent`; bên nào cũng được khi `signed`), `GET /contracts/:id`, `GET /me/contracts?role=client|freelancer`.
  - Freelancer: `POST /contracts/:id/decline {reason}` (khi `sent`). Lý do 1–500 ký tự.
  - Công khai: `GET /contracts/:id/proof` (gateway không đòi đăng nhập): `{subject_type, subject_id, scheme, events:[{seq, kind, payload_hash, created_at, event_hash, anchor}]}`, `anchor` có `status` (`PENDING`/`FAILED`/`ANCHORED`), `merkle_root`, `proof[]`, `tx_hash`, `chain_id`, `anchored_by`, `explorer_url`.
  - `GET /contracts/:id` trả `{contract, contract_hash, milestones, parties, signatures (chỉ version hiện hành), terms, doc_text, nda, previous (version trước, để so sánh), job_title, my_role}`. Không có IP hay user agent.
  - Mã lỗi mới: `CONTRACT_EXISTS` 409, `CONTRACT_CHANGED` 409, `PARTY_INFO_REQUIRED` 400, `NDA_LOCKED_BY_CONTRACT` 409. Ký khi job không `open` hay đề xuất không còn `submitted`: 409 `INVALID_STATE`; job NDA mà freelancer chưa ký NDA hiện hành: 403 `NDA_REQUIRED`.
  - Env mới: `ANCHOR_INTERVAL` (10m; một vòng chạy ngay khi khởi động), `ANCHOR_RETRY_AFTER` (15m), `EXPLORER_URL` (`https://testnet.snowtrace.io`).
- **Đợt 2 phần B (ADR-018), route mới** (đều `requireIdentity`; ghi dùng limiter `board` 120/phút/tài khoản vì kéo thả sinh nhiều lượt ghi, đọc dùng `read` 120/phút; mọi lượt ghi trả `BoardView` mới):
  - `GET /contracts/:id/board` (hai bên và moderator); `POST /contracts/:id/board {template: code|uiux|assets, lang: VN|EN}` (201, chỉ freelancer, hợp đồng `signed`; 409 `BOARD_EXISTS`); `PUT /contracts/:id/board/labels {red,…}` (tên cho sáu màu, ≤ 30 ký tự).
  - Cột: `POST …/columns {name}`, `PUT …/columns/:col {name}`, `POST …/columns/:col/move {position}`, `POST …/columns/:col/done`, `DELETE …/columns/:col`.
  - Thẻ: `POST …/cards {column_id, title}`, `PUT …/cards/:card` (`{title, description, due_date, labels, milestone_seq, checklist:[{id?, text, done}]}`), `POST …/cards/:card/move {column_id, position}`, `POST …/cards/:card/archive`, `POST …/cards/:card/restore`.
  - `BoardView`: `{board|null, columns:[{id, name, position, is_done, cards:[{…, checklist}]}], archived, summary:{percent, units_done, units_total, cards_per_column, overdue:[{card_id, column_id, title, due_date}]}, timeline:[{action, data, at…}], locked, my_role, suggested_template, milestones}`. `suggested_template` theo category của job (`programming`, `blockchain` → `code`; `design` → `uiux`; còn lại → `assets`).
  - Giới hạn (server và `lib/boards.ts` `BOARD_LIMITS` phải giữ cùng số): cột 1–6, tên 1–40; thẻ đang hiện ≤ 300 mỗi bảng; tiêu đề 1–120, mô tả ≤ 4000; checklist ≤ 30 mục, mỗi mục 1–200; nhãn gắn 0–6 màu không trùng; hạn là `YYYY-MM-DD` hợp lệ, muộn nhất hôm nay + 730 ngày (không có giới hạn dưới); mọi chữ cấm ký tự điều khiển và ký tự định dạng ẩn (Cf).
  - `GET /me/contracts` thêm `board: {percent, overdue}` (null khi chưa có bảng).
  - Mã lỗi mới: `BOARD_EXISTS` 409, `BOARD_LOCKED` 409, `COLUMN_NOT_EMPTY` 409. Xoá cột "Xong" là 409 `INVALID_STATE`.

**Event (ADR-015, ADR-016, ADR-017):** job-service phát mười bốn sự kiện `job.*` (ba của Đợt 0, bốn của Đợt 1, sáu của Đợt 2 phần A, một của phần B) lên exchange `fdasmart.events`, `schema_version` 1, qua outbox (nguyên tắc 29–30); người nhận là notification-service. Từ Đợt 2 nó còn phát `anchor.requested` cho blockchain-service và nhận `anchor.confirmed`/`anchor.failed` ở queue `job-service.anchors` (nguyên tắc 44).

| Routing key | Phát khi | Chỗ gọi |
|---|---|---|
| `job.proposal_submitted` | freelancer nộp đề xuất | `ProposalUsecase.Submit` |
| `job.proposal_withdrawn` | freelancer rút đề xuất | `ProposalUsecase.Withdraw` |
| `job.closed` | chủ job hoặc moderator đóng job (`closed_by` = `owner`/`moderation`, `reason` đã bỏ tiền tố `moderation: `); chủ job xoá job `open` còn đề xuất (`closed_by=owner`) | `JobUsecase.Close`, `JobUsecase.Delete` |
| `job.proposal_rejected` (ADR-016) | chủ job loại một đề xuất (`proposal_id`, `freelancer_id`) | `ProposalUsecase.SetClientStatus` |
| `job.invitation_created` (ADR-016) | chủ job mời ứng tuyển (`freelancer_ids`: chỉ những người vừa được mời; không có lời nhắn) | `InvitationUsecase.Invite` |
| `job.updated` (ADR-016) | chủ job sửa job `open` có người ứng tuyển chưa bị loại (`revision`, `changed_fields`, `important`, `applicant_ids`); không có ai thì không phát | `JobUsecase.Update` → `recordRevision` |
| `job.nda_version_created` (ADR-016) | chủ job tạo phiên bản NDA mới (`version`, `recipient_ids`: người đã ký bất kỳ phiên bản nào cộng người có đề xuất `submitted`, trừ chủ job, sắp xếp; rỗng vẫn phát) | `JobUsecase.CreateNDAVersion` → `announceNDAVersion` |
| `job.contract_sent` (ADR-017) | client gửi hoặc gửi lại hợp đồng; tới freelancer | `ContractUsecase.Send` |
| `job.contract_changed` (ADR-017) | version tăng khi hợp đồng đang `sent` (đổi thông tin pháp lý); tới bên kia | `ContractUsecase.SetParty` |
| `job.contract_party_signed` (ADR-017) | một bên ký, bên kia chưa; tới bên kia | `ContractUsecase.Sign` |
| `job.contract_signed` (ADR-017) | đủ hai chữ ký trên cùng version; tới hai bên. Cùng transaction: job `closed` (`close_reason=hired`) và `job.closed` cho các ứng viên còn lại | `ContractUsecase.Sign` |
| `job.contract_declined` (ADR-017) | freelancer từ chối; tới client | `ContractUsecase.Decline` |
| `job.contract_cancelled` (ADR-017) | huỷ hợp đồng, kể cả khi job bị đóng hay xoá; tới bên kia nếu freelancer đã thấy hợp đồng | `ContractUsecase.Cancel`, `cancelLiveContract` |
| `job.board_changed` (ADR-018) | mỗi thao tác ghi bảng task; payload `job_id`, `contract_id`, `recipient_ids` (client và freelancer), không tiêu đề thẻ. notification-service không lưu thông báo, chỉ đẩy tin `board.changed` | `BoardUsecase.record` |
| `anchor.requested` (ADR-017, không `mandatory`) | vòng neo gom event chưa neo thành một batch; blockchain-service trả `anchor.confirmed`/`anchor.failed` về `job-service.anchors` | `ChainUsecase.Run` |

Ở notification-service, `job.closed` với `closed_by=moderation` cho ra hai loại thông báo: `job.closed` cho từng `applicant_ids`, và `job.removed_by_moderation` cho `client_id` (chủ job).

Payload: `event_id`, `schema_version`, `job_id`, `job_title`, `client_id`; hai sự kiện đề xuất thêm `proposal_id` và `freelancer_id`; `job.closed` thêm `closed_by`, `applicant_ids` (freelancer có đề xuất `submitted` lúc đóng, có thể rỗng) và `reason` khi do moderator. `MessageId` của AMQP là id dòng outbox. Tin nhắn không tới được broker thì nằm trong `job.outbox`, relay thử lại; API vẫn chạy bình thường. Đóng lại một job đã đóng không phát thêm sự kiện.

**Env** (mặc định là giá trị `[GIẢ ĐỊNH]` của ADR-008): `PORT` 8088, `DATABASE_URL`, `REDIS_URL` (db 4), `APP_ENV`, `INTERNAL_HMAC_SECRET` (phải trùng gateway; production từ chối giá trị dev), `MINIO_ENDPOINT`, `MINIO_PUBLIC_ENDPOINT` (host mà **trình duyệt** với tới; chữ ký presign gắn với host này), `MINIO_ACCESS_KEY`/`MINIO_SECRET_KEY`, `JOB_STAGING_BUCKET` ≠ `JOB_ATTACH_BUCKET`, `CLAMD_ADDR`, `ATTACH_MAX_BYTES` 52428800, `ATTACH_MAX_FILES` 10, `ATTACH_UPLOAD_TTL` 15m, `RESCAN_AFTER` 168h, `STRIKE_LIMIT` 2, `STRIKE_WINDOW` 720h, `JOBS_PER_DAY` 10, `JOB_DATA_KEY` (bắt buộc ở production), `RABBITMQ_URL` (mặc định `amqp://guest:guest@rabbitmq:5672/`; production từ chối login guest; job-service vẫn khởi động khi broker chết).

## 4a. Proposal (D13), AI Matching, bộ lọc skills, web

**Proposal (D13).** Tối thiểu: nộp, rút, liệt kê; chưa có chấp nhận/từ chối/thuê/escrow (ADR-008 hoãn). Luật chi tiết ở mục 4 (giá/ngày/cover letter, `OWN_JOB`, `ALREADY_APPLIED` do unique index `uq_proposals_active`, rút rồi nộp lại tạo hàng mới). Web: nút ứng tuyển trong `FreelancerApplyJobView`, "Đơn của tôi" qua `GET /me/proposals`, panel ứng viên của chủ job (`JobApplicantsPanel`) qua `GET /jobs/:id/proposals`.

**Matching.** Luồng: user-service phát `profile.match_card` (RabbitMQ `fdasmart.events`) mỗi khi profile/skills đổi hoặc avatar upload -> ai-service consumer `ai-service.match-cards` -> `apply_match_card` upsert (hoặc remove nếu `active=false`) vào chỉ mục BM25 sống `BM25_INDEX_PATH=/data/matching/bm25_platform.pkl` (volume `matching-data`, bắt đầu rỗng, sống qua restart) -> client gọi `POST /api/v1/matching/match {title, description, required_skills, top_k}` **qua gateway** (bắt buộc đăng nhập, 30 lượt/phút mỗi account; request giới hạn như job: title ≤ 120, description ≤ 5000, ≤ 15 skill × 50 ký tự, `top_k` 1–50, vượt ⇒ 422; đây là route duy nhất của ai-service lộ ra ngoài, `/matching/freelancer/register` và `/matching/health` bị chặn vì ai-service không có auth). Tiếng Anh: BM25 -> rerank (`retrieval_method=bm25`). Tiếng Việt: dịch `Helsinki-NLP/opus-mt-vi-en` -> BM25 (`bm25_translated`); dịch lỗi thì SBERT đa ngữ (`sbert_fallback`). Freelancer không chung từ nào với job (sau khi dịch; hư từ tiếng Anh như a/in/for không tính, `_FUNCTION_WORDS`) bị bỏ trước khi rerank, nên không còn "% khớp" cho người không liên quan; SBERT fallback không lọc. Chỉ mục rỗng hoặc ai-service chết: API trả 200 `matches: []` hoặc lỗi gateway, FE hiện trạng thái rỗng/lỗi (Review Focus 5). Response của gateway cho route này là **JSON thô của ai-service**, không bọc envelope `{success,data}`; web đọc bằng `fetchRaw(...).json()` (ruling 38). k8s: ai-service **một replica**, `strategy: Recreate`, index trên PVC `ai-matching-data` (1Gi, `BM25_INDEX_PATH=/data/matching/bm25_platform.pkl` như compose).

**Backfill.** Index chỉ nhận card mới, nên stack có sẵn profile cần chạy lại: `make matching-backfill` (chạy vào stack dev `freelance-digital`) hoặc, trên stack khác, `docker exec -i <postgres-container> psql -U freelance -d freelance < services/user-service/scripts/backfill_match_cards.sql`. Kịch bản chèn một card cho **mọi** profile (card không hoạt động chỉ mang định danh nên profile private/bị khoá không vào chỉ mục); chạy lại an toàn vì consumer upsert theo `account_id`. Mỗi card = rebuild BM25 + lưu pickle toàn bộ (trần `ponytail:`, mục 7): backfill N profile tốn O(N^2).

**Bộ lọc skills (ruling 31).** `GET /jobs?skills=a,b` so khớp **không phân biệt hoa thường** (`lower(s) = ANY(lower(...))`, `store.go`), vì skills của job do client gõ tự do còn tab lọc của freelancer dùng chữ thường. Test: commit `eb6a167`. Seq scan trên job `open`; chỉ mục GIN biểu thức `lower()` khi chậm.

**Web (Task 15–18, U1–U8).** Chuỗi song ngữ đi qua `t`/`isVN` từng view. Mọi tiền là VND (`formatVND`), không còn USDC/USDT/ETH ở luồng job. Gợi ý giá theo ADR-013 (thay ADR-009): bước 3 có ô ngày công (AI điền một lần khi trống, chỉ nằm trong wizard); ngân sách = đơn giá thấp–cao × ngày công, điền vào ô trống và đổi theo ngày công cho tới khi client tự gõ, kèm nút "Dùng lại giá AI"; bước 4 có ba mức thấp/giữa/cao. Khi ai-service không trả lời, bước 4 quay về mức **"Ước lượng tham khảo - demo"** (`demoPriceTiers`). Card matching chỉ hiển thị dữ liệu có thật (tên, avatar, headline, rating, skills, % khớp); không có earned/NFT/wallet/github và không có luồng mời (chưa có backend mời). Tên client trên job chưa có projection nên hiện "Client" (trần `ponytail:`). Form ứng tuyển không có đính kèm (proposal chưa có pipeline file); khối "Tài liệu của client" tải file đã `clean`.

## 5. Chạy kiểm tra

- **Unit + integration:** AppControl chặn `go test` trên host nên chạy trong container `golang:1.26-alpine`. Test tích hợp bị skip nếu thiếu `TEST_DATABASE_URL`. **Luôn dùng Postgres dùng một lần**, không bao giờ DB của stack dev:
  ```bash
  docker network create job-test 2>/dev/null || true
  docker run -d --rm --name job-test-pg --network job-test -e POSTGRES_USER=t -e POSTGRES_PASSWORD=t -e POSTGRES_DB=t postgres:16-alpine
  MSYS_NO_PATHCONV=1 docker run --rm --network job-test -v "$(pwd -W)/services/job-service/migrations:/migrations" migrate/migrate \
    -path=/migrations -database "postgres://t:t@job-test-pg:5432/t?sslmode=disable&x-migrations-table=job_service_schema_migrations" up
  MSYS_NO_PATHCONV=1 docker run --rm --network job-test -e TEST_DATABASE_URL='postgres://t:t@job-test-pg:5432/t?sslmode=disable' \
    -v "$(pwd -W):/src" -v gomodcache:/go/pkg/mod -w /src/services/job-service -e GOTOOLCHAIN=local golang:1.26-alpine go test ./... -v
  docker stop job-test-pg
  ```
  Test dùng id/tag ngẫu nhiên nên chạy lại trên cùng DB vẫn xanh. Handler test không cần DB.
- **E2E:** `services/asset-service/test/e2e/e2e_job.py` trên stack cô lập `-p p3e2e` (xem README ở đó). Chỉ cần postgres, rabbitmq, redis, mailhog, minio + minio-init, clamav, user-service, job-service, api-gateway. `compose.e2e.yml` đặt `job-service` ở cổng host 28088 và `MINIO_PUBLIC_ENDPOINT=localhost:29000`. Script tự xoá khoá `auth:rl:*` của user-service trong Redis của stack test. ClamAV lần đầu cần thời gian nạp chữ ký; `Complete` trả 503 trong lúc đó, script thử lại tối đa 120s.
- **Sau khi sửa code:** chạy `graphify update .`.

## 5a. Kết quả khép module (15/10/2026, HEAD `fbe61ad`)

| Bộ | Lệnh | Kết quả |
|---|---|---|
| Go | `go test ./...` trong container `golang:1.26-alpine` cho `packages/go-filescan`, `services/{asset,dispute,job,user}-service`, `services/api-gateway` | PASS hết: filescan 22, asset 128, dispute 86, job 175, user 251, gateway 6 (đếm dòng `--- PASS` kể cả subtest), 0 FAIL, 0 SKIP |
| DB cho test Go | Postgres dùng một lần `job-test-pg` (network `job-test`), migrate bằng migration của từng service với bảng version riêng | không đụng stack dev |
| Go vet/fmt | `go vet ./...`, `gofmt -l .` cho go-filescan và job-service | sạch (xem bẫy về CRLF ở mục 6) |
| Python | `python -m pytest app/matching/tests -q` (host) | 53 passed. 11 test cần `app/matching/data/merged_clean.csv` (gitignored, 120MB, copy từ checkout chính); thiếu file thì bị skip |
| Web | `npx vitest run`, `npm run typecheck`, `npm run lint` | 137 test / 18 file PASS; tsc sạch; lint 0 lỗi, 9 cảnh báo (có sẵn: `_theme`/`_isCompact` ở wallet) |
| E2E | stack `p3e2e`: `e2e_p3.py`, `e2e_dispute.py`, `e2e_job.py` | 35/35, 137/137, 34/34 |

Ngoài phạm vi branch (có sẵn): `pytest app` toàn cây lỗi vì thiếu artifact gitignored (`app/pricing/models/*.joblib`, `app/similarity/.../lsh.pkl`); không liên quan job/matching.

**p95 `POST /api/v1/matching/match` qua gateway** (stack `p3e2e` + ai-service build từ worktree, 20 request liên tiếp, cùng một client token, `top_k=5`, mục tiêu < 500ms):

| Chỉ mục | Câu hỏi | `retrieval_method` | p50 | p95 | max |
|---|---|---|---|---|---|
| 9 card (từ backfill, card thật nhưng gần như không có skills) | EN | `bm25` | 4.1ms | 4.5ms | 4.6ms |
| 9 card | VI | `bm25_translated` | 1188ms | 1329ms | **50845ms** (request đầu: tải model dịch từ HF hub) |
| 209 card (9 + 200 card tổng hợp qua RabbitMQ) | EN | `bm25` | 5.2ms | 6.1ms | 8.1ms |
| 209 card | VI | `bm25_translated` | 936ms | 1097ms | 1161ms (model đã nạp) |

**Đường tiếng Anh đạt mục tiêu rất xa. Đường tiếng Việt KHÔNG đạt (~1.1-1.3s)**: gần như toàn bộ thời gian là dịch `opus-mt-vi-en` bằng CPU trong container (mem_limit 3g), BM25 chỉ vài ms. Request VI đầu tiên trên container mới còn tải model từ Hugging Face (~51s) nên production phải nướng/cache model vào image hoặc volume và khởi động nóng (mục 8). Đo trong WSL 6GB, CPU laptop; máy khác sẽ khác. SBERT fallback không được đo (không bị kích hoạt).

**Luồng A P0 (18/10/2026, đo lại ở Task 11, nhánh `feature/luong-a-p0`; số liệu đo tại chỗ, không chép từ báo cáo). Đo lại sau đợt sửa review cuối (HEAD `258f234`, 18/10/2026). Gateway không đổi nên giữ số đo trên `feeea2d`:**

| Bộ | Lệnh | Kết quả |
|---|---|---|
| Go job-service | `go vet ./... && go test ./... -cover -count=1` trong `golang:1.26-alpine`, Postgres dùng một lần `job-test-pg` (network `job-test`, migration version 4) | vet sạch; mọi package `ok`. Độ phủ: `internal/usecase` 93.0%, `config` 82.5%, `crypto` 87.0%, `handler` 62.6%, `repository` 26.6% (đo riêng trong package của nó; test usecase chạy tiếp xuống repository nhưng không tính vào số này). `go test ./... -v`: **280** dòng `--- PASS` (kể cả subtest; 177 test cấp cao), 0 FAIL, 0 SKIP nên test tích hợp chạy thật. `gofmt -l` sạch với file LF; file CRLF có sẵn vẫn bị liệt kê (mục 6) |
| Go api-gateway | `go vet ./... && go test ./... -count=1` | vet sạch; `internal/proxy` ok; **7** PASS, 0 FAIL, 0 SKIP |
| Web | `npx vitest run`, `npm run typecheck`, `npm run lint` | **307** test / 40 file PASS; `tsc --noEmit` sạch; lint 0 lỗi, 9 cảnh báo (có sẵn ở `wallet/*`: `_theme`, `_isCompact`) |
| E2E | `python e2e_job.py` trên stack `p3e2e` (job-service build lại ở Task 10) | **49/49** (job-service build lại, migration 0004 áp bằng vòng lặp trong README E2E, rồi restart api-gateway) |

Không chạy lại `e2e_p3.py`, `e2e_dispute.py`, `e2e_escrow.py` và pytest matching vì diff của nhánh không đụng escrow, dispute, user, asset, `packages/` hay compose (R6). **Chưa kiểm được:** các màn mới chưa có ai nhìn trên trình duyệt thật (không có Playwright); đó là việc của UAT ở mục 9.

## 5b. Sửa sau review cuối (15/10/2026)

**Ngân sách bộ nhớ job-service (mỗi pod).** File nằm cả trong RAM: 4 lượt tải × (50MB bản mã + 50MB bản rõ) ≈ 400MB, cộng 2 lượt `Complete` × (~50MB bản staging + ~50MB bản mã + kiểm zip, tối đa 1000 entry nhờ `zipRecordBound`) ≈ 220MB, cộng runtime ⇒ k8s `limits.memory: 1Gi`, `GOMEMLIMIT=900MiB`, `requests.memory: 256Mi`. Tăng `ATTACH_MAX_BYTES`, `maxDownloads` hay `maxScans` thì phải tính lại. Trước đợt sửa, một zip 51MB chứa 600K entry rỗng làm heap tăng 127MB ngay trong `zip.NewReader` (trước khi kịp đếm), và `archive/zip` chỉ so 16 bit thấp của số entry khai báo, nên chỉ đọc bản ghi cuối là chưa đủ: `zipRecordBound` còn đếm chữ ký central directory từ cả hai chỗ reader có thể bắt đầu.

**Ai dùng `filescan.Inspect`.** Chỉ job-service. dispute-service và asset-service chỉ dùng `filescan.Clamd`/`CleanFilename`/`StripFormat`/`ErrSizeLimit`, nên chặn zip trước `NewReader` **không** bảo vệ chúng (evidence và bundle M03 đi thẳng tới ClamAV và các guard zip riêng của asset-service). Brief ghi dispute-service dùng `Inspect`: không đúng.

**Kết quả đợt sửa** (lệnh chạy: `services/asset-service/test/e2e/README.md` và mục "Unit + integration" ở trên): Go trong `golang:1.26-alpine` trên Postgres dùng một lần: filescan 29, job 179, gateway 7, dispute 86, asset 128 PASS, 0 FAIL, 0 SKIP; pytest matching 64 passed; web vitest 141/141, tsc sạch, lint 0 lỗi; E2E `p3e2e`: `e2e_job.py` 34/34, `e2e_dispute.py` 137/137; gọi thật `POST /api/v1/matching/match` qua gateway ra JSON thô `{retrieval_method, matches}` và parser web đọc đúng thân đó.

**Chưa kiểm được:** không có trình duyệt thật (không có Playwright), nên màn AI Matching chỉ được kiểm bằng vitest với thân JSON chụp từ gateway.

## 6. Bẫy đã gặp

- **EICAR phải nằm trong `.zip` (hoặc loại khác mà `Inspect` cho qua).** Đặt tên `.png`/`.pdf` cho file EICAR thì bị `type_mismatch` ngay ở `Inspect`, không bao giờ tới clamd, nên E2E tưởng đã thử ClamAV mà thật ra chưa. `eicar.txt` bên trong một zip hợp lệ thì tới clamd và ra `Eicar-Test-Signature` ⇒ `infected`.
- **E2E đăng ký tối đa 5 tài khoản/giờ/IP** (user-service `register` 5/giờ ⇒ 429), còn mỗi lần chạy cần 4 tài khoản. Script xoá `auth:rl:*` trong Redis db 0 của stack `p3e2e` trước khi đăng ký. Đừng chạy script trỏ vào môi trường nào khác `p3e2e`.
- **Tài khoản client và tài khoản "bị khoá" phải mới ở mỗi lần chạy.** Strike nằm 30 ngày: dùng lại email cố định thì lần sau Submit/POST /jobs bị 403 `POSTING_BLOCKED` ngay từ đầu.
- **Không có API cấp quyền staff.** Moderator trong E2E = `INSERT INTO account_roles` cho role `MODERATOR` (và tắt `CLIENT`) rồi **đăng nhập lại**: JWT cũ giữ nguyên danh sách role cho tới khi hết hạn (15'). Tương tự, đổi persona bằng `PUT /me/role` cần `POST /auth/refresh` để token có role mới.
- **Presigned URL gắn với host.** `MINIO_PUBLIC_ENDPOINT` sai (ví dụ `minio:9000` trong container) ⇒ `SignatureDoesNotMatch` khi trình duyệt PUT. Trình duyệt còn cần CORS trên MinIO (compose dev đặt `MINIO_API_CORS_ALLOW_ORIGIN`).
- **`Complete` trả 503 ngay sau khi stack khởi động** vì ClamAV chưa nạp xong chữ ký; đây là hành vi đúng (nguyên tắc 1). Client và script phải thử lại.
- **`api-gateway` có `depends_on` asset/escrow/dispute-service**, nên `up api-gateway` trên stack E2E khởi động luôn các service đó dù E2E job không dùng.
- **Đổi `clamd.conf` không có hiệu lực cho tới khi `docker compose … up -d --force-recreate clamav`.** ClamAV cần ~1.2GB RAM (WSL chỉ 6GB), build image từng cái một vì build song song làm Docker treo.
- **`.dockerignore` là whitelist:** service mới phải thêm `!services/<svc>/` (job-service đã có). Build context là gốc repo vì `go.mod` có `replace` tới `packages/go-auth` và `packages/go-filescan`.
- **Cổng host 5432 là Postgres native** (sai mật khẩu). Dùng Postgres trong network docker, hoặc Postgres dùng một lần ở mục 5.
- **Python trên Windows ghi CRLF.** Dùng `open(p, 'w', newline='')`. Nhiều file trộn CRLF và LF (README/compose của E2E là CRLF); script sửa file phải giữ kiểu xuống dòng của từng file. `gofmt -l` liệt kê file CRLF có sẵn, đó không phải lỗi mới.
- **`ErrUploadMismatch` trả 400 `VALIDATION_ERROR`** (giống dispute), không phải 409. Message giữ lý do ("nothing was uploaded yet", "upload window expired") nhưng bỏ call path (`mismatchMessage`).
- **Xoá file đang quét dở vẫn đúng.** `Remove` xoá object ở cả staging lẫn attachments **trong transaction** (lỗi storage ⇒ rollback ⇒ thử lại vẫn thấy hàng); `Complete` đang chạy song song sẽ thấy hàng biến mất ⇒ 404 và tự dọn bản mã nó vừa ghi.
- **Danh sách công khai chỉ nhận bộ lọc an toàn:** `q` ≤ 100 ký tự, `skills` ≤ 15 mục, không ký tự điều khiển/UTF-8 hỏng (NUL làm Postgres lỗi 22021 ⇒ 500 trên endpoint không đăng nhập). `q` được escape cho LIKE nên `%`/`_` là ký tự thường.

- **E2E chạy lại trên volume cũ có thể ra `DUPLICATE_EXACT` giả** (`e2e_p3.py` "AI ERROR -> FAILED": zip cố định trùng lần chạy trước nên asset bị `REJECTED`). `TRUNCATE assets CASCADE` + `redis-cli FLUSHALL` trong stack `p3e2e` rồi chạy lại (README E2E).
- **`gofmt -l` liệt kê `internal/entity/job.go` chỉ vì working copy là CRLF** (`core.autocrlf=true`), bản trong index là LF và sạch. Không phải lỗi định dạng.
- **Gateway trả JSON thô cho `/matching/match`** (không có `data`), khác mọi route khác. Trước đợt sửa cuối client web gọi `api()` (đọc `env.data`) nên nhận `undefined` và màn AI Matching lỗi ở mọi job; test không bắt được vì mock bọc envelope. Nay `matchFreelancers` dùng `fetchRaw(...).json()` và test phục vụ JSON thô. Script đo/E2E cũng phải đọc `matches` ở gốc.
- **Điểm BM25 ≤ 0 không có nghĩa là "không liên quan" trên chỉ mục nhỏ.** BM25Okapi với 1 card cho kết quả đúng điểm âm, với 2 card cho điểm 0 (IDF ≤ 0). Vì vậy bộ lọc I5 dựa trên **từ chung** (`shares_a_term`), không dựa trên điểm. `test_match_tiny_index_keeps_real_matches` giữ điều này. Hư từ (a, in, for…) không tính là từ chung: lần gọi thật trên `p3e2e` cho thấy card Golang "khớp" job Figma chỉ vì cùng có "in"/"a" (`test_match_shared_function_words_only_is_no_match`). Không dùng `ENGLISH_STOP_WORDS` của sklearn vì nó chứa "go", "system", "front".
- **`fiber/middleware/limiter` kéo theo `tinylib/msgp`** (module mới trong go.mod của gateway), nên giới hạn matching là một cửa sổ cố định nhỏ trong `proxy.go`.
- **Job `minio-init` của k8s là bất biến:** đổi danh sách bucket rồi `kubectl apply` sẽ lỗi; `kubectl delete job minio-init -n freelance` rồi apply lại (lệnh `mc` idempotent).
- **Chạy matching trên stack mới thì chỉ mục rỗng** cho tới khi backfill (mục 4a).
- **Chạy `e2e_job.py` trên Windows cần `PYTHONIOENCODING=utf-8`.** Assert 16g in văn bản NDA tiếng Việt khi fail; stdout không phải UTF-8 ném `UnicodeEncodeError` và bỏ qua bước dọn.
- **Sửa job `nda` đang `open` phải gửi lại nguyên các trường NDA đã lưu.** Web luôn PUT cả body nên giữ nguyên là 200; đổi `visibility`, `nda_penalty_vnd` hay `nda_extra_terms` là 400 `fields.<tên>`. So sánh trên giá trị hiệu lực sau chuẩn hoá (R1), nên job `public` mang một `nda_penalty_vnd` lạc không bị 400.
- **Test `TRUNCATE` phải chạy trong transaction rồi `Rollback`.** Nếu trigger 0004 thiếu, `TRUNCATE` thật sự sẽ làm rỗng bảng của DB test (`TestStore_AppendOnly_Truncate_Rejected` làm vậy; nó cũng lấy khoá `ACCESS EXCLUSIVE` trong tích tắc).
- **CTE một câu lệnh của `InsertNDAAcceptance` không tự đủ.** Khi một lần ký giống hệt đang chạy song song và commit sau khi câu lệnh này bắt đầu, `ON CONFLICT DO NOTHING` không làm gì, mà snapshot của câu lệnh chưa thấy hàng kia ⇒ không có hàng trả về (`no rows in result set`). Vì vậy có nhánh đọc lại bằng câu lệnh mới khi gặp `pgx.ErrNoRows`; bỏ nhánh đó thì `TestStore_NDAAcceptance_ConcurrentSame_SecondGetsFirstRow` đỏ.
- **`applicants_count` đếm cả đề xuất client đã loại.** Đó là số công khai, ai cũng thấy; còn `job.updated` chỉ tới `ActiveApplicantIDs` (người chưa bị loại). Vì vậy hộp xác nhận khi sửa job đếm từ danh sách đề xuất của chủ job (`useJobProposals`), chỉ dùng `applicants_count` khi danh sách chưa tải xong. UAT U32 bắt lỗi này: hộp ghi 3 người trong khi chỉ 2 người được báo. Đừng trả số "chưa bị loại" trong `JobView`, vì khách sẽ suy ra được số người bị loại (D4).
- **Moderator đọc job `nda` cũng bị ghi log, chủ job thì không** (Q5), kể cả khi đọc qua hàng chờ kiểm duyệt. Test "chủ job không bị ghi" phải đọc thật rồi kiểm lỗi trả về; nuốt lỗi `Content` làm test đúng rỗng (`nda_integration_test.go:419-421` còn nuốt, xem mục 8).

- **E2E đoạn 21 vượt hạn mức ghi của job-service** (30 lần/phút/tài khoản, Redis **db 4**, khoá `job:rl:*`). Script xoá các khoá đó ở đầu đoạn 21 và trước 21i; xoá ở db 0 như `auth:rl:*` thì không có tác dụng.
- **Chuỗi ghi mọi hàng chữ ký, kể cả chữ ký đã hết hiệu lực.** Hợp đồng ký ở v4 rồi đổi sang v5 có ba sự kiện `contract_signature` trong proof, không phải hai.
- **Vòng neo đầu tiên trên DB đã có dữ liệu gom cả lịch sử** (NDA, chữ ký, access log từ trước). Trên stack E2E là 179 sự kiện trong một batch.
- **`go test ./...` trên một DB test dùng chung có thể deadlock** khi `TRUNCATE … CASCADE` (test append-only của repository) chạy cùng lúc với test usecase ở package khác. Dùng `-p 1`, hoặc một DB riêng cho mỗi package.
- **Hợp đồng mới được chèn ở version 1 với hash rỗng rồi mới `revise`** (CHECK `version >= 1`, và milestone/party tham chiếu hợp đồng nên nó phải có trước). Trong bộ nhớ `Create` đặt `c.Version = 0` để `revise` thấy thay đổi và ghi version 1 thật.
- **`-race` cần image Go không phải alpine** (cần cgo): chạy với `IMG=golang:1.26` (gotest.sh của plan), không phải `golang:1.26-alpine`.
- **Con trỏ vào `s.cards` của `boardState`**: `active()` trả `[]*BoardCard` trỏ vào slice `s.cards`. Thao tác nào `append` vào `s.cards` giữa chừng sẽ làm các con trỏ đó trỏ vào mảng cũ; hiện không thao tác nào làm vậy (`AddCard` insert thẳng xuống DB).
- **E2E 22j đo `unread_count` sau khi chuông đã đứng yên**: sự kiện của các đoạn trước (hợp đồng k22, job đóng) còn đang được giao khi đoạn 22 bắt đầu, nên lần chạy đầu thấy 14 → 17 dù tín hiệu bảng không tạo thông báo nào. Script chờ ba lần đọc liên tiếp bằng nhau rồi mới đo.
- **Job `design` gợi ý mẫu `uiux`, không phải `code`** (`SuggestedTemplate`); E2E 22a ghim điều đó. Category lạ hoặc rỗng ra `code`.
- **Kéo thả trên web chỉ được kiểm bằng `fireEvent`** (jsdom không có `DataTransfer`, nên `BoardView` giữ thứ được kéo trong một `ref`, không trong `dataTransfer`). Hành vi thật của trình duyệt và màn cảm ứng chưa có test tự động: UAT U44.
- **Tab "Bảng task" của hợp đồng đã huỷ** hiện khi `signed_at` khác NULL, kể cả khi hợp đồng đó chưa từng có bảng (tab báo "Freelancer chưa tạo bảng task"); `ContractDetail` không tải bảng chỉ để biết có hay không.
- **Pod notification-service bản cũ nhận thân tin tín hiệu** (`{recipient_id, type, contract_id}`) sẽ ghi log "notification missing" và bỏ qua, vô hại; thân tin thông báo cũ không đổi một byte, nên hai bản sống chung được trong lúc cập nhật cuốn chiếu.

## 7. Trần đã biết (`ponytail:`)

Mỗi dòng ứng với comment `ponytail:` **thêm trên branch này** (lọc từ `git diff --name-only ea30c1c HEAD`, 18 comment trong 14 dòng bảng). Các comment `ponytail:` có sẵn ở `asset-service` (`worker_usecase.go`) và `dispute-service` (`evidence_usecase.go`) không tính ở đây.

| Chỗ | Trần | Nâng cấp khi |
|---|---|---|
| `job-service/usecase/attachment_usecase.go` (`Complete`, `Content`: 2 comment) | Cả file (<= 50MB) nằm trong RAM, đã giải mã. Cổng 4 lượt tải/process là lớp bảo vệ | tăng `ATTACH_MAX_BYTES` hoặc cần nhiều replica => stream + seal theo chunk |
| `job-service/repository/store.go` `OpenJobs` (2 comment) | `ILIKE '%q%'` quét bảng, chỉ khớp title; lọc skills là seq scan trên job `open` | số job lớn => Meilisearch (đã có trong stack) / chỉ mục GIN `lower()` |
| `job-service/repository/store.go` `CountJobsSince` | Không index cho dòng đã xoá mềm | số job/client lớn => index `(client_id, created_at)` |
| `job-service/repository/proposals.go` `maxProposalList` | Không phân trang, trần 200 proposal mỗi list | job/freelancer vượt 200 => keyset cursor như list job |
| `job-service/usecase/proposal_usecase.go` `Submit` | Khoá hàng job (`FOR UPDATE`) làm các lần nộp vào cùng một job nối đuôi nhau và nối đuôi với `Close` | hàng nghìn ứng viên/job => `FOR SHARE` |
| `job-service/usecase/links.go` `LinkFlags` | Chỉ heuristic; link không có scheme ngoài các domain liên hệ không bị quét; moderator quyết định | cờ bị lách thật => parser URL hoặc danh sách domain |
| `job-service/usecase/validate.go` `ValidateDraft` | Cũng từ chối số âm và min > max, vì CHECK của bảng sẽ biến chúng thành 500 | không cần đổi |
| `go-filescan/inspect.go` `pdfActiveToken` | Tìm token thô; tên mã hoá `#xx` (ví dụ `/Java#53cript`) lọt qua `Inspect`, backstop là heuristic PDF của ClamAV | bị lách thật => parser PDF |
| `ai-service/app/matching/services/bm25_index.py` `_FUNCTION_WORDS` | Danh sách cố định các từ chức năng tiếng Anh không tính là "từ chung" khi lọc ứng viên | kết quả còn nhiễu => ngưỡng liên quan trên điểm rerank |
| `ai-service/app/matching/{consumer,router}.py` `apply_match_card` (2 comment, cùng nội dung) | Mỗi card = rebuild BM25 toàn bộ + lưu pickle toàn bộ: O(N) mỗi card, O(N^2) khi backfill | profile tăng => gộp/debounce lưu, hoặc chỉ mục tăng dần (OpenSearch) |
| `api-gateway/internal/proxy/proxy.go` `matchLimit` | Giới hạn 30/phút/account nằm trong bộ nhớ từng pod gateway (N pod ⇒ N×30), một mutex, burst tới 2× ở biên cửa sổ | gateway chạy nhiều pod => cửa sổ trong Redis |
| `user-service/usecase/match_card.go` `matchCard` | Card chỉ làm mới khi sửa profile/skills; đổi persona hoặc khoá tài khoản đợi lần sửa sau hoặc `make matching-backfill` | cần đúng tức thời => phát card từ các luồng đó |
| `apps/web/.../FreelancerApplyJobView.tsx`, `FreelancerRecommendations.tsx` (2 comment) | Chưa có projection tên client nên mọi client hiện "Client" | job-service/user-service trả tên hiển thị client |
| `apps/web/.../FreelancerJobListView.tsx` | Bộ lọc ngân sách chỉ áp dụng cho các trang đã tải | danh sách dài => `budget_min/max` phía server |

**Thêm ở Luồng A P0** (4 comment `ponytail:` mới, lọc từ `git diff 9de5996..HEAD`; các comment `ponytail:` khác nằm trong file đã đổi là những dòng có sẵn ở bảng trên):

| Chỗ | Trần | Nâng cấp khi |
|---|---|---|
| `job-service/repository/nda.go` `LogAccess` | Kiểm "đã có dòng trong cửa sổ dedupe" và insert là một câu lệnh nhưng không tuần tự hoá: hai lần xem đầu tiên đồng thời có thể cùng ghi, thừa một dòng vô hại | cần đúng một dòng mỗi giờ => advisory lock theo (job, tài khoản) hoặc unique index theo giờ |
| `job-service/usecase/job_usecase.go` `ListOpen` | Danh sách không bao giờ hiện chi tiết job `nda`, kể cả cho người đã ký (Q6) | cần hiện cho người đã ký => một query `HasNDAAcceptance` theo lô cho cả trang |
| `apps/web/.../client/JobAccessLogPanel.tsx` | Chỉ trang đầu (50 dòng); khi còn nữa (`next_cursor`) panel báo "Đang hiện 50 lượt mới nhất." nhưng chưa có "Xem thêm" | chủ job cần xem hàng cũ hơn => nút theo `next_cursor` |
| `job-service/usecase/validate.go` `shown` | Cấm ký tự Cf cũng cấm ZWJ của emoji ghép trong `summary` và `nda_extra_terms` (tiêu đề, mô tả không bị) | người dùng cần emoji ghép ở hai ô đó => chỉ cấm các điểm mã bidi và ký tự vô hình, cho ZWJ đi sau emoji |

Ngoài `ponytail:` còn các trần sau (không có comment):
- Rate limiter **fail-open** khi Redis lỗi (chỉ log). Khi đó chỉ còn hạn mức trong DB (10 job/ngày) và khoá strike.
- Cổng tải 4 slot là **mỗi process**: N replica ⇒ 4N.
- Quét lại chỉ xảy ra **lúc có người tải** file đã quá 168h. File không ai tải thì không bao giờ được quét lại bằng chữ ký mới.

## 8. Việc còn mở

**Đợt 2 phần B (ADR-018, nhánh `feature/contracts-dot2`), việc còn mở:**
- **Chờ owner:** duyệt ADR-018 (Proposed), chạy tay UAT U43–U50 (mục 9), chọn một PR cho cả Đợt 2 (nhánh `feature/contracts-dot2` đã chứa cả phần A và B).
- **Thứ tự triển khai:** notification-service trước (binding `job.board_changed`), rồi migration `0011`, rồi job-service; gateway không đổi.
- **Ngoài phạm vi (B16):** tệp đính kèm (làm cùng bàn giao ở P3), bình luận, duyệt thẻ (Q4), giao việc cho nhiều người, automation, chuông thông báo về bảng, app mobile, email, đánh dấu hợp đồng hoàn thành (tab "Hoàn thành" của Quản lý job vẫn trống).
- **Cột chỉ kéo thả được bằng chuột hay cảm ứng**, chưa có nút bàn phím để đổi thứ tự cột (thẻ có ←/→).
- **Tiêu đề thẻ nằm trong payload của hash chain và trong bảng chỉ ghi thêm**, nên không xoá được theo yêu cầu: cùng nhóm với thông tin pháp lý (NĐ 13/2023), cần thiết kế riêng trước khi có người dùng thật. Proof công khai không lộ chúng.
- **`MoveCard` ghi lại vị trí của mọi thẻ trong hai cột** (`ponytail:` ở `board_usecase.go`); chỉ ghi các thẻ đổi chỗ nếu một cột dài hàng trăm thẻ trở nên chậm. Giới hạn 300 thẻ đang hiện mỗi bảng chặn trần này.

**Đợt 2 phần A (ADR-017, nhánh `feature/contracts-dot2`), việc còn mở:**
- **Owner đã duyệt phần A (21/10, ADR-017 Accepted).** Còn chờ: chạy UAT U36–U42 (mục 9), chọn PR vào `develop`. Phần B (bảng task) đã làm xong theo [plan](../../docs/superpowers/plans/2026-10-21-dot2-phan-b-bang-task.md), xem ngay dưới.
- **Ngoài phạm vi (spec D19):** escrow và mọi luồng tiền, nghiệm thu và bàn giao, bản ghi quyền và chứng nhận, ký EIP-712, sửa milestone sau khi ký, nhiều freelancer một job, PDF/DOCX hợp đồng, mobile, email, tab "Đang làm" của Quản lý job.
- **Trước khi có người dùng thật:** tên và địa chỉ của hai bên nằm trong văn bản đã ký và trong bảng chỉ ghi thêm, nên chưa xoá được theo yêu cầu (NĐ 13/2023); mẫu `contract-v1` chưa qua luật sư; khoá neo của blockchain-service phải ở Vault và trỏ Fuji.
- **Kiểm thử:** `go test ./...` chạy song song các package trên **một** DB test có lần deadlock ở `TestNDAVersions_AppendOnly_UpdateDeleteTruncate55000` (`TRUNCATE … CASCADE` gặp test usecase đang chạy); chạy package đó riêng hoặc cả bộ với `-p 1` thì xanh (mục 6).

- **Chờ người dùng duyệt CHECKPOINT CUỐI:** thêm dòng Job Posting vào bảng "Module đã hoàn tất" của `CLAUDE.md` (HANDOVER này + ADR-008) rồi chọn cách merge/PR (`superpowers:finishing-a-development-branch`). Branch `feature/job-posting` chưa push.
- **Matching tiếng Việt chậm (~1.1-1.3s, mục tiêu < 500ms)** và request VI đầu tiên tải model dịch từ HF hub (~51s). Việc cần làm: nướng `opus-mt-vi-en` vào image (hoặc volume), nạp model lúc khởi động, cân nhắc cache bản dịch theo hash của câu hỏi hoặc dịch ở nền khi đăng job; SBERT fallback chưa đo.
- **Chưa có đối chiếu thị giác (ruling 26):** không chụp ảnh màn hình vì repo chưa có gói Playwright cho npm và thêm gói là dependency mới. Cần người dùng duyệt tay các màn U1–U8 trên trình duyệt.
- **Chưa có kiểm thử trình duyệt thật cho upload presigned** (CORS MinIO, PUT từ browser): E2E đi qua Python, vitest dùng mock.
- **Xoá job không xoá object.** `JobUsecase.Delete` chỉ đặt `deleted_at`; bản mã trong `job-attachments` (và staging nếu còn) ở lại, không ai tải được nhưng cũng không bị xoá. Với brief có dữ liệu cá nhân (Nghị định 13/2023) cần một việc dọn nền hoặc xoá object ngay trong `Delete`.
- **Hàng `pending` bị bỏ rơi không có người dọn.** Staging tự xoá object sau 1 ngày, nhưng hàng DB vẫn `pending` và vẫn chặn publish cho tới khi chủ job xoá (`pending_ids` có đủ để FE gợi ý "Xoá file đang treo"). Có thể thêm job dọn hàng `pending` quá 24h.
- **Không có xoay khoá `JOB_DATA_KEY`** và không có trường `key_version` trên hàng attachment.
- **`/metrics` chỉ là stub** (`job_service_up`). Cần counter cho upload theo verdict, strike, 503 từ scanner, slot tải đầy, rate limit; rồi dashboard Grafana và alert (gợi ý: `SECURITY:` trong log, tỉ lệ `SCAN_UNAVAILABLE`).
- **Không có UI kiểm duyệt** (chỉ API `GET /moderation/jobs`, `POST /moderation/jobs/:id/close`). Hậu kiểm (D12) chuyển sang tiền kiểm (`pending_review`) khi số cờ/ngày vượt khả năng xử lý.
- **Proposal chỉ tối thiểu:** chưa có chấp nhận/từ chối/thuê (ADR-008 D13) nên tab *Đang làm / Hoàn thành* ở quản lý job luôn trống, danh sách proposal chưa phân trang (trần 200), moderator chưa xem được proposal của job người khác, cover letter chưa quét lại như file, chưa có nút "mời" từ trang matching.
- ~~**Event `job.*`** và thông báo cho client khi có proposal.~~ Đã làm ở Đợt 0 (ADR-015): `job.proposal_submitted`, `job.proposal_withdrawn`, `job.closed`. Chưa có `job.published` hay sự kiện nào khác; thêm khi có consumer cần.
- **Giám sát ClamAV:** nếu freshclam hỏng, clamd vẫn chạy với chữ ký cũ và mọi file vẫn ra "sạch". Cần alert tuổi chữ ký.
- **Hoãn theo ADR-008:** thuê/escrow theo job, milestone, AI giá thật, đính kèm trong proposal, các loại asset khác, kiểm trùng/đạo nhái, Google Safe Browsing / hash VirusTotal, xác minh quyền xem Figma qua API.

**Đợt 1 (ADR-016, nhánh `feature/job-workflow-dot1`), việc còn mở:**
- **Owner đã duyệt (21/10):** UAT U28–U35 (mục 9: 8/8 đạt, U32 đạt sau một bản sửa), ADR-016 (Accepted) và dòng job-service trong bảng module của `CLAUDE.md`. Nhánh `feature/job-workflow-dot1` đã merge fast-forward vào `feature/notifications` tại `596c738`, và sẽ vào `develop` qua PR của `feature/notifications`, sau PR của stack. Nếu vitest cả bộ báo quá hạn 5 giây ở test wizard hay dashboard, xem máy có đang bận không: lúc làm phần B, khi CPU bị chiếm 63–85%, 12–16 test như vậy quá hạn; khi máy rảnh cả bộ xanh 460/460.
- **Ngoài phạm vi (spec D20):** thuê, hợp đồng, khoá NDA, bảng task (Đợt 2); mobile, email; mời lại sau khi bị từ chối; thông báo khi từ chối lời mời hay khi xác nhận lại; revision cho tệp đính kèm; khoá lạc quan khi sửa job (revision ở server luôn là bản đúng); cấp độ trong điểm phù hợp; phân trang đề xuất, lời mời và revision (revision giới hạn 200); tự dọn dữ liệu cũ.
- **Rủi ro đã biết (spec §6):** lời mời không kiểm được người nhận có phải freelancer không (spam bị chặn bằng hạn mức theo job); `/matching/score` dịch vi→en mỗi lần (khoảng 1 giây CPU, web cache 5 phút); thẻ hồ sơ đọc từng hồ sơ một (`ponytail:` ở user-service, đổi sang `ANY($1)` nếu chậm); đánh dấu lời mời `viewed` là một UPDATE trên đường đọc job, lỗi chỉ ghi log.
- **UAT 21/10 ghi nhận, chưa sửa:**
  - Chuông xếp tên trường theo khoá (`budget_max_vnd,description` thành "ngân sách, mô tả"), còn hộp xác nhận xếp theo thứ tự form ("mô tả, ngân sách").
  - Ngân sách tối thiểu và tối đa cùng hiện là "ngân sách", nên khung "Job đã đổi sau khi bạn nộp" có thể có hai dòng "ngân sách: …" khó phân biệt.
  - Ở màn hẹp (390px), thanh tab nhanh chỉ có các nút tiếng Anh có sẵn từ trước, không có Quản lý job, Đề xuất của tôi hay Lời mời; trên điện thoại chỉ vào được các màn này qua thông báo.
  - Trang sửa job và trang ứng tuyển còn chữ "Smart Contract Escrow" / "Escrow Protected", trái ADR-011.
- **Nhỏ, chưa sửa:** lời nhắn mời chỉ chặn ký tự điều khiển, chưa chặn ký tự định dạng Unicode (RLO) như văn bản NDA; chỉ người được mời thấy, dưới dạng chữ thường.

**Đợt 0 thông báo (ADR-015, nhánh `feature/notifications`), việc còn mở:**
- **Chờ owner:** chạy UAT U23–U27 ở mục 9, duyệt ADR-015 (Proposed -> Accepted), chọn merge hoặc PR (nhánh rẽ từ `integration/stack-check`).
- **Outbox:** chưa xử lý dòng "độc" (publish hỏng mãi) và chưa có trần hay cảnh báo cho `attempts`; một dòng như vậy chặn các dòng sau (nguyên tắc 30). Nên thêm alert trên số dòng `published_at IS NULL` và tuổi dòng cũ nhất.
- **Retention:** `job.outbox` chỉ lớn dần, chưa có dọn dòng đã publish hay partition theo tháng. Cũng áp dụng cho `notification.notifications`.
- **notification-service:** chưa có công cụ replay `notification-service.dlq` (replay thủ công bằng shovel hoặc publish lại từ giao diện RabbitMQ) và chưa có timeout cho từng message khi ingest. Một goroutine fan-out ghi tuần tự, nên một socket nghẽn làm chậm lượt đẩy của pod đó tới 10 giây.
- **Phạm vi chưa làm:** app mobile, email, sự kiện dispute/violation (ADR-006), chuông chỉ hiện 20 thông báo mới nhất (chưa phân trang).
- **Production:** đường WebSocket qua `next start` và ingress thật chưa kiểm; ingress phải chuyển `/api/v1/ws` tới gateway kèm header Upgrade.
- **k8s:** `infrastructure/k8s/deployments/notification-service.yaml` dùng `app-secrets`/`app-config`, mà hai cái này không có `INTERNAL_HMAC_SECRET` và không có `APP_ENV=production`. Trước khi lên k8s phải thêm cặp `notification-secrets`/`notification-config` (như `job-secrets`/`job-config`). Manifest của api-gateway cũng thiếu như vậy.

**Luồng A P0 (ADR-012), việc còn mở:**

**ADR-014 (NDA linh hoạt, nhánh `feature/nda-flexible`), việc còn mở:**
- **Chờ owner:** chạy UAT U16–U22 ở mục 9. Duyệt ADR-014 và bốn mẫu DEMO, rồi nhờ luật sư xem các mẫu. Chọn merge hoặc PR (nhánh rẽ từ `feature/job-estimate-vn`).
- Trong hộp thoại phiên bản mới ở chế độ file, chủ job chỉ thấy tên file và hash, chưa xem được bản vẽ PDF.
- `HasNDAAcceptance(hash)` chỉ còn test P0 dùng. Có thể xoá cùng các test đó.
- Chưa có chữ ký số theo Luật GDĐT 2023, chưa có DOCX, chưa có kiểm thử trình duyệt thật cho pdf.js và phần in A4.

- **Chờ owner (CHECKPOINT P0):** chạy UAT U1–U15 ở mục 9; duyệt ADR-012 (Proposed -> Accepted); chọn merge/PR nhánh `feature/luong-a-p0` (rẽ từ `feature/auth-privy`); nhờ luật sư xem `nda-v1` trước khi dùng với người dùng thật. Chỉ sau đó mới viết plan P1.
- **Dời sang P1 (ADR-012 "Hệ quả"):** (1) freelancer đã được thuê đọc được job `closed` (spec §4.2; cần bảng `contracts`); (2) NDA, chữ ký và `access_log` vào hash chain `chain_events` rồi neo Merkle (spec §5.4; cần outbox và publisher RabbitMQ). Tới lúc đó bằng chứng chỉ nằm trong Postgres, chống sửa bằng trigger.
- **Bảo mật, nên xử lý trước khi có người dùng thật:**
  - ~~`RenderNDA` luôn render mẫu v1.~~ Đã làm ở ADR-014: `RenderNDA` chọn mẫu theo `NDAMode`/`NDATemplate`, và `NDA()` render từ hàng phiên bản.
  - Không có gì ngăn người triển khai chạy image job-service cũ trên DB có job `nda`; guard ở `0003.down` chỉ chặn đường migration (nguyên tắc 20). Cần kiểm tra phiên bản schema lúc khởi động nếu muốn chặn cả image cũ.
  - Moderator có thêm role FREELANCER ký được NDA của job `closed`, và với nháp của người khác nhận 409 thay vì 404. Sửa: sau `readable`, `if j.Status != statusOpen { return ErrNotFound }`.
  - Ô tick "Tôi đồng ý" chưa gắn với hash đã đọc (chỉ reset khi `NDA_CHANGED`); hộp thoại bỏ qua `NdaTerms.accepted`, nên người đã ký thấy cổng NDA thêm một request.
  - Panel log chỉ hiện 50 dòng mới nhất; nay có dòng báo khi còn nữa nhưng chưa có "Xem thêm" (API có `next_cursor`). Nút "Ai đã xem / tải" cũng hiện cho nháp `nda` chưa publish.
- **Kiểm thử còn mỏng:** nối dây `AcceptNDA` ở handler (hash, user agent, IP -> 201) chỉ có E2E 16g/16l, không có handler test; `nda_integration_test.go:419-421` nuốt lỗi `Content`; E2E chạy trên image gateway và user-service 3 ngày tuổi (chỉ job-service được build lại); vitest có thể timeout ngẫu nhiên ở `ClientPostJobView` dưới tải (thấy 299/301 một lần, chạy lại 301/301, chưa tái hiện được).
- **Nhỏ, chưa sửa:** `ClientPostJobView.tsx` ~2830 dòng; lỗi 400 của server trên trường NDA chỉ hiện toast, trường chưa `aria-invalid`; nháp khôi phục của job đã publish ở nơi khác vẫn mở khoá ô NDA (server từ chối 400, an toàn); `nda_extra_terms` chỉ cắt khoảng trắng cuối dòng nên dòng trống đầu làm hash khác; nhánh số âm của `formatVND` không tới được.

## 9. Kết quả UAT (P0)

Kịch bản này là Phụ lục A của [plan P0](../../docs/superpowers/plans/2026-10-18-luong-a-p0-confidential-jobs.md); **chưa ai chạy** (Task 11 không có trình duyệt, ruling R3). Owner điền bảng ở CHECKPOINT P0.

- **Môi trường:** stack dev (`make up`, `make seed-demo`), web `cd apps/web && npm run dev`. Tài khoản demo `demo.*@example.com`, mật khẩu `Demo-Password-2026`. Dùng 1 client (A), 2 freelancer (F1, F2) và 1 cửa sổ ẩn danh chưa đăng nhập (G). Moderator: thêm role theo [docs/rbac.md](../../docs/rbac.md) rồi đăng nhập lại.
- **Ngày chạy:** ____ · **Người chạy:** ____
- Không đạt bước nào thì mở `fix/*` và viết test tái hiện trước khi sửa (`superpowers:systematic-debugging`).

| # | Ai | Thao tác | Kết quả mong đợi | Đạt/Không đạt |
|---|---|---|---|---|
| U1 | A | Đăng job, bước 1 chọn "Bảo mật (NDA)" | Hiện ô Tóm tắt (/300), Mức phạt, Phạm vi bổ sung, và câu "NDA giúp răn đe và truy vết, không chặn tuyệt đối việc rò rỉ." | |
| U2 | A | Bỏ trống tóm tắt, bấm Tiếp | Không sang bước 2, ô tóm tắt báo lỗi | |
| U3 | A | Điền đủ, bấm "Xem trước NDA" | Modal hiện văn bản có nhãn "BẢN DEMO", mức phạt định dạng "5.000.000 đồng" và phạm vi bổ sung | |
| U4 | A | Tải 1 file PDF, đi hết wizard, Đăng | Đăng thành công; trong "Quản lý job", job có nút "Ai đã xem / tải" | |
| U5 | G | Mở bảng job, tìm job vừa đăng | Thẻ có nhãn "Bảo mật (NDA)", chỉ hiện tóm tắt, không có mô tả hay tệp | |
| U6 | G | Mở chi tiết, bấm "Đọc và ký NDA" | Nhắc đăng nhập, không văng lỗi | |
| U7 | F1 | Mở chi tiết job | Thấy thẻ "Ký NDA để xem chi tiết", không có form ứng tuyển | |
| U8 | F1 | Mở modal, chưa tick | Nút "Ký NDA" bị khoá | |
| U9 | F1 | Tick, bấm "Ký NDA" | Trang tải lại phần chi tiết: mô tả, tệp PDF, form ứng tuyển | |
| U10 | F1 | Tải PDF, mở chi tiết thêm 2 lần, ứng tuyển | Tải đúng file; ứng tuyển thành công | |
| U11 | F2 | Mở cùng job | Vẫn chỉ thấy tóm tắt (chưa ký) | |
| U12 | A | Mở "Ai đã xem / tải" | Thấy F1: đúng 1 dòng "Xem chi tiết" và 1 dòng "Tải tệp …pdf", mới nhất trước, không có IP | |
| U13 | A | Sửa job: đổi tiêu đề, Lưu | Lưu được; ba trường visibility, mức phạt, phạm vi bổ sung bị khoá; tóm tắt vẫn sửa được; có chú thích "Không đổi được sau khi đăng" | |
| U14 | F1 | DevTools -> Network, xem JSON của `GET /api/v1/jobs/:id` | Không có `client_id` | |
| U15 | A | Đăng một job "Ẩn danh" | Có câu "Khi ký hợp đồng, hai bên sẽ thấy tên và địa chỉ của nhau."; G đọc được đầy đủ như job công khai (Q9) | |

**ADR-014 (U16–U22), chạy sau khi đã migrate 0005 và `npm run dev`:**

| # | Ai | Thao tác | Kết quả mong đợi | Đạt/Không đạt |
|---|---|---|---|---|
| U16 | A | Đăng job, chọn "Bảo mật (NDA)", chế độ "Mẫu theo ngành", mẫu Software | Các điều của mẫu được nạp. Điều "Phạt vi phạm" và "Ghi nhận trên Prova" có khoá, không sửa được. Có dòng "Các mẫu là BẢN DEMO". Thêm, xoá, đổi chỗ điều thường được | |
| U17 | A | Đi hết wizard, bấm Đăng | Mở "Xem trước NDA" dạng trang A4: quốc hiệu, Job ID, các điều đánh số, khối ký, mã SHA-256 rút gọn, nhãn BẢN DEMO. Chưa tick thì nút Đăng bị khoá; tick xong bấm Đăng thì job được đăng. "Tải PDF" mở hộp thoại in | |
| U18 | F1 | Ký NDA của job U17, rồi A vào "Quản lý job", bấm "Tạo phiên bản NDA mới", thêm một điều, Xem trước, tick, Tạo phiên bản 2 | F1 mở lại job thì thấy "NDA đã có phiên bản mới: cần ký lại", không có form ứng tuyển. F1 xem lại được "bản bạn đã ký (phiên bản 1)" | |
| U19 | F1 | Ký phiên bản 2 | Chi tiết và form ứng tuyển mở lại. Đề xuất đã nộp trước đó vẫn còn | |
| U20 | A | Đăng job NDA ở chế độ "Tải lên PDF", chọn một file PDF thật | Chip "Đang quét an toàn..." rồi "Đã quét: an toàn". Ô mức phạt bị ẩn. Xem trước NDA vẽ được từng trang PDF. Bấm "Chọn file khác" thì file mới thay file cũ; bấm "Xoá file" thì quay về "Chọn file PDF", và khi đó không đăng được vì chưa có file | |
| U21 | F2 | Mở job U20 khi chưa ký, đọc NDA rồi tải PDF | Đọc được NDA, nhưng mô tả và tệp brief vẫn khoá. A mở "Ai đã xem / tải" thì thấy dòng "Tải file NDA" của F2 | |
| U22 | A | Tạo PDF có JavaScript (ví dụ một file mẫu `/JavaScript`), chọn làm NDA rồi Đăng | Chip báo "Bị từ chối (…)", đăng bị chặn với thông báo file NDA bị từ chối | |

**ADR-015 (U23–U27), chạy sau `make up` (job-service đã migrate 0006, notification-service đã migrate 0001) và `npm run dev`.** Dùng hai trình duyệt: client A và freelancer F1 (moderator M ở bước U26: thêm role theo [docs/rbac.md](../../docs/rbac.md) rồi đăng nhập lại). Mỗi bước kiểm chuông trên header **mà không tải lại trang**, trừ U27.

| # | Ai | Thao tác | Kết quả mong đợi | Đạt/Không đạt |
|---|---|---|---|---|
| U23 | A, F1 | A đang mở trang bất kỳ và để yên. F1 nộp đề xuất vào một job `open` của A | Chuông của A tự đổi số (badge tăng) mà không cần tải lại trang. Mở chuông thấy "Có đề xuất mới cho job “…”" với tiêu đề đúng của job, in đậm vì chưa đọc | |
| U24 | A, F1 | F1 rút đề xuất vừa nộp | Chuông của A tự nhận thêm "Một freelancer đã rút đề xuất khỏi job “…”" | |
| U25 | A, F1 | F1 nộp lại đề xuất, rồi A đóng job (Quản lý job, Đóng) | Chuông của F1 báo "Job “…” đã đóng, đề xuất của bạn không còn được xét". A không nhận thông báo nào về chính hành động đóng của mình | |
| U26 | A, F1, M | F1 ứng tuyển một job `open` **khác** của A (job ở U25 đã đóng), rồi M gỡ job đó qua `POST /api/v1/moderation/jobs/:id/close` với lý do rõ ràng | Chuông của A thấy "Job “…” đã bị kiểm duyệt gỡ: <lý do>" (lý do không có tiền tố `moderation:`). Chuông của F1 báo job đã đóng | |
| U27 | A hoặc F1 | Bấm một thông báo chưa đọc. Quay lại, bấm "Đã đọc tất cả". Tải lại trang (F5) | Bấm thông báo thì về đúng tab (client: Quản lý job; freelancer: Danh sách job) và mục đó hết đậm, số badge giảm 1. "Đã đọc tất cả" thì badge mất. Sau F5 trạng thái đã đọc giữ nguyên và chuông vẫn nhận thông báo mới (socket nối lại sau khi phiên khôi phục) | |

**ADR-016 (U28–U35), chạy sau `make up` (job-service đã migrate 0008; notification-service lên trước job-service) và `npm run dev`.** Dùng client A, freelancer F1, F2, và F3 chỉ ký NDA mà không ứng tuyển. Bước U28 cần `services/user-service/scripts/backfill_match_cards.sql` để AI Matching có thẻ.

- **Ngày chạy:** 21/10/2026 · **Người chạy:** Claude Code. Chrome headless được điều khiển qua DevTools Protocol, mỗi người dùng một browser context riêng, trên stack `p3e2e`, với web chạy `next dev` từ worktree dot1. Mỗi bước có ảnh chụp và được đối chiếu với DB. Owner vẫn là người nghiệm thu.

| # | Ai | Thao tác | Kết quả mong đợi | Đạt/Không đạt |
|---|---|---|---|---|
| U28 | A | Mở AI Matching của một job `open`, tick 2 freelancer, bấm "Mời 2 người ứng tuyển", gõ lời nhắn ngắn rồi gửi. Mở Quản lý job, bấm "N ứng tuyển", sang tab "Đã mời" | Báo "Đã mời 2 người". Hai thẻ vừa mời có huy hiệu "Đã mời" và ô chọn bị tắt. Tab "Đã mời" liệt kê hai người với trạng thái "Chưa xem". Gõ số điện thoại vào lời nhắn thì bị từ chối | Đạt (21/10) |
| U29 | F1 | Chuông báo "Bạn được mời ứng tuyển job “…”". Bấm vào, mở màn "Lời mời", bấm "Xem job & ứng tuyển", rồi nộp đề xuất | Chuông mở đúng màn "Lời mời", thấy lời nhắn của A. Ở tab "Đã mời" của A, F1 chuyển sang "Đã xem" khi mở job, rồi "Đã ứng tuyển" sau khi nộp | Đạt (21/10) |
| U30 | A, F2 | F2 cũng nộp đề xuất. A mở trang ứng viên: đổi sắp xếp (điểm phù hợp, giá, thời gian nộp), lọc theo trạng thái, bấm "Rút gọn" một người, rồi "Loại" người kia và xác nhận | Mỗi thẻ có tên, link hồ sơ, điểm phù hợp kèm lý do (hoặc "Chưa có dữ liệu"), giá so với ngân sách. Người bị loại nhận thông báo "Đề xuất của bạn cho job “…” không được chọn" và thấy đề xuất ở tab "Bị loại". F1 không bao giờ thấy chữ "Rút gọn" ở phía mình | Đạt (21/10) |
| U31 | A, F3 | F3 ký NDA một job NDA của A rồi mở job, không ứng tuyển. A mở tab "Ai đã xem / tải", rồi bấm "Mời ứng tuyển" ở dòng của F3 | Dòng của F3 hiện tên và link hồ sơ, không có IP. Mời được F3 từ chính dòng đó; F3 nhận thông báo mời | Đạt (21/10) |
| U32 | A, F1 | A bấm "Sửa" trên job đang có F1 ứng tuyển: trang sửa hiện bước 1–3 trên một trang. A đổi mô tả và giảm ngân sách tối đa, bấm "Lưu thay đổi" | Không có thanh bước, không có nút "Đăng job". Hộp xác nhận ghi "1 freelancer đã ứng tuyển sẽ được thông báo về thay đổi này" (chỉ đếm người chưa bị loại, đúng những người sẽ được báo), liệt kê "mô tả: … → …" và "ngân sách: … → …", và dòng "Họ sẽ cần xác nhận lại đề xuất vì bạn đổi: mô tả, ngân sách". Bấm "Lưu thay đổi" mà không đổi gì thì báo "Không có thay đổi". F1 nhận "Client đã sửa job “…”: mô tả, ngân sách — hãy xác nhận lại đề xuất" | Đạt sau sửa (21/10). Lần đầu hộp ghi "3 freelancer" trong khi chỉ 2 người được báo, vì F2 (bị loại ở U30) vẫn bị đếm. Đã sửa ở `466ce99` và chạy lại: hộp ghi đúng 1 |
| U33 | F1, F2, A | F1 mở "Đề xuất của tôi", tab "Cần xác nhận lại": đọc khung "Job đã đổi sau khi bạn nộp", bấm "Vẫn giữ đề xuất", đổi giá rồi gửi. F2 (nếu còn đề xuất chờ) bấm "Rút đề xuất". Trong lúc F1 mở hộp "Vẫn giữ", A sửa job thêm một lần | Khung liệt kê đúng từng thay đổi cũ → mới. Gửi xong, đề xuất về tab "Đang chờ" với giá mới. Nếu A vừa sửa thêm thì F1 thấy "Client vừa sửa job thêm lần nữa, hãy xem lại thay đổi" và danh sách thay đổi được tải lại. Trên trang ứng viên, A thấy "Chờ xác nhận lại" trước, rồi "Đã xác nhận lại lúc …" | Đạt (21/10). F3 rút đề xuất thay F2, vì đề xuất của F2 đã bị loại ở U30 |
| U34 | A, F1, F3 | A tạo phiên bản NDA mới cho job NDA (Quản lý job, "Tạo phiên bản NDA mới", hoặc nút cùng tên ở trang sửa). F1 và F3 mở thông báo rồi mở job | F1 và F3 nhận "Client đã đổi NDA của job “…” (phiên bản 2). Đọc và ký lại để tiếp tục xem chi tiết."; A không nhận. Cổng NDA có nút "So sánh với bản bạn đã ký (phiên bản 1)": điều thêm có viền xanh, điều bỏ bị gạch, điều sửa hiện bản cũ và bản mới, đổi mức phạt có dòng in đậm "Mức phạt: X → Y". Ký lại thì mở được chi tiết | Đạt (21/10) |
| U35 | A, F1 | Xem menu bên trái và thanh tab mobile ở cả vai client lẫn freelancer; mở Quản lý job | Không còn mục "Dự án của tôi" hay nút "Projects". Quản lý job có 4 thẻ số (Đang tuyển · Ứng viên mới · Lời mời chờ trả lời · Job NDA đang mở) và tab lọc có số đếm; freelancer có thêm "Đề xuất của tôi" và "Lời mời" | Đạt (21/10). Màn 390px: xem mục 8 |

**ADR-017 (U36–U42), chạy sau `make up` (job-service đã migrate 0010; blockchain-service và Anvil hoặc Fuji cho U42) và `npm run dev`.** Client A, freelancer F1 và F2, cả hai đã nộp đề xuất vào một job NDA `open` của A (F1 và F2 đã ký NDA). Chưa ai chạy.

| # | Ai | Thao tác | Kết quả mong đợi | Đạt/Không đạt |
|---|---|---|---|---|
| U36 | A | Trang ứng viên của job: bấm "Thuê" ở đề xuất của F1 | Mở màn Hợp đồng ở bản nháp v1, có một milestone bằng giá và số ngày F1 đề xuất. Trên trang ứng viên, đề xuất của F1 có huy hiệu "Nháp" và nút "Mở hợp đồng"; không ai còn nút "Thuê". Màn Hợp đồng có hai câu "Bản demo: Prova chưa thu, giữ hay chi tiền cho hợp đồng này." và "Mẫu hợp đồng chưa được luật sư xem." | |
| U37 | A, F1 | A thêm một milestone, chọn "License không độc quyền" 12 tháng, điền tên pháp lý và địa chỉ, bấm "Gửi cho freelancer". F1 mở thông báo, điền tên, địa chỉ và một thành phần có sẵn, tick "Tôi đã đọc và đồng ý…" rồi "Ký hợp đồng" | Gửi thiếu một ô thì báo lỗi ngay ở ô đó, không gọi API. F1 nhận "Client đã gửi hợp đồng cho job “…”"; văn bản ghi đúng hai milestone, quyền và NDA áp dụng. Nút ký chỉ bấm được sau khi tick. Sau khi F1 ký, A nhận "Bên kia đã ký…" | |
| U38 | A, F1 | Trước khi A ký, F1 đổi địa chỉ và lưu. A (đang mở bản cũ) tick rồi bấm ký | A thấy "Hợp đồng vừa đổi sang phiên bản mới, hãy đọc lại rồi ký." và trang tải lại phiên bản mới; khung "Thay đổi so với phiên bản …" ghi "Freelancer: địa chỉ: cũ → mới". Chữ ký cũ của F1 không còn tính ("Freelancer: chưa ký") | |
| U39 | A, F1, F2 | Hai bên ký phiên bản hiện hành | Hợp đồng "Đã ký", job sang đóng (lý do được thuê). F2 nhận "Job “…” đã đóng…", F1 thì không. F1 vẫn mở được job đã đóng và đọc đủ mô tả, tệp | |
| U40 | A | Ở một job NDA khác có hợp đồng đã gửi, bấm "Tạo phiên bản NDA mới" và xem trước | Hộp thoại báo "Hợp đồng đã gửi cho freelancer. Sửa hợp đồng (đưa về nháp) rồi mới tạo phiên bản NDA mới; hai bên sẽ phải ký lại." Sửa điều khoản hợp đồng (về nháp) thì tạo được phiên bản NDA; gửi lại thì văn bản ghi NDA mới | |
| U41 | F1, A | F1 bấm "Từ chối" với một lý do. A tạo hợp đồng mới cho cùng đề xuất, gửi rồi "Huỷ hợp đồng" | Lý do trống thì không bấm được nút xác nhận. A nhận "Freelancer đã từ chối…"; trang ứng viên lại có "Thuê". F1 nhận "Hợp đồng của job “…” đã bị huỷ." và không có nút Huỷ khi hợp đồng còn chờ ký | |
| U42 | A | Đợi một vòng neo (`ANCHOR_INTERVAL`, hoặc khởi động lại job-service), mở lại hợp đồng U39; chạy `python services/job-service/scripts/verify_contract_proof.py --api http://localhost:8080 <id> --rpc <RPC> --anchor-address <địa chỉ neo>` | Khung "Bằng chứng trên blockchain" ghi "Đã neo lên Avalanche Fuji" kèm link tx. Script in `VERIFIED` và thoát 0. `GET /api/v1/contracts/<id>/proof` mở được khi chưa đăng nhập và không có tên, địa chỉ hay id tài khoản | |
| U43 | F1, A | F1 mở hợp đồng đã ký, tab "Bảng task". A mở cùng tab | F1 thấy hộp "Tạo bảng task cho hợp đồng này" với mẫu gợi ý theo loại job đã chọn sẵn (job thiết kế → UI/UX); bấm "Tạo bảng" ra bốn cột, cột cuối có dấu "✓ Xong". A thấy "Freelancer chưa tạo bảng task." và không có nút tạo | |
| U44 | F1 | Thêm vài thẻ; kéo thẻ sang cột khác, lên xuống trong một cột, kéo một cột; thử các nút ←/→ (cả trên điện thoại); đổi tên, thêm cột tới 6, xoá một cột trống, thử xoá cột còn thẻ, đặt cột khác làm "Xong" | Vị trí đúng sau mỗi lần thả; cột thứ 7 không thêm được; xoá cột còn thẻ báo "Chuyển hết thẻ sang cột khác trước…"; cột "Xong" không có nút xoá; ←/→ bị tắt ở cột đầu và cột cuối | |
| U45 | F1 | Mở một thẻ: mô tả, hạn, milestone, màu nhãn (đặt tên cho màu), checklist ba mục; tick một mục rồi "Lưu"; kéo một thẻ không có checklist vào "Xong" | Thanh % khớp B7: mỗi mục checklist là một đơn vị, thẻ không checklist là một; thẻ vào "Xong" tính đủ mọi mục; chữ có ký tự ẩn bị từ chối kèm lý do ở đúng ô | |
| U46 | A | Giữ màn bảng mở trong lúc F1 làm việc | A thấy bảng đổi trong vài giây mà không tải lại (tin đẩy, hoặc tối đa 15 giây); chuông không có thông báo mới; A không có nút sửa hay kéo, mở thẻ chỉ đọc | |
| U47 | F1, A | F1 đặt hạn hôm qua cho một thẻ chưa xong; làm vài thao tác | A thấy thẻ trong mục "Quá hạn" (và hạn đỏ trên thẻ); dòng thời gian của A chỉ có tạo thẻ, chuyển cột, hoàn thành, tick checklist, không có lần sửa chữ | |
| U48 | F1, A | F1 lưu trữ một thẻ rồi khôi phục | Khi lưu trữ, thẻ rời bảng và không còn trong %; mục "Đã lưu trữ" hiện nó cho cả A; khôi phục đưa nó về cuối cột cũ | |
| U49 | A, F1 | F1 mở bảng; A huỷ hợp đồng đã ký; F1 thử kéo một thẻ | F1 thấy "Hợp đồng đã huỷ, bảng chỉ còn để xem." và mọi nút sửa biến mất; hai bên vẫn xem được bảng | |
| U50 | A, F1 | A: Quản lý job, tab "Đang thực hiện". F1: menu "Đang làm". Bấm vào một hợp đồng; tải lại trang | Mỗi hợp đồng đã ký là một thẻ có % và số thẻ quá hạn (hoặc "Chưa có bảng"); bấm mở đúng tab bảng; URL có `contract=…&ctab=board` và tải lại vẫn ở tab đó | |
