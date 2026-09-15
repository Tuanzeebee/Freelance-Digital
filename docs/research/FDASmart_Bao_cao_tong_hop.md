# FDASmart — BÁO CÁO TỔNG HỢP
### Nghiên cứu thị trường tài sản số, định vị chống scam & kiến trúc module AI
*Tổng hợp từ Báo cáo Phần 1 (thị trường) và Phần 2 (chống scam + kỹ thuật AI)*

---

## TÓM TẮT ĐIỀU HÀNH

| Nội dung | Kết luận |
|---|---|
| **Pain point trọng tâm** | Chống scam/lừa đảo trong giao dịch tài sản số — không phải phí hoa hồng |
| **Phân khúc khởi đầu** | Source code / component / template lập trình |
| **Lợi thế cạnh tranh (USP)** | AI verification (đạo văn + malware) + NFT provenance + escrow/stake-slash |
| **Thị trường mục tiêu** | Việt Nam → Đông Nam Á → toàn cầu |
| **Module AI ưu tiên P0** | Reupload detection đa phương thức, Malware/License scanner, Graph anomaly detection |
| **Hướng nghiên cứu luận văn** | *AI-augmented fraud prevention in decentralized digital asset marketplaces* |

---

## 1. PHÂN TÍCH CUNG – CẦU

### 1.1. Bối cảnh thị trường

| Chỉ số | Giá trị | Nguồn |
|---|---|---|
| Creator economy toàn cầu | 205,25 tỷ USD (2024), CAGR 21–25% | Grand View Research |
| Kinh tế số Việt Nam (GMV) | 36 tỷ USD (2024), CAGR 16% | Google–Temasek–Bain e-Conomy SEA |
| Nhân lực CNTT Việt Nam | ~530.000–560.000 (+55–60k sinh viên/năm) | TopDev 2024-25, MIC |
| Xếp hạng crypto adoption VN | Hạng 4 toàn cầu (2025); ~31% dân số sở hữu crypto | Chainalysis 2025, Triple-A |
| Outsourcing phần mềm | Việt Nam thuộc top 6 toàn cầu | Kearney GSLI |

> **Hàm ý:** Việt Nam có **nguồn cung dồi dào** (developer) + **mức chấp nhận crypto cao nhất thế giới** → điều kiện lý tưởng cho một marketplace tài sản số phi tập trung khởi đầu từ phân khúc kỹ thuật.

### 1.2. Cấu trúc Cung – Cầu

| | **NGUỒN CUNG (Sellers)** | **NGUỒN CẦU (Buyers)** |
|---|---|---|
| **Chủ thể** | Developer/freelancer cá nhân; Designer UI/UX; Studio & agency nhỏ; Nhạc sĩ/producer; 3D artist; Sinh viên CNTT; AI creator (prompt, dataset, LoRA) | SME cần web/app giá rẻ; Developer & studio cần component tăng tốc; Content creator/YouTuber; Marketer & agency; Game dev indie; AI developer; Startup |
| **Động lực** | Thu nhập thụ động; tiếp cận thị trường toàn cầu; tái sử dụng công việc đã làm; thoát phụ thuộc client | Tiết kiệm thời gian & chi phí vs thuê ngoài; chất lượng ổn định; license rõ ràng; time-to-market |
| **Pain points** | Phí hoa hồng bào mòn lợi nhuận; bị ăn cắp/reupload; không kiểm soát royalty resale; **khó nhận thanh toán quốc tế** (PayPal hạn chế tại VN, phí 5–8%) | **Không xác minh được nguồn gốc/bản quyền**; rủi ro mua hàng đạo văn hoặc chứa malware; tranh chấp khó giải quyết; giá không minh bạch |

### 1.3. Phí của các sàn hiện tại (đối chuẩn định giá)

| Sàn | Mức phí | Ghi chú |
|---|---|---|
| **Envato/ThemeForest** | **50%** (phẳng, từ 01/7/2026) | Trước đó tác giả độc quyền chỉ chịu 12,5% → cú sốc lớn, tạo làn sóng di cư tác giả |
| Gumroad | 10% + 0,5 USD/GD (30% qua Discover) | |
| Creative Market | 12–50% | |
| Etsy (digital) | ~10–15% tổng | |
| Unity Asset Store | 30% | Fab (Epic) chỉ 12% → áp lực giảm phí |
| **Cơ hội FDASmart** | **Mục tiêu take rate < 10%** | Phí thấp là điều kiện gia nhập, **không phải** USP |

---

## 2. PAIN POINT CỐT LÕI: CHỐNG SCAM/LỪA ĐẢO

> **Đây là trục xoay chiến lược quan trọng nhất.** Phí thấp dễ bị sao chép; **chống scam bằng AI + on-chain provenance là hào cạnh tranh (moat) bền vững.**

### 2.1. Quy mô thiệt hại — cơ sở dữ liệu biện minh

