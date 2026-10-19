# S1 — Gợi ý ngân sách theo đơn giá VN × ngày công, và ước lượng thời gian hoàn thành

- **Ngày:** 19/10/2026 · **Nhánh:** `feature/job-estimate-vn` (tách từ `feature/luong-a-p0`)
- **Nguồn yêu cầu:** mục 4 và 5 trong [backlog 18/10](../../backlog/2026-10-18-luong-a-p0-followups.md)
- **Thay thế:** [ADR-009](../../decisions/009-job-budget-pricing.md) J1, J2, J6, J7 (nguồn Upwork). Kết quả ghi ở ADR-013 sau khi chạy gate.
- **Kết quả:** [ADR-013](../../decisions/013-job-budget-vn-rates-effort.md). Mục 5 (thời hạn) đã build và qua gate nhưng không serve, vì nhãn là lúc hợp đồng đóng chứ không phải lúc xong việc. Các phần dưới giữ nguyên như lúc cam kết.
- **Thời điểm cam kết:** file này được commit **trước** khi chạy bất kỳ số đo nào của mục 3 và 4 (khối lượng, thời hạn). Các ngưỡng gate và danh sách từ khoá dưới đây không được sửa sau khi đã thấy số.

## 1. Vấn đề

Reviewer nhận xét rằng khoảng gợi ý 500.000–5.200.000 (thiết kế, P25–P75 Upwork) là không hợp lý, còn một khoảng kiểu 4.000.000–5.200.000 thì hợp lý. Probe ngày 19/10 trên holdout 2025 (n = 1.318) cho thấy độ rộng này là bản chất của dữ liệu Upwork, không phải lỗi code:

| Cách | Phủ job thật | Tỷ lệ max/min (trung vị) |
|---|---|---|
| P25–P75 theo danh mục (đang serve) | 53% | 11× |
| P40–P60 theo danh mục | 28% | 2,7× |
| Job tương tự theo title (kNN, k = 15–60) | 45–54% | 7–10× |
| Nhóm mịn nhất category × level × duration | – | 9× |
| Cùng một title trong 431K hợp đồng | – | 4–12× |

Không có cách nào dựa trên dữ liệu Upwork thu khoảng xuống cỡ 1,3× mà vẫn trung thực. Client Việt Nam nghĩ giá theo công thức **đơn giá × khối lượng**. Khi khối lượng đã biết, khoảng giá chỉ còn dao động theo đơn giá, nên tự nhiên hẹp.

## 2. Quyết định

| # | Quyết định | Ai chốt |
|---|---|---|
| D1 | Ngân sách = **đơn giá ngày công VN** (danh mục × cấp độ) × **khối lượng (ngày công)**. Bỏ nguồn Upwork. | User |
| D2 | Bước 3 có thêm ô **"Khối lượng ước tính (ngày công)"**. AI điền sẵn từ số giờ thật của các hợp đồng tương tự; client sửa được. | User |
| D3 | Đơn giá lấy từ **báo cáo lương công bố**. Đơn giá ngày = lương tháng ÷ 22 × 1,215. | User |
| D4 | Ô ngày công **chỉ dùng trong wizard**. Không lưu vào job, không đổi job-service, không thêm migration. Bản nháp local vẫn nhớ giá trị này. | User |
| D5 | Tất cả ô của bảng đơn giá lấy từ **một nguồn duy nhất**: TopCV, *Báo cáo thị trường tuyển dụng 2025–2026*. Ô nào nguồn không có số thì mượn hàng TopCV gần nhất và ghi rõ trong ô đó. Không trộn nguồn khác. | Ruling |
| D6 | Thời hạn (ngày lịch) được gợi ý theo **dải khối lượng**, từ ngày bắt đầu và kết thúc thật của hợp đồng. Hiển thị dưới dạng gợi ý kèm nút áp dụng. **Không** tự đổi ô "Thời hạn", vì ô này luôn có giá trị mặc định. | Ruling |
| D7 | Giữ nguyên route `POST /api/v1/pricing/job-budget` và limiter của gateway; chỉ đổi request và response. Field cũ `duration_days` bị bỏ qua, không trả 422. | Ruling |
| D8 | Chỉ gửi `title` và `skills` lên ai-service, vì đây là dữ liệu công khai kể cả với job NDA (ADR-012). **Không** gửi mô tả. | Ruling |
| D9 | Danh mục âm nhạc không có số TopCV nên dùng đơn giá thiết kế, kèm note `music_uses_design_rates`. Blockchain thiếu ô Senior nên mượn Software Engineer > 5 năm. | Ruling (owner xem lại) |

