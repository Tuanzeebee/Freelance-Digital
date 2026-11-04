# Prova Admin — thiết kế lại giao diện

> Nhánh `feature/admin-redesign` (từ `feature/admin`, PR #64). Làm từng phần, dừng sau mỗi phần chờ owner duyệt.
> Owner chốt 04/11/2026: phạm vi là các màn thật (màn mock chỉ ăn theo khung), three.js một cảnh lazy, tối là chính, trang chủ ưu tiên cả bốn việc: KYC, tranh chấp/vi phạm, tra cứu/khoá user, số liệu/truy vấn.
> **Trạng thái 04/11/2026:** Phần 1–3 code xong (Phần 1, 2 owner đã duyệt); `impeccable detect` không có phát hiện; web vitest 1348/1348, build xanh. Chưa nhìn với dữ liệu thật (stack docker tắt khi làm).
> Product truth: `apps/web/PRODUCT.md`. Quy tắc admin không được phá: `docs/admin/HANDOVER.md` §1.

## Direction contract

**THESIS.** Prova Admin là "sổ cái đang chạy": việc chờ xử lý hiện thành các khối trên một chuỗi, người xem thấy ngay chỗ nào đang nghẽn. Không làm kiểu dashboard SaaS mặc định (hàng card KPI bằng nhau, gradient trang trí, tím neon).

**OWN-WORLD.** Nền navy mực (`#0A0F1C`), mặt phẳng `#0F1626` / `#141D30`, đường kẻ mảnh `slate-400/12`. Một màu nhấn duy nhất là cobalt của Prova (`#3B82F6`, hover `#5B9BFF`); emerald/amber/rose chỉ dùng cho trạng thái. Chữ Plus Jakarta Sans, mọi con số và id dùng JetBrains Mono tabular. Hình khối: viền 1px, bo góc theo cấp (12px ô nhập, 16px khối, 24px panel), không bóng xám, không glow.

**STORY.** Admin mở trang → đọc một câu tóm tắt việc chờ → bấm vào làn đang nghẽn nhất → xử lý → quay lại thấy số giảm. Tra user bằng ⌘K từ bất cứ đâu.

**FIRST VIEWPORT.** Trái 5/12: lời chào + ngày giờ VN + câu tóm tắt ("7 hồ sơ KYC, 3 tranh chấp đang chờ; tranh chấp cũ nhất quá hạn SLA 2 giờ") + ô tra cứu user. Phải 7/12: cảnh three.js "chuỗi khối", số khối amber đúng bằng số việc chờ thật. Dưới: 4 làn hàng đợi (KYC chờ duyệt · Tranh chấp đang mở · Vi phạm đang mở · Đơn đang tranh chấp), rồi dashboard widget đã lưu.

**FORM.** Bento không đều (5/7 rồi 4 làn), không có hàng 3 card bằng nhau.

**FINISH.** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

Đã loại: gợi ý của ui-ux-pro-max (Cyberpunk, tím `#8B5CF6`, Orbitron/Exo 2, neon glow, scanline) vì lệch brand cobalt và chính là mẫu "nền đen + neon" mà các skill thiết kế coi là mặc định của AI.

```
┌ rail ┬─────────────────────────────────────────────────────────────┐
│ ◆    │ Prova Admin / Tổng quan         [⌘K Tìm user…]  Fuji·demo 0x12…ab │
│ ▣ 7  ├───────────────────────┬─────────────────────────────────────┤
│ ⌕    │ Chào, Tuấn            │                                     │
│ ⚑ 3  │ 7 KYC, 3 tranh chấp…  │     three.js: chuỗi khối xoay chậm, │
│ …    │ [Tìm theo email/ví  ] │     khối amber = việc đang chờ       │
│      ├────────┬────────┬─────┴──┬──────────────────────────────────┤
│      │ KYC  7 │ Tr.ch 3│ Vi ph 1│ Đơn tranh chấp 2                  │
│      │ cũ nhất│ quá SLA│        │                                   │
│      ├────────┴────────┴────────┴──────────────────────────────────┤
│      │ Dashboard đã lưu (widget hiện có, khoác giao diện mới)       │
└──────┴─────────────────────────────────────────────────────────────┘
```

## Phần 1 — Nền móng: token + khung Admin

1. Token admin trong `app/globals.css`, phạm vi `[data-admin]` (sáng + tối), map sang utility `adm-*` qua `@theme inline`. Workspace người dùng không đổi.
2. `admin/AdminShell.tsx` mới (thay `WorkspaceShell` chỉ ở Admin): sidebar thu gọn được thành rail, chỉ báo tab trượt bằng `layoutId`, badge số việc chờ trên KYC và Tranh chấp, thanh trên có breadcrumb, nút ⌘K, chip vai trò, chip ví đang nối (rút gọn, copy được, nhãn "Fuji · demo"). Mobile: thanh tab cuộn ngang như cũ.
3. `admin/CommandPalette.tsx`: ⌘K / Ctrl+K, tìm user (email, username, tên) qua `users` dataset với lọc `contains`, nhảy tới tab. Không thêm `cmdk`: dialog + listbox tự viết, giữ focus bằng `useDialogFocus`.
4. Chuyển tab: fade 180ms, không trượt Y 15px nữa.
5. Hook đếm việc chờ `useAdminQueues()` (một lô `/admin/query`): KYC `pending`, case mở theo `kind`, case quá `sla_due_at`, đơn `DISPUTED`. Dùng cho badge ở phần này và làn ở Phần 2.

Kiểm: vitest admin + test mới cho shell/palette/hook, `typecheck`, `lint`.

## Phần 2 — Trang tổng quan "phòng điều khiển"

1. Cài `three` + `@types/three` (owner đã cho phép). `admin/ChainScene.tsx` tải bằng `next/dynamic` `ssr:false`: InstancedMesh các khối nối thành chuỗi xoắn chậm, số khối amber = tổng việc chờ (tối đa 48), hover/không có gì khác. Dừng khi tab ẩn, `prefers-reduced-motion` hoặc không có WebGL thì vẽ SVG tĩnh cùng bố cục. Dọn renderer/geometry khi unmount.
2. `admin/ControlRoom.tsx`: khối chào + câu tóm tắt + ô tra cứu, 4 làn hàng đợi (số đếm lên bằng `motion`, mục cũ nhất, bấm mở đúng tab kèm bộ lọc). Làn KYC chỉ bấm được khi có `KYC_REVIEW_ALL`.
3. `AdminDashboardView` + `AdminChart`: khoác bề mặt mới, giữ nguyên logic lưu/409/kéo thả; kiểm lại tương phản palette dataviz trên `#0F1626`.
4. Một chuỗi xuất hiện duy nhất khi tải trang (stagger 40ms), không có animation lặp ngoài cảnh 3D và chấm "live".

Kiểm: như Phần 1 + `npm run build` (bundle three chỉ nằm ở chunk lazy) + chụp màn hình 1440/1024/390 sáng và tối.

## Phần 3 — Màn dữ liệu

1. `DataTable`: header dính, số mono căn phải, pill trạng thái có chấm màu, hàng hover sáng nhẹ, mật độ gọn.
2. `EntityListView`: chip lọc dạng segmented có chỉ báo trượt, ô tìm kiếm có phím tắt `/`.
3. `UserDetailView`: đầu trang có avatar chữ cái, chip ví/id copy được, trạng thái khoá nổi bật; nút Khoá giữ hỏi lý do.
4. `RowDrawer`: panel trượt phải bằng spring, Esc đóng.
5. `AdminQueryView` / `QueryBuilder`: vùng thả có viền đứt nét sáng lên khi kéo, khoác bề mặt mới.
6. `KycReviewView`: khoác bề mặt mới, không đổi luồng duyệt.
7. Rà cuối: `impeccable detect`, tự review (không subagent), cập nhật `apps/web/DESIGN.md` (mục Admin) và `docs/admin/HANDOVER.md` bản đồ code.

Kiểm: vitest toàn web, `typecheck`, `lint`, `build`, chụp màn hình, E2E `e2e_admin.py` nếu stack chạy.

## Không đổi

API, quyền, query engine, view `admin_read.*`, chữ/nhãn mà test đang dựa vào (đổi thì sửa test cùng commit), Workspace người dùng.