| Phạm vi | Số liệu | Nguồn |
|---|---|---|
| **Việt Nam 2024** | **~18.900 tỷ đồng (~744 triệu USD)**; 1/220 người dùng smartphone là nạn nhân; chỉ 45,69% nạn nhân báo cơ quan chức năng | Hiệp hội An ninh mạng Quốc gia (NCA), khảo sát 59.000+ người |
| Việt Nam (case-based) | 4.200 tỷ đồng (2024); ~12.000 tỷ lũy kế 2019–2024 | Bộ Công an (A05) — chỉ tính án chính thức → phản ánh underreporting |
| **Gian lận digital goods toàn cầu** | 10,4 tỷ USD (2025) → **27,1 tỷ USD (2030), +162%** — nhanh hơn hàng vật lý | Juniper Research |
| eCommerce fraud toàn cầu | 44,3 tỷ USD (2024) → 107 tỷ USD (2029) | Juniper Research |
| **Scam crypto** | ~17 tỷ USD (2025); giá trị/lượt scam **+253%**; scam có AI **sinh lời gấp 4,5 lần**; impersonation **+1.400%** | Chainalysis 2026 Crypto Crime Report |
| Malware supply chain | **454.648** package độc hại mới (2025), >99% trên npm | Sonatype |

### 2.2. Phân loại 10 nhóm scam & khả năng xử lý của FDASmart

| # | Loại scam | Stake/Slash | Escrow | NFT Provenance | **Cần module AI?** |
|---|---|:---:|:---:|:---:|:---:|
| 1 | Non-delivery (không giao hàng) | ✅ | ✅ | — | Không |
| 2 | Rug/exit của seller | ✅ | ✅ | — | Không |
| 3 | **Reupload/đạo văn** *(phổ biến nhất)* | ⚠️ răn đe | — | ⚠️ chỉ trong sàn | **CÓ** — Duplicate detection |
| 4 | **License fraud** (bán không có quyền) | ⚠️ | — | — | **CÓ** — License scanner |
| 5 | **Malware/backdoor trong code** | ⚠️ | — | — | **CÓ** — Malware scanner |
| 6 | **Sybil / wash trading** | ⚠️ | — | — | **CÓ** — Graph anomaly (GNN) |
| 7 | **Fake review & rating manipulation** | — | — | — | **CÓ** — Review authenticity |
| 8 | **Deepfake identity / fake portfolio** | — | — | — | **CÓ** — PoP + SBT |
| 9 | Chargeback/buyer fraud | ⚠️ | ✅ một phần | — | **CÓ** — Behavioral anomaly |
| 10 | Rug pull (Web3 asset) | ✅ | ✅ | ⚠️ | **CÓ** — Contract audit AI |

> **Kết luận gap analysis:** Cơ chế on-chain là **điều kiện CẦN nhưng KHÔNG ĐỦ**. **7/10 loại scam chỉ giải quyết được bằng module AI.** → Đây chính là luận điểm trung tâm của luận văn.

### 2.3. Hạn chế của các giải pháp chống scam hiện có

| Giải pháp | Hạn chế cốt lõi |
|---|---|
| KYC | Bị deepfake vượt qua; tạo ma sát; rủi ro lộ PII |
| Escrow truyền thống | Không chống được reupload/malware; phụ thuộc bên thứ ba tập trung |
| Reputation system | Bị sybil & fake review thao túng (~24,7% sản phẩm Amazon có dấu hiệu thao túng review) |
| Manual review | Không scale, chậm, chi phí cao |
| Blockchain provenance đơn thuần | Chỉ chứng minh "ai mint trước", **không** chứng minh nội dung là hàng gốc/không độc hại |

---

## 3. NHÓM NGƯỜI DÙNG MỤC TIÊU

| Nhóm | Nhu cầu chính | Loại tài sản | Sẵn sàng chi trả | Tần suất GD | Vai trò | Ưu tiên |
|---|---|---|---|---|---|:---:|
| **Developer / Freelancer** | Thu nhập thụ động + tăng tốc dự án | Source code, component, plugin, template | TB–Cao | **Cao** | **Cả hai (mạnh nhất)** | **P0** |
| **Studio / Agency** | Tài nguyên chất lượng, license rõ ràng | Template, UI kit, 3D, game asset | **Cao** | **Cao** | Cả hai | **P0** |
| **Doanh nghiệp / SME** | Giải pháp rẻ, triển khai nhanh | Template web, source code, khóa học | **Cao** | TB | Chủ yếu mua | **P0** |
| **Game developer indie** | Asset tiết kiệm chi phí | 3D model, sprite, âm thanh, game asset | TB | **Cao** | Cả hai | P1 |
| **AI developer** | Dữ liệu & prompt chất lượng | Dataset, prompt AI, LoRA, model | TB–Cao | TB | Cả hai | P1 |
| **Sinh viên CNTT** | Học hỏi + thu nhập nhỏ | Code mẫu, template, e-book | Thấp | TB | Người bán mới nổi | P1 |
| **Creator / YouTuber** | Nội dung media | Nhạc, SFX, video, hình, LUT | Thấp–TB | **Cao** | Chủ yếu mua | P2 |
| **Nhạc sĩ / Producer** | Bán beat, nhạc nền | Nhạc, sample, sound effect | TB | TB | Người bán | P2 |
| **Giáo viên / Educator** | Bán/mua tài liệu giảng dạy | Khóa học, e-book, slide | TB | TB | Cả hai | P2 |