## 3. Bảng đơn giá (`app/pricing/vn_day_rates.json`, soạn tay)

Nguồn của mọi ô: TopCV, *Báo cáo thị trường tuyển dụng 2025–2026* (khoảng 300.000 tin tuyển dụng tính đến 8/10/2025). Mỗi ô ghi **trung vị thấp và trung vị cao** của lương tháng (VND). Cấp độ được ánh xạ như sau: beginner = 1 đến < 3 năm, intermediate = 3 đến < 5 năm, expert = > 5 năm.

| Danh mục | beginner | intermediate | expert | Hàng TopCV |
|---|---|---|---|---|
| programming | 12.636.000–23.400.000 | 15.795.000–25.458.000 | 21.000.000–36.504.000 | Software Engineer ([trang](https://www.topcv.vn/kham-pha-muc-luong-lap-trinh-vien)) |
| blockchain | 12.636.000–23.400.000 | 17.500.000–28.080.000 | 21.000.000–36.504.000 ¹ | Blockchain Engineer (cùng trang) |
| design | 10.182.000–16.970.000 | 12.300.000–20.500.000 | 21.000.000–36.504.000 ² | Nhân viên thiết kế đồ hoạ ([trang](https://www.topcv.vn/muc-luong-nganh-thiet-ke-do-hoa)) |
| marketing | 7.518.000–13.782.000 | 10.622.000–19.473.000 | 15.007.000–26.000.000 | Cấp bậc ngành Marketing ([trang](https://www.topcv.vn/review-tat-tan-tat-cac-vi-tri-va-muc-luong-nganh-marketing)) |
| writing | 11.390.000–17.368.000 | 10.622.000–19.473.000 ³ | 15.007.000–26.000.000 ³ | Content Marketing (trang Marketing) |
| music | = design | = design | = design | không có số (D9) |

¹ Không có số cho hàng Blockchain > 5 năm, nên mượn Software Engineer > 5 năm.
² Không có số cho thiết kế đồ hoạ > 5 năm, nên mượn UI/UX Design > 5 năm (trang lập trình viên).
³ Không có số cho Content Marketing từ 3 năm trở lên, nên mượn bảng cấp bậc ngành Marketing.

- **Công thức:** đơn giá ngày = lương tháng ÷ 22 ngày làm việc × 1,215. Hệ số 1,215 là 21,5% bảo hiểm mà chủ sử dụng lao động phải đóng: BHXH 17,5%, BHYT 3%, BHTN 1%. Nhờ đó đơn giá phản ánh chi phí thật để thuê một người tương đương.
- Code giữ nguyên số lương tháng như nguồn công bố và tự tính đơn giá ngày, để dễ đối chiếu ngược với nguồn.
- **Kiểm tự động:**
  - Đủ 18 ô.
  - Trong mỗi ô, thấp < cao.
  - Điểm giữa (thấp + cao) / 2 không giảm theo cấp độ. Writing có trung vị thấp của intermediate nhỏ hơn beginner vì mượn hàng, nên chỉ kiểm điểm giữa.
  - Ô nào cũng có `source`.

## 4. Khối lượng (ngày công)

- **Dữ liệu:** `Freelance Contracts` (asaniczka, khoảng 1,3 triệu dòng). Chỉ lấy hợp đồng hourly có `total_hours > 0`, có `end_date` hợp lệ, và `2007-01-01 ≤ start_date < 2025-01-01`, `end ≥ start`.
- **Danh mục:** lấy bằng `category_from_text(title)` như ADR-009. Nếu không ra danh mục thì dùng danh mục của từ khoá dịch vụ đầu tiên khớp (bảng dưới). Vẫn không ra thì loại dòng đó.
- **Loại dịch vụ:** dò theo thứ tự và lấy kết quả khớp đầu tiên trong danh mục, không phân biệt hoa thường. Lúc training dò trên title; lúc serve dò trên title cộng skills. Danh sách được chốt ngay bây giờ:

| Danh mục | dịch vụ: regex |
|---|---|
| design | `logo`: `logo` · `ui_ux`: `ui/ux\|ux/ui\|\bui\b\|\bux\b\|figma\|app design\|website design\|giao diện` · `video`: `video\|motion\|animation\|after effects\|dựng phim\|hoạt hình` · `illustration`: `illustrat\|drawing\|minh hoạ\|minh họa\|vẽ` · `print`: `banner\|flyer\|poster\|brochure\|packaging\|bao bì\|brand\|nhận diện` |
| programming | `website`: `wordpress\|shopify\|website\|web site\|landing page\|web app\|trang web` · `mobile_app`: `mobile app\|android\|\bios\b\|flutter\|react native\|ứng dụng di động\|app di động` · `automation`: `scrap\|crawl\|\bbot\b\|automation\|script\|tự động` |
| writing | `article`: `article\|blog\|bài viết\|content writ` · `translation`: `translat\|dịch thuật\|biên dịch\|phiên dịch` · `copywriting`: `copywrit\|product description\|mô tả sản phẩm` |
| marketing | `seo`: `\bseo\b` · `social`: `social media\|facebook\|instagram\|tiktok\|fanpage` · `ads`: `\bads\b\|google ads\|ppc\|quảng cáo` · `lead_gen`: `lead gen` · `email`: `email marketing\|newsletter` |
| music | `mixing`: `\bmix\|master` · `voice`: `voice ?over\|lồng tiếng` · `composition`: `compos\|song\|\bbeat\|jingle\|nhạc` |
| blockchain | `smart_contract`: `smart contract\|solidity\|hợp đồng thông minh` · `nft`: `\bnft\b` · `dapp`: `dapp\|defi\|web3` |

- **Nhãn:** `total_hours`. Cắt ngưỡng trên ở p99 của tập train (`config.PRICE_UPPER_Q`); bỏ các hợp đồng dưới 0,5 giờ.
- **Bảng phân tầng:** global → category → category × service. Mỗi nhóm phải có ít nhất 30 hợp đồng. Mỗi dòng của bảng là `[p25, p50, p75, n]` tính bằng giờ.
- **Đổi sang ngày công:** ngày = giờ ÷ 8, làm tròn rồi kẹp trong khoảng [1, 365].

## 5. Thời hạn (ngày lịch)

- **Nhãn:** số ngày lịch = max(1, ceil((end − start) / 1 ngày)), tính trên cùng tập hợp đồng ở mục 4.
- **Dải khối lượng** (ngày công = giờ ÷ 8): `≤1`, `1–3`, `3–10`, `10–30`, `>30`.
- **Bảng phân tầng:** global → band → category × band. Mỗi nhóm cũng cần ít nhất 30 hợp đồng.
- **Lúc serve:** chọn dải từ số ngày công đang dùng (client nhập, hoặc P50 do AI gợi ý). Mỗi quantile được kẹp ở mức ≥ số ngày công, vì một người làm 8 giờ/ngày không thể xong sớm hơn số ngày công.

## 6. Gate (cam kết trước khi xem số)

- **Chia theo thời gian:** train là các hợp đồng có `start_date < 2024-01-01`; test là các hợp đồng bắt đầu trong năm 2024.
- **Metric quyết định:** MedAE của P50 do đường serve trả ra (có tính cả các bước lùi về nhóm thô hơn), so với nhãn test. Đơn vị là giờ cho mục 4 và ngày lịch cho mục 5.
- **Luật serve:** một nhóm mịn hơn chỉ được serve khi MedAE của nó tốt hơn nhóm gốc ít nhất 10%. Nhóm gốc là `category` cho mục 4 và `global` cho mục 5. Nếu có nhiều nhóm qua gate thì serve nhóm mịn nhất. Ở mục 5, dải được lấy từ số giờ thật của hợp đồng test, tức là đo trường hợp khối lượng đã đúng.
- **Báo cáo kèm (không dùng để chọn):** MAE, độ phủ của [P25, P75], số dòng mỗi tập. Riêng mục 5 có thêm MedAE end-to-end, khi dải lấy từ P50 khối lượng do AI đoán thay vì giờ thật.
- **Bảng serve** được fit lại trên toàn bộ dữ liệu, cả train và test, giống ADR-009.
- **Nếu mục 4 không qua gate:** serve `category`. ADR-013 ghi rằng cần một **model text đã train** (title → giờ). Module 2 đã có code để làm việc này ở `src/models/effort_model.py`, nhưng không serve trong S1.
- **Nếu mục 5 không qua gate:** serve `global`, và ghi nhận tương tự là cần model đã train.

## 7. API (ai-service, `POST /api/v1/pricing/job-budget`)

**Request:**
```json
{ "category": "design", "level": "beginner", "title": "Thiết kế logo", "skills": ["Figma"], "effort_days": 8 }
```
- `category` là bắt buộc; các trường khác tuỳ chọn.
- `title`: tối đa 200 ký tự.
- `skills`: tối đa 20 phần tử, mỗi phần tử tối đa 50 ký tự.
- `effort_days`: số nguyên từ 1 đến 365.
- Field lạ (ví dụ `duration_days` cũ) bị bỏ qua.

**Response:**
- `p25`, `p50`, `p75` là ngân sách tính bằng VND = đơn giá ngày (thấp, giữa, cao) × `used_effort_days`. Mỗi số làm tròn đến 100.000 và kẹp trong 100.000–2.000.000.000 như trước.
- `effort_days {p25, p50, p75}`, `used_effort_days`, `effort_basis` (một trong `category_service`, `category`, `global`), `effort_sample_size`.
- `day_rate {lo, mid, hi}`: VND/ngày, làm tròn đến 1.000. `rate_level`: cấp độ đã dùng, mặc định là `intermediate`. `rate_source`: chuỗi trích dẫn nguồn.
- `duration_days {p25, p50, p75}`, `duration_basis`, `duration_sample_size`.
- `confidence`: `medium` khi `effort_basis != global` và n ≥ 100, các trường hợp khác là `low`.
- `source`: luôn là `"vn_salary_topcv_2025_2026"`. `currency`: `"VND"`. `notes`: danh sách ghi chú.

**Gateway:** không đổi. Route vẫn là `RequireAuth` + 30 lượt/phút/account.

## 8. Web (bước 3–4 của wizard)

- **Ô "Khối lượng ước tính (ngày công)"**
  - Đặt ngay trên các ô ngân sách.
  - Khi ô đang trống, AI điền `effort_days.p50` một lần cho mỗi gợi ý, theo đúng luật của J7: chỉ điền ô trống, client gõ gì thì giữ nguyên.
  - Giá trị không hợp lệ (ngoài khoảng 1–365) thì không gửi lên.
- **Hook** gửi `title`, `skills`, `effort_days` và chỉ bật từ bước 3 trở đi, để không gọi API theo từng phím gõ ở bước 1. Hook dùng `keepPreviousData` để card không nháy khi đổi số.
- **Card "AI đề xuất":**
  - Hiện công thức `N ngày công × lo–hi ₫/ngày`, kèm cấp độ và danh mục.
  - Ghi nguồn: TopCV 2025–2026 và số hợp đồng tương tự.
  - Nút "Dùng lại giá AI" giữ nguyên.
  - Các nhãn đang nhắc Upwork được thay bằng nhãn mới.
- **Gợi ý dưới ô "Thời hạn":**
  - Nội dung: "Job tương tự thường xong trong d25–d75 ngày (trung vị d50)".
  - Nút "Dùng d50 ngày" đặt giá trị cho ô thời hạn, và dời luôn deadline nếu client chưa tự chọn ngày, giống hành vi khi gõ tay vào ô.
- **Bước 4:** `aiPriceTiers` giữ nguyên, chạy trên `p25`, `p50`, `p75` mới.
- **Khi lỗi** (ai-service tắt hoặc bị 429):
  - Không hiện card, không hiện gợi ý thời hạn.
  - Ô ngày công để trống cho client nhập tay.
  - Bước 4 dùng mức demo như hiện nay.

## 9. Test

- **ai-service (pytest):**
  - Kiểm tra bảng đơn giá như mục 3.
  - Phép tính đơn giá ngày.
  - Dò dịch vụ trên title tiếng Anh và tiếng Việt.
  - Thứ tự lùi nhóm của khối lượng và của thời hạn.
  - Quantile thời hạn luôn ≥ ngày công.
  - Ngân sách = đơn giá × ngày công, làm tròn và kẹp đúng.
  - `effort_days` client gửi lên được ưu tiên.
  - Endpoint: 200, các trường hợp 422, và bỏ qua `duration_days`.
  - Artifact đã commit load được cho mọi danh mục × cấp độ.
  - Hàm gate trên dữ liệu giả lập: chỉ serve nhóm mịn khi tốt hơn ≥ 10%.
- **Web (Vitest):**
  - Body request của hook.
  - AI điền ngày công một lần.
  - Chữ trên card.
  - Nút gợi ý thời hạn đặt thời hạn và dời deadline khi deadline chưa bị chạm.
  - Draft lưu và khôi phục `effortDays`.
- **`scripts/smoke_test.py`:** cập nhật lại phần kiểm tra endpoint job-budget.

## 10. Ngoài phạm vi

- Lưu ngày công vào job (D4).
- Model text đã train (§6).
- Dữ liệu job thật của Prova; khi đủ job thật thì thay nguồn, như việc mở của ADR-009.
- Tỷ giá USD, vì không còn dùng.
