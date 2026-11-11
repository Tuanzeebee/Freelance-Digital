# Giải thích các hình đánh giá AI Similarity (Module 3) cho báo cáo NCKH

Tài liệu giải thích từng hình trong thư mục services/ai-service/app/similarity/module3_code/reports: hình thể hiện gì, cách đọc, kết quả chính, ý nghĩa và điều cần lưu ý khi đưa vào báo cáo. Mọi con số lấy từ lần chạy ngày 11/11/2026 (seed 42) của các notebook trong module3_code/notebooks.

## Bối cảnh đánh giá

- Bài toán: cho hai file mã nguồn, chấm mức độ giống nhau để phát hiện sao chép. Điểm chỉ là độ tương đồng (similarity), không phải kết luận vi phạm; vi phạm do quy trình tranh chấp và con người quyết định.
- Phương pháp (Prova): chuẩn hóa mã (bỏ comment, chuẩn hóa tên biến/literal), rồi kết hợp ba tín hiệu: winnowing fingerprint (0.7), so khớp chuỗi token (0.1) và cấu trúc AST (0.2). Một cặp bị gắn cờ khi điểm ≥ 0.445 và có ít nhất 3 fingerprint hiếm chung.
- Dữ liệu có nhãn: IR-Plag, ConPlag, SOCO (FIRE'14) và Project CodeNet, gồm 4 nhóm cặp: obfuscated (chép rồi ngụy trang), reimplemented (viết lại theo bài gốc), coincidental (cùng đề, viết độc lập, là negative khó) và unrelated (khác đề).
- Giao thức: chia train/val/test theo cặp, không để một file xuất hiện ở hai split. Trọng số và ngưỡng chỉ được chọn trên val; mọi con số báo cáo lấy trên test (560 cặp chưa từng dùng khi tinh chỉnh).

## Hình 1. Số cặp đánh giá theo nhóm và theo split

![Hình 1](phaseA_pairs_by_group_split.png)

*File: `phaseA_pairs_by_group_split.png`*

**Hình thể hiện:** Số cặp mã nguồn có nhãn trong từng nhóm (obfuscated, reimplemented, coincidental, unrelated), tách theo ba tập train, val, test.

**Cách đọc:** Mỗi cụm cột là một split; mỗi màu là một nhóm; số trên cột là số cặp.

**Kết quả chính:**

- Tổng 4.282 cặp: train 3.170, val 552, test 560.
- Test: 139 obfuscated, 18 reimplemented, 374 coincidental, 29 unrelated.
- Nhóm coincidental đông nhất ở cả ba split.

**Ý nghĩa:** Bộ đánh giá cố ý chứa nhiều negative khó (cùng đề bài, viết độc lập) để không bị "dễ giả tạo": nếu chỉ so cặp chép với cặp khác đề, mô hình nào cũng đạt gần 100%. Nhóm coincidental có mặt ở mọi split là điều kiện chấp nhận của giai đoạn chuẩn bị dữ liệu.

**Lưu ý:**

- Dữ liệu mất cân bằng (positive ≈ 28% ở test), nên dùng precision, recall, F1 và PR-AUC thay cho accuracy.
- Nhóm reimplemented chỉ có 18 cặp test: mọi kết luận riêng cho nhóm này có khoảng tin cậy rất rộng.

## Hình 2. Phân bố độ dài file theo nguồn dữ liệu

![Hình 2](phaseA_file_lengths.png)

*File: `phaseA_file_lengths.png`*

**Hình thể hiện:** Số dòng của mỗi file mã nguồn theo từng bộ dữ liệu (trục ngang cắt ở 400 dòng để dễ nhìn).

**Cách đọc:** Hộp là khoảng tứ phân vị (25%–75%), vạch giữa hộp là trung vị, các vòng tròn là giá trị ngoại lai.

**Kết quả chính:**

- Trung vị: CodeNet 33 dòng, IR-Plag 28, ConPlag 71, SOCO test 66, SOCO train 93.
- IR-Plag ngắn và rất đồng đều (tối đa 61 dòng); SOCO test có file dài tới 5.698 dòng.

**Ý nghĩa:** Dữ liệu là bài tập và bài thi lập trình, phần lớn ngắn. File ngắn và cùng đề dễ trùng nhau một cách tự nhiên, điều này giải thích vì sao IR-Plag có tỉ lệ gắn cờ nhầm cao nhất (12/15 cặp coincidental của IR-Plag ở tập test bị gắn cờ, xem bảng theo dataset trong notebook nckh_similarity_eval).

**Lưu ý:**

- Sản phẩm thật trên Prova thường là dự án nhiều file, dài hơn nhiều. Đây là giới hạn về tính đại diện của dữ liệu, cần ghi trong báo cáo.

## Hình 3. Chọn ngưỡng quyết định trên tập validation

![Hình 3](phaseD_threshold_sweep.png)

*File: `phaseD_threshold_sweep.png`*

**Hình thể hiện:** Precision, recall và F1 trên tập val khi thay đổi ngưỡng điểm từ 0.05 đến 0.95, với trọng số đã chọn.

**Cách đọc:** Ngưỡng càng cao thì precision càng tăng (ít cờ sai) nhưng recall giảm (bỏ sót nhiều hơn). Vạch đứt là ngưỡng được chốt.

**Kết quả chính:**

- Ngưỡng chốt 0.445 cho F1 lớn nhất trên val: 0.836.
- Quanh 0.42–0.47 đường F1 khá phẳng, nên lựa chọn ngưỡng ổn định.
- Từ khoảng 0.8 trở lên, precision trên val xấp xỉ 0.93–0.98.

**Ý nghĩa:** Ngưỡng được chọn hoàn toàn trên val, không nhìn test, nên số đo trên test là khách quan (không rò rỉ). Vùng precision cao từ 0.8 trở lên là căn cứ cho mức cảnh báo very_high.

**Lưu ý:**

- Hình dùng dữ liệu val; không dùng hình này để báo cáo độ chính xác cuối cùng.

## Hình 4. Phân bố điểm tương đồng theo nhóm trên tập test

![Hình 4](phaseD_score_dist_by_group.png)

*File: `phaseD_score_dist_by_group.png`*

**Hình thể hiện:** Histogram điểm fused của từng nhóm trên tập test; vạch đứt là ngưỡng 0.445.

**Cách đọc:** Mỗi hàng là một nhóm; trục ngang là điểm (0 đến 1), trục dọc là số cặp. Nhóm positive nên nằm bên phải vạch, negative bên trái.

**Kết quả chính:**

- Điểm trung bình: obfuscated 0.78, reimplemented 0.47, coincidental 0.29, unrelated 0.18.
- Obfuscated dồn về gần 1.0 (chép gần nguyên văn).
- Reimplemented nằm quanh ngưỡng; coincidental có một đuôi vượt ngưỡng.

**Ý nghĩa:** Có "vùng xám" chồng lấn giữa reimplemented và coincidental. Điều này chứng tỏ bộ dữ liệu không dễ một cách giả tạo, và giải thích vì sao F1 không đạt gần 1.0.

**Lưu ý:**

- Hình 7 (nckh_sim_score_by_group.png) cùng nội dung nhưng có thêm tỉ lệ gắn cờ; báo cáo chỉ nên dùng một trong hai.

## Hình 5. Ma trận nhầm lẫn và kết quả theo nhóm trên tập test

![Hình 5](phaseD_confusion_groups.png)

*File: `phaseD_confusion_groups.png`*

**Hình thể hiện:** Bên trái: ma trận nhầm lẫn của quy tắc gắn cờ. Bên phải: recall của các nhóm positive và tỉ lệ gắn cờ (flag rate) của các nhóm negative.

**Cách đọc:** Ô positive/flagged là phát hiện đúng (TP); negative/flagged là gắn cờ nhầm (FP). Ở biểu đồ phải, với positive thì cột cao là tốt; với negative thì cột thấp là tốt.

**Kết quả chính:**

- TP = 139, FN = 18, FP = 44, TN = 359, suy ra precision 0.760, recall 0.885, F1 0.818.
- Recall: obfuscated 0.92, reimplemented 0.61. Flag rate: coincidental 0.12, unrelated 0.00.
- Toàn bộ 44 FP đến từ nhóm coincidental; không có cặp khác đề nào bị gắn cờ.

**Ý nghĩa:** Hệ thống bắt tốt các bản chép có ngụy trang. Lỗi chủ yếu là gắn cờ nhầm các lời giải độc lập của bài toán tầm thường. Vì vậy cờ chỉ là gợi ý để người duyệt xem xét, không bao giờ tự động kết luận vi phạm.

**Lưu ý:**

- Hình này đã được tạo lại ngày 11/11/2026; bản cũ (138/19/45/358, recall reimplemented 0.56) là số trước đợt giảm false positive.

## Hình 6. Đường ROC và Precision–Recall: Prova so với từng tín hiệu và baseline

![Hình 6](nckh_sim_roc_pr.png)

*File: `nckh_sim_roc_pr.png`*

**Hình thể hiện:** Đường ROC (trái) và Precision–Recall (phải) trên tập test của 5 cách chấm: Prova (fused), từng tín hiệu riêng (winnow, token, AST) và baseline so khớp 5-gram trên mã thô (không chuẩn hóa).

**Cách đọc:** ROC càng sát góc trên-trái càng tốt; PR càng cao về phía phải càng tốt. AUC/AP trong chú thích tóm tắt mỗi đường bằng một số (1.0 là hoàn hảo).

**Kết quả chính:**

- ROC-AUC / PR-AUC: Prova 0.949 / 0.878; winnow 0.956 / 0.889; token 0.889 / 0.811; AST 0.894 / 0.812; baseline thô 0.974 / 0.937.
- Trên test, baseline thô cao hơn Prova một chút: ΔROC-AUC ≈ +0.024 (CI95 0.011–0.039), ΔF1 ≈ +0.04 (CI95 0.001–0.079, sát 0).
- Đường PR bắt đầu từ precision 0 vì cặp có điểm cao nhất (1.0) là một cặp coincidental gần như giống hệt nhau (chỉ khác tên biến), khả năng là nhãn chưa chuẩn.

**Ý nghĩa:** Winnowing là tín hiệu mạnh nhất, đúng với trọng số 0.7 đã chọn. Kết quả baseline thô cao hơn là phát hiện trung thực cần nêu: phần lớn cặp chép trong dữ liệu công khai giữ nguyên tên biến, trong khi chuẩn hóa làm lời giải độc lập trông giống nhau hơn.

**Lưu ý:**

- Phải đọc cùng Hình 9: lợi thế của baseline biến mất ngay khi người chép đổi tên biến.

## Hình 7. Phân bố điểm theo nhóm kèm tỉ lệ gắn cờ (tập test)

![Hình 7](nckh_sim_score_by_group.png)

*File: `nckh_sim_score_by_group.png`*

**Hình thể hiện:** Giống Hình 4, có ghi thêm tỉ lệ cặp bị gắn cờ của từng nhóm theo đúng quy tắc chạy thật (điểm ≥ 0.445 và ≥ 3 fingerprint hiếm chung).

**Cách đọc:** Như Hình 4; con số góc phải mỗi hàng là n và % bị gắn cờ.

**Kết quả chính:**

- Gắn cờ: obfuscated 92%, reimplemented 61%, coincidental 12%, unrelated 0%.

**Ý nghĩa:** Một hình cho thấy cả độ tách biệt giữa các nhóm lẫn hành vi thực tế của hệ thống. Đây là hình nên dùng trong báo cáo thay cho Hình 4.

## Hình 8. Độ tin cậy của 5 mức cảnh báo hiển thị cho người dùng

![Hình 8](nckh_sim_level_calibration.png)

*File: `nckh_sim_level_calibration.png`*

**Hình thể hiện:** Trong mỗi mức cảnh báo mà API trả về (safe, low, medium, high, very_high), tỉ lệ cặp là chép thật, kèm khoảng tin cậy Wilson 95% và số cặp n.

**Cách đọc:** Cột càng cao nghĩa là mức đó càng đáng tin; thanh lỗi là khoảng tin cậy 95%.

**Kết quả chính:**

- Tỉ lệ chép thật: safe 2% (n=270), low 13% (n=107), medium 51% (n=55), high 73% (n=55), very_high 97% (n=73).
- Tăng đơn điệu theo mức; very_high có CI95 khoảng 0.905–0.992.

**Ý nghĩa:** Mức cảnh báo có ý nghĩa thực: người dùng nhìn mức là biết khả năng chép. Từ đó có thể đề xuất chính sách: very_high đưa vào hàng chờ duyệt thủ công trước khi mint NFT; medium/high chỉ hiển thị gợi ý; safe cho qua.

**Lưu ý:**

- Các mức giữa có n nhỏ (55 cặp), nên khoảng tin cậy rộng.

## Hình 9. Khả năng chống ngụy trang: Prova so với baseline thô

![Hình 9](nckh_sim_robustness.png)

*File: `nckh_sim_robustness.png`*

**Hình thể hiện:** Tỉ lệ vẫn phát hiện được sau khi áp từng kiểu ngụy trang lên 50 file Java: đổi tên định danh, đổi literal, xóa comment, chèn comment rác, và kết hợp tất cả.

**Cách đọc:** Cột xanh là Prova, cột hồng là baseline 5-gram thô; mỗi phương pháp dùng ngưỡng riêng đã chọn trên val.

**Kết quả chính:**

- Prova: 100% ở mọi kiểu ngụy trang.
- Baseline thô: còn 14% khi đổi tên định danh và 8% khi ngụy trang kết hợp; vẫn 100% khi chỉ đổi literal hoặc comment.

**Ý nghĩa:** Đây là căn cứ chính cho việc chuẩn hóa mã. Đổi tên biến là thao tác ngụy trang rẻ nhất (IDE làm trong một giây); một hệ thống chống đạo mã trên marketplace có người cố ý né phải chịu được nó. Prova đánh đổi một ít F1 trên dữ liệu "chép thật thà" (Hình 6) để không bị qua mặt bằng cách đơn giản nhất.

**Lưu ý:**

- Cặp tự sinh được cách ly khỏi số đo chính, vì bộ chuẩn hóa được thiết kế để triệt tiêu đúng các biến đổi này (đánh giá vòng tròn). Hình chỉ chứng minh tính bất biến, không phải độ chính xác tổng quát.

## Bảng tổng hợp số liệu

| Chỉ số | Giá trị |
|---|---|
| Precision (test) | 0.760 (CI95 0.700–0.818) |
| Recall (test) | 0.885 (CI95 0.830–0.932) |
| F1 (test) | 0.818 (CI95 0.771–0.859) |
| Precision ở mức very_high | 0.973 (CI95 0.928–1.000) |
| ROC-AUC / PR-AUC | 0.949 / 0.878 |
| Recall obfuscated / reimplemented | 0.921 / 0.611 |
| Tỉ lệ gắn cờ nhầm nhóm coincidental | 0.118 |
| Truy vấn thật trên kho 15.429 file: tìm đúng nguồn cùng bài (top-1) | 0.631 |
| Truy vấn thật: gắn cờ nhầm lời giải CodeNet độc lập | 0.310 |
| Độ trễ truy vấn P50 / P95 | 32 ms / 197 ms |
| Phát hiện sau ngụy trang kết hợp: Prova / baseline thô | 100% / 8% |

## Giới hạn cần ghi trong báo cáo

- Dữ liệu là bài tập/bài thi lập trình ngắn (Java, C, C++, Python); sản phẩm thật trên Prova lớn hơn và đa dạng hơn. 11 ngôn ngữ khác chỉ có trong kho, chưa có cặp có nhãn.
- Nhóm reimplemented nhỏ (18 cặp test), nên kết luận cho nhóm này có độ bất định cao.
- Khi truy vấn trên toàn kho, lời giải CodeNet độc lập bị gắn cờ nhầm 31%, so với 8,5% khi chấm từng cặp CodeNet, vì kho có hàng trăm lời giải của cùng bài toán ngắn và chỉ cần một bản gần giống.
- Một số nhãn coincidental có thể chưa chuẩn (cặp gần như giống hệt nhau nhưng được gán là viết độc lập).

Nguồn: `notebooks/phaseA_data_stats.ipynb`, `notebooks/phaseD_eval.ipynb`, `notebooks/nckh_similarity_eval.ipynb`.