> **Chiến lược người dùng:** Khởi đầu từ **Developer/Freelancer Việt Nam** — vừa là nguồn cung dồi dào nhất (~560k nhân lực CNTT), vừa là người mua tích cực, vừa có mức chấp nhận Web3 cao nhất → tạo **network effect hai chiều** nhanh nhất.

---

## 4. ĐÁNH GIÁ TỪNG LOẠI TÀI SẢN SỐ

### 4.1. Nhóm tài sản truyền thống

| Loại tài sản | Quy mô/tăng trưởng | Cầu | Cung | Cạnh tranh | Tăng trưởng | Phù hợp FDASmart |
|---|---|:---:|:---:|:---:|:---:|:---:|
| **Source code/component** | Outsourcing IT ~744 tỷ USD | Cao | Cao (mạnh ở VN) | TB | Cao | **★★★★★** |
| **Template (web/design)** | Envato payout >1,3 tỷ USD, ~42.000 author | Cao | Cao | Cao | Cao | **★★★★★** |
| **Plugin** | Trong hệ CodeCanyon | Cao | TB | TB | Cao | ★★★★ |
| **Icon / UI Kit** | Trong design asset | Cao | Cao | Cao | Cao | ★★★★ |
| **3D Model** | ~1,7–2,1 tỷ USD, CAGR 9–19%; Sketchfab >5tr model | Cao | TB | TB | Cao | ★★★★ |
| **Game asset** | Unity Asset Store ~122k asset, 3,3tr dev | Cao | TB | TB | Cao | ★★★★ |
| **Prompt AI** | ~1,4 tỷ USD (2024), CAGR ~26% | Cao | TB | Thấp–TB | **Rất cao** | ★★★★ |
| **Dataset** | ~2,8–3,2 tỷ USD, CAGR 22–28% | Cao | **Thấp** | **Thấp** | **Rất cao** | ★★★★ |
| **Khóa học online** | E-learning ~320–370 tỷ USD, CAGR 13–20% | Rất cao | Cao | Cao | Rất cao | ★★★ |
| **Nhạc** | Royalty-free ~1,43 tỷ USD, CAGR 5,9% | TB | Cao | Cao | TB | ★★★ |
| **Sound effects** | Trong stock music | TB | TB | TB | TB | ★★★ |
| **Font** | Ngách design | TB | TB | TB | TB | ★★★ |
| **Notion template/LUT/planner** | Ngách mới, biên LN cao | TB | TB | Thấp–TB | Cao | ★★★ |
| **Hình ảnh (stock photo)** | ~5–6,9 tỷ USD, CAGR 6–9% | Cao | **Rất cao (bão hòa)** | **Rất cao** | TB | ★★ |
| **Video (stock footage)** | CAGR ~8,7% | Cao | TB | Cao | Cao | ★★ |
| **E-book/Sách số** | Lớn nhưng phổ thông | Cao | **Rất cao** | **Rất cao** | TB | ★★ |

### 4.2. Nhóm tài sản MỚI (mở rộng)

| Loại tài sản mới | Quy mô & tăng trưởng | Sàn thống trị | Rào cản | Phù hợp | **Rủi ro scam đặc thù** |
|---|---|---|:---:|:---:|---|
| **AI automation** (n8n/Make/MCP/AI agent) | n8n >10.000 template, định giá 2,5 tỷ USD; MCP từ 100k→8tr download (5 tháng), >10.000 server | n8n.io, GPT Store, MCP Hubs | Thấp–TB | **★★★★★** | Node thu thập credential; MCP server độc hại (supply-chain) |
| **Smart contract / Web3 boilerplate** | Loss do bug ~263 triệu USD H1/2025 | OpenZeppelin, Sherlock | **Cao** | **★★★★★** | Backdoor/honeypot; giả mạo báo cáo audit; reentrancy cố ý |
| **Micro-SaaS / Mobile app source** (Flutter/RN) | Nhu cầu "ship nhanh" tăng mạnh | CodeCanyon, Gumroad | TB | **★★★★★** | Malware `eval()` ẩn; secret hard-code; GPL contamination |
| **No-code template** (FlutterFlow/Webflow/Framer) | Webflow >7.000 template, ARR ~200tr USD; Framer ~2.500 | Marketplace chính chủ | Thấp–TB | **★★★★★** | Reupload; vi phạm license asset con bên trong |
| **LoRA / Model AI / ComfyUI workflow** | Civitai ~28.483 LoRA, ~3tr user, 12–13tr visit/tháng | Civitai, HuggingFace | TB | ★★★★ | Deepfake/NCII (Civitai bị Visa/MC cắt 5/2025); checkpoint chứa pickle độc |
| **Voice/TTS, voice cloning** | ~2,4 tỷ USD (2025) → 9,6 tỷ (2030), CAGR 26% | ElevenLabs, Respeecher | TB | ★★★★ | Voice cloning không consent; vi phạm quyền nhân thân |
| **Dataset ngành dọc / NLP tiếng Việt** | Ngách hiếm, nhu cầu train AI tăng | Kaggle, HuggingFace | TB | ★★★★ | PII leakage; nhãn giả; reupload dataset public |
| **Chrome extension / automation script** | Nhu cầu tự động hóa cá nhân | Chrome Web Store | Thấp | ★★★★ | Spyware/credential stealer |
| **Motion graphics / Lottie** | Trong hệ Envato (VideoHive) | Envato, LottieFiles | Thấp | ★★★ | Reupload; dùng nhạc/font không license |
| **CAD/BIM/VR/AR/avatar** | 3D marketplace ~1,7–2,1 tỷ USD | Sketchfab, CGTrader, TurboSquid | TB–Cao | ★★★ | Rip model; scan từ IP có bản quyền |
| **Học liệu/đề thi VN** | E-learning APAC ~28% share | Chợ tài liệu nhỏ lẻ, Facebook | Thấp | ★★ | Đạo văn; vi phạm bản quyền NXB |
| **Streamer asset** (overlay/emote) | Creator economy | Nerd or Die, Etsy | Thấp | ★★ | Reupload; AI-gen không disclosure |
| **Prompt pack / RAG knowledge base** | Bùng nổ cùng LLM | PromptBase, Gumroad | Thấp | ★★ | Reupload; prompt injection ẩn |

> **Khoảng trống thị trường then chốt:** Toàn bộ sàn hiện tại (Civitai, Webflow, Envato, Sketchfab, n8n.io) đều **tập trung**, dùng escrow truyền thống + manual review, **không có** NFT ownership, on-chain provenance hay stake/slash. Riêng **smart contract/Web3 boilerplate** là loại "on-chain native" nhất — có thể gắn audit-attestation dưới dạng SBT → khác biệt mạnh nhất.

---

## 5. TOP 5 PHÂN KHÚC NÊN ƯU TIÊN

| Hạng | Phân khúc | Quy mô | Network effect | Mở rộng | MVP validation | Doanh thu | **Lý do chọn** |
|:---:|---|:---:|:---:|:---:|:---:|:---:|---|
| **1** | **Source code / component / plugin** | Lớn | **Mạnh** (dev kéo dev) | Cao | **Dễ** | Cao | Lợi thế AI đạo văn + malware scanner **trực tiếp** giải quyết pain point; nguồn cung VN khổng lồ |
| **2** | **Template web/design & UI Kit** | Lớn | **Mạnh** | Cao | **Dễ** | Cao | Cầu ổn định; Envato tăng phí 50% → làn sóng tác giả di cư |
| **3** | **AI automation & no-code template** *(mới)* | Đang bùng nổ | TB–Mạnh | **Rất cao** | Dễ | Cao | Tăng trưởng nhanh nhất; chưa có sàn phi tập trung nào chiếm lĩnh |
| **4** | **Game asset & 3D model** | TB–Lớn | TB | Cao | TB | Cao | Cầu cao, cung vừa; cần module 3D similarity ở Scale |
| **5** | **Prompt AI & Dataset** | Đang nổi | TB | **Rất cao** | **Dễ** | TB | Cạnh tranh thấp nhất; dataset tiếng Việt là ngách khác biệt |

**Phân khúc CHƯA nên làm ở MVP:** stock photo (bão hòa), e-book phổ thông (cạnh tranh cực cao, không tận dụng được lợi thế công nghệ), video footage (chi phí lưu trữ/băng thông cao).

---

## 6. GÓC NHÌN NGHIÊN CỨU

### 6.1. Research Problem

> Các marketplace tài sản số hiện tại dựa vào **escrow tập trung + manual review + reputation system**, dễ bị tổn thương trước reupload/đạo văn, malware, sybil/wash-trading và fake review. Trong khi đó, cơ chế **on-chain thuần** (stake/slash, escrow, NFT provenance) là điều kiện *cần nhưng không đủ* — chỉ giải quyết được 3/10 nhóm scam. Bài toán nghiên cứu: **thiết kế và đánh giá một khung AI-augmented fraud prevention tích hợp on-chain cho decentralized digital-asset marketplace**, khả thi trên hạ tầng self-hosted chi phí thấp.

### 6.2. Research Questions

| Mã | Câu hỏi nghiên cứu |
|---|---|
| **RQ1** | Kết hợp on-chain stake/slash/escrow + AI verification giảm được tỷ lệ giao dịch gian lận bao nhiêu so với escrow đơn thuần? |
| **RQ2** | Module AI nào (duplicate / malware / graph anomaly) cho ROI phát hiện scam cao nhất trên hạ tầng self-hosted? |
| **RQ3** | Optimistic verification qua oracle có đảm bảo tính khả kiểm chứng (verifiability) và chi phí gas chấp nhận được không? |
| **RQ4** | Rào cản UX Web3 (ví, gas, KYC) ảnh hưởng thế nào đến ý định sử dụng của developer Việt Nam? |

### 6.3. Research Hypotheses

| Mã | Giả thuyết |
|---|---|
| **H1** | Duplicate + malware + graph anomaly detection kết hợp stake/slash làm giảm **đáng kể** tỷ lệ scam so với baseline escrow đơn thuần |
| **H2** | Các module nhẹ (pHash/CLIP, static+ML, GNN nhỏ) đạt F1/AUC **cạnh tranh** trên dataset công khai trong budget ~$15–20/tháng |
| **H3** | Optimistic verification **rẻ hơn và khả thi hơn** zkML ở quy mô capstone (overhead zkML 10^5–10^6 lần) |
| **H4** | Rào cản UX/ví crypto là yếu tố cản trở adoption **lớn hơn** lo ngại pháp lý |

### 6.4. Phương pháp nghiên cứu — Hỗn hợp (Mixed-method)

| Thành phần | Chi tiết |
|---|---|
| **Định tính** | Phỏng vấn sâu 15–25 developer/creator/SME về pain point scam; phân tích thematic |
| **Định lượng** | Khảo sát 200–400 người dùng tiềm năng; mô hình **TAM/UTAUT** đo ý định sử dụng |
| **Thực nghiệm kỹ thuật** | **Benchmark** từng module trên dataset công khai; **Simulation attack** (chèn reupload, sybil ring, wash-trading vào môi trường test); **Ablation study** (bật/tắt từng module đo đóng góp cận biên) |

### 6.5. Dữ liệu cần thu thập

| Bài toán | Dataset mở khả dụng |
|---|---|
| Fake review (EN) | OpSpam (1.600), Deception Corpus (3.032) |
| **Fake review (VN)** | **ViSpamReviews** (PhoBERT 86,89% macro-F1 binary), **UIT-VSFC** (16.175 câu), ViHSD (33.400), UIT-ViCTSD (10.000) |
| Malware code | Sonatype / Backstabber's Knife Collection, npm/PyPI malware samples |
| Graph anomaly | Elliptic (Bitcoin) + simulation tự sinh |
| AI-gen image | AIGCDetectionBench (~310K), GenImage |
| Audio fingerprint | AcoustID DB (>30 triệu fingerprint) |
| **Model tiếng Việt** | PhoBERT (VinAI, corpus 20GB), ViSoBERT, ViT5 (VietAI), VnCoreNLP (word segmentation bắt buộc) |

### 6.6. KPIs

| Nhóm | Chỉ số |
|---|---|
| **Hiệu năng AI** | Precision / Recall / F1 / AUC-ROC theo module; NDCG@10 cho matching; MAE/RMSE cho pricing |
| **Hiệu quả chống scam** | Tỷ lệ scam bị chặn trong simulation; **False-positive rate** (đo ma sát người dùng); tỷ lệ tranh chấp; thời gian giải quyết |
| **Hệ thống** | Latency end-to-end; chi phí gas/giao dịch; chi phí hạ tầng/tháng |
| **Kinh doanh** | GMV; số GD thành công; take rate thực tế; tỷ lệ giữ chân seller/buyer; CAC; tỷ lệ chuyển đổi ví Web3 |

---

## 7. MODULE AI CẦN THỰC THI

### 7.1. Đánh giá 3 module HIỆN CÓ dưới góc nhìn chống scam

| Module hiện có | Kỹ thuật | Giá trị chống scam | Nâng cấp đề xuất |
|---|---|---|---|
| **M1 — AI Matching** | BM25 core (NDCG@10 = 0,210 vs SBERT 0,127 trên 105K Upwork jobs); Helsinki-NLP MT cho tiếng Việt; SBERT fallback | **Gián tiếp** — retrieval tốt giúp phát hiện listing trùng lặp ở tầng text | Dùng làm tín hiệu đầu vào cho reupload & fake-listing detection |
| **M2 — AI Pricing** | XGBoost, two-mode bootstrap, group-aware split theo `seller_id`, leakage detection, cold-start confidence tiers | **TRỰC TIẾP CAO** — mô hình giá kỳ vọng cho phép flag giá bất thường (quá thấp = bait/reupload; giá+volume bất thường = wash trading) | Thêm lớp **anomaly trên residual** — chi phí gần như bằng 0 |
| **M3 — Plagiarism Detection** | tree-sitter AST, matched_spans, hard-negative construction | **TRỰC TIẾP CAO NHẤT** — lõi chống reupload cho source code | Mở rộng **cross-seller toàn sàn**; giảm false positive; tích hợp license/secret/malware scan |

### 7.2. Danh mục 11 module AI ĐỀ XUẤT

| # | Module | Bài toán ML | Kiến trúc/Thuật toán | Metric & Baseline | Chi phí (k3s $15–20/th) | Ưu tiên | Giai đoạn |
|:---:|---|---|---|---|:---:|:---:|:---:|
| **1** | **Reupload/near-dup ảnh & UI** | Retrieval/similarity | pHash/dHash + CLIP ViT-B/32 + FAISS | Precision@k, Recall; baseline pHash-only | **Thấp** (CPU) | **P0** | MVP |
| **2** | Audio fingerprint | Fingerprint matching | Chromaprint (AcoustID) + hash index | TP/FP rate; baseline exact-hash | Thấp (<100ms/2ph audio) | P1 | Growth |
| **3** | **Malware/backdoor scan code** | Classification + static analysis | tree-sitter AST + Semgrep/Slither + gradient boosting | Precision/Recall/F1; baseline rule-only | TB (CPU) | **P0** | MVP |
| **4** | License/dependency compliance | Rule + classification | SPDX detection + dependency graph (GPL contamination) | Accuracy phát hiện license | Thấp | P1 | Growth |
| **5** | **Graph anomaly (sybil/wash/collusion)** | Graph anomaly / node classification | GraphSAGE/GAT + Isolation Forest | AUC-ROC, F1; baseline Isolation Forest | TB (CPU) | **P0** | MVP→Growth |
| **6** | Review authenticity | Text classification | **PhoBERT/ViSoBERT** (VN) + RoBERTa (EN) | F1, AUC; baseline BERT (~91%) | Thấp–TB (fine-tune thuê GPU giờ) | P1 | Growth |
| **7** | AI-generated content detection | Binary classification | CLIP-ViT detector + DRCT reconstruction | AUC (SOTA ~0,945 zero-shot) | TB | P2 | Scale |
| **8** | Deepfake/identity verification | PoP + liveness | Tích hợp World ID/Human Passport + **SBT**, không tự train | FAR/FRR | Thấp (tích hợp bên thứ 3) | P1 | Growth |
| **9** | 3D model similarity | Embedding/retrieval | Multi-view render + CLIP / point-cloud embedding | Precision@k | **Cao** (render tốn) | P2 | Scale |
| **10** | Dataset quality & PII scanner | NER + rule | Presidio (PII) + thống kê chất lượng | Recall PII | Thấp | P2 | Scale |
| **11** | Prompt injection detection | Text classification | DeBERTa/PhoBERT fine-tune | F1 | Thấp | P2 | Scale |

### 7.3. Chi tiết 3 module P0 (bắt buộc cho MVP)

**① Reupload/Near-duplicate đa phương thức**
- *Bài toán:* Cho asset mới upload, tìm asset gần trùng đã tồn tại trên sàn.
- *Ảnh/Icon/UI:* pipeline **pHash/dHash** (bắt crop, đổi màu, sửa nhỏ) **+ CLIP embedding** (bắt trùng ngữ nghĩa/tái tạo) → index vào **FAISS**; ngưỡng Hamming distance + cosine similarity.
- *Code:* mở rộng M3 sẵn có sang **cross-seller matching**.
- *Vì sao P0:* reupload là loại scam được báo cáo **phổ biến nhất** trên marketplace freelance.

**② Malware/Secret/License Scanner cho source code**
- Kết hợp **static analysis** (Semgrep patterns; **Slither** cho Solidity; phát hiện `eval()`, obfuscation, network call đáng ngờ) + **secret detection** (regex/entropy) + **ML classifier** trên feature AST (tái dùng tree-sitter).
- *Vì sao P0:* source code là mặt hàng lõi; Sonatype ghi nhận **454.648 malware package mới (2025)**, >99% trên npm.

**③ Graph Anomaly Detection**
- Mô hình hóa user / giao dịch / device / IP thành đồ thị; **GraphSAGE/GAT** phát hiện sybil ring & collusion; **Isolation Forest** trên feature (tần suất, thời điểm, self-dealing) phát hiện wash trading.
- Đồ thị giai đoạn đầu nhỏ → chạy CPU được; thiếu dữ liệu thì bootstrap bằng **simulation attack**.

### 7.4. Kiến trúc tích hợp On-chain / Off-chain

```
┌─────────────────────────────────────────────────────────┐
│  OFF-CHAIN (k3s self-hosted)                            │
│  ┌────────────────┐   ┌──────────────┐  ┌────────────┐  │
│  │ Go + Fiber     │──▶│  RabbitMQ    │─▶│ Python     │  │
│  │ API Gateway    │   │  (async job) │  │ FastAPI    │  │
│  └────────────────┘   └──────────────┘  │ AI Modules │  │
│         │                                │  M1–M11    │  │
│         ▼                                └─────┬──────┘  │
│  PostgreSQL / MongoDB / Redis                  │         │
│         │                                      ▼         │
│         └────────────▶ IPFS (evidence, file lớn)         │
└─────────────────────────────────┬───────────────────────┘
                                  │  verdict + evidence hash
                                  ▼
                          ┌───────────────┐
                          │ ORACLE        │  Optimistic (kiểu UMA)
                          │ (challenge    │  → cửa sổ tranh chấp
                          │  window)      │  → escalate Kleros nếu bị thách thức
                          └───────┬───────┘
                                  ▼
┌─────────────────────────────────────────────────────────┐
│  ON-CHAIN (Avalanche C-Chain) — AssetRegistry.sol       │
│  Chỉ lưu commitment: hash(verdict) + CID(IPFS)          │
│  Trigger: stake / slash / escrow release                │
└─────────────────────────────────────────────────────────┘
```

| Quyết định thiết kế | Lựa chọn | Lý do |
|---|---|---|
| Chạy AI ở đâu? | **100% off-chain** | Gas không khả thi cho inference |
| Lưu gì on-chain? | **Chỉ hash verdict + IPFS CID** | Tối thiểu gas; có thể **batch** nhiều verdict vào 1 commitment |
| Verifiability | **Optimistic verification (kiểu UMA)** | Verdict finalize nếu không bị thách thức trong cửa sổ; bị thách thức → escalate hội đồng juror kiểu Kleros |
| **zkML?** | **KHÔNG** — chỉ nêu ở "future work" | Overhead **10^5–10^6 lần** (zkVM) → bất khả thi cho capstone self-hosted |
| Latency | Tách biệt: AI (giây) ≠ on-chain finality | Không block UX người dùng |

---

## 8. LỘ TRÌNH 3 GIAI ĐOẠN

### GIAI ĐOẠN 1 — MVP (0–12 tháng)

| Hạng mục | Nội dung |
|---|---|
| **Phân khúc** | Source code / component / template lập trình + mobile app source (Flutter/RN) |
| **Người dùng** | Developer & freelancer Việt Nam |
| **Module AI (P0)** | ① Reupload cross-seller đa phương thức (mở rộng M3 + pHash/CLIP)<br>② Malware/secret/license scanner<br>③ Anomaly layer trên M2 Pricing (gần như "free") |
| **On-chain** | Smart contract escrow + NFT license trên Avalanche **testnet → mainnet** |
| **Thanh toán** | **Fiat (VND/VietQR/ví nội địa) SONG SONG crypto** — bắt buộc, vì rào cản ví Web3 lớn |
| **Milestone** | 500–1.000 seller đầu tiên; vài trăm giao dịch validation; module plagiarism đạt precision/recall mục tiêu; take rate < 10% |

### GIAI ĐOẠN 2 — GROWTH (12–30 tháng)

| Hạng mục | Nội dung |
|---|---|
| **Phân khúc mở rộng** | **AI automation (n8n/MCP)**, no-code template, smart contract/Web3 boilerplate, game asset, 3D, prompt/dataset, khóa học lập trình |
| **Module AI (P1)** | ⑤ Graph anomaly (sybil/wash/collusion)<br>⑥ Review authenticity (PhoBERT/ViSoBERT)<br>⑧ PoP (Human Passport) + **SBT reputation**<br>② Audio fingerprint, ④ License scanner |
| **On-chain** | **Optimistic oracle** đưa verdict AI on-chain trigger slash; dispute resolution (ERC-792/1497, tham khảo Kleros/UMA) |
| **Thị trường** | Mở rộng Đông Nam Á |
| **Milestone** | GMV mục tiêu; take rate cạnh tranh rõ rệt so với Envato 50%; tỷ lệ giữ chân seller cao; tỷ lệ scam bị chặn đo được |

### GIAI ĐOẠN 3 — SCALE (30+ tháng)

| Hạng mục | Nội dung |
|---|---|
| **Phân khúc** | Toàn bộ danh mục: LoRA/model AI, voice cloning (consent-based), CAD/BIM/VR-AR, dataset ngành dọc |
| **Module AI (P2)** | ⑦ AI-gen content detection, ⑨ 3D similarity, ⑩ PII scanner, ⑪ Prompt injection detection |
| **Hạ tầng** | Mở API/SDK; multi-chain; quản trị phi tập trung (DAO) |
| **Pháp lý** | Tuân thủ **CASP** theo Nghị quyết 05/2025/NQ-CP; Luật Công nghiệp công nghệ số 71/2025/QH15 (hiệu lực 01/01/2026) |
| **Milestone** | Network effect tự duy trì; mở rộng toàn cầu; dispute resolution production-grade |

---

## KHUYẾN NGHỊ CHIẾN LƯỢC & MỨC ĐỘ TỰ TIN

| # | Khuyến nghị | Tự tin | Lý do |
|:---:|---|:---:|---|
| 1 | Khởi đầu MVP với **source code/template** | **CAO** | Lợi thế AI (đạo văn + malware) khớp trực tiếp pain point; nguồn cung ~560k nhân lực CNTT VN |
| 2 | Định vị USP là **"chống scam bằng AI + NFT provenance"**, không phải phí thấp | **CAO** | Phí dễ bị sao chép; chống scam là moat bền vững; 7/10 loại scam chỉ AI giải quyết được |
| 3 | Xây **lớp thanh toán fiat song song crypto** ngay từ đầu | **CAO** | Rào cản ví crypto là cản trở adoption lớn nhất tại VN |
| 4 | Ưu tiên 3 module AI **P0** trước mọi thứ khác | **CAO** | Chi phí thấp, CPU-friendly, ROI chống scam cao nhất |
| 5 | Thêm **AI automation + no-code + Web3 boilerplate** ở Growth | **CAO** | Tăng trưởng nhanh nhất, chưa sàn phi tập trung nào chiếm lĩnh |
| 6 | Dùng **optimistic verification**, KHÔNG dùng zkML | **CAO** | Overhead zkML 10^5–10^6 lần — bất khả thi cho capstone |
| 7 | Hoãn **e-book phổ thông**; ưu tiên khóa học/tài liệu lập trình ở Growth | **TB** | Cầu lớn nhưng cạnh tranh cực cao, không tận dụng lợi thế công nghệ |
| 8 | Thiết kế royalty **nhúng on-chain, cưỡng chế được** | **TB** | Bài học OpenSea: bỏ enforcement royalty → volume tuần từ ~1 tỷ USD xuống ~20 triệu USD |
| 9 | Tuân thủ sớm khung CASP; **tách bạch** "NFT license tài sản số" khỏi "tài sản mã hóa đầu tư" | **TB–CAO** | Pilot yêu cầu vốn CASP 1.000 tỷ VND → có thể ảnh hưởng cấu trúc pháp lý |
| 10 | Thêm LoRA/voice cloning | **TB** | Rủi ro pháp lý NSFW/deepfake/quyền nhân thân giọng nói |

### Ngưỡng thay đổi quyết định (Decision thresholds)

- **False-positive rate** của duplicate/malware detection **>5–10%** → chuyển sang **human-in-the-loop** cho case biên.
- **Volume giao dịch nhỏ** khiến GNN thiếu dữ liệu → hoãn Module ⑤, dùng rule + Isolation Forest trước.
- **Gas Avalanche tăng đột biến** → **batch** nhiều verdict vào một commitment.
- **Benchmark tiếng Việt (ViSpamReviews) F1 < 80%** trên dữ liệu thật → thu thập thêm dữ liệu domain-specific trước khi mở rộng module review.
- **Developer không chấp nhận ví Web3** trong validation → dồn lực cho lớp thanh toán fiat trước khi mở rộng tính năng on-chain.

---

## GIẢ ĐỊNH & LƯU Ý VỀ ĐỘ TIN CẬY DỮ LIỆU

- **Số liệu quy mô thị trường** từ các hãng nghiên cứu thương mại có methodology proprietary; cùng một thị trường có thể chênh **2–3 lần** (creator economy 149–254 tỷ USD; e-learning CAGR 7,6%–20%). → Đọc như **khoảng ước lượng**, luôn trích rõ tên hãng. Số liệu đáng tin nhất là do chính công ty công bố (Envato payout >1,3 tỷ USD; Sketchfab >5 triệu model; CGTrader >2 triệu model).
- **Thiệt hại scam VN chênh lệch lớn** giữa nguồn (NCA ~744 triệu USD survey-based vs A05 ~172 triệu USD case-based) do underreporting → trích rõ nguồn và phương pháp trong luận văn.
- **Hiệu năng model trên dataset công khai** (BERT ~91–96% fake review; CLIP AUC ~0,945; PhoBERT 86,89% ViSpamReviews) là kết quả nghiên cứu; hiệu năng **thực tế trên dữ liệu FDASmart sẽ thấp hơn** và cần fine-tune + đánh giá lại.
- **Ước tính chi phí $15–20/tháng** giả định lưu lượng nhỏ giai đoạn capstone; fine-tune PhoBERT/CLIP có thể cần **thuê GPU theo giờ**, tách khỏi budget vận hành.
- **Envato phí 50%** là chính sách công bố, mới có hiệu lực 01/7/2026 → cần theo dõi phản ứng di cư tác giả (đây là cửa sổ cơ hội cho FDASmart).
- **Khung pháp lý tài sản mã hóa VN** đang ở giai đoạn thí điểm 5 năm (2025–2030), còn nhiều điểm sẽ được cụ thể hóa bằng nghị định/thông tư dưới luật.
- **zkML bị loại** dựa trên đánh giá công nghệ tại 2026; có thể thay đổi khi EZKL/Modulus Labs trưởng thành (hiện chỉ khả thi cho model ≤18 triệu tham số).
- Một số con số là **nguồn thứ cấp/tracker bên thứ ba** (Unity asset count 13k–122k; IEEE survey "GNN phát hiện nhiều hơn ~40% fraud ring") → cần kiểm chứng nguồn gốc trước khi đưa vào luận văn.
