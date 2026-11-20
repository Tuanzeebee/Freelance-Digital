# Quét secret và dependency, 20/11/2026 (ADR-057)

## Gitleaks trên toàn bộ lịch sử git

Lệnh (chạy một lần, chỉ đọc, giá trị bị che):

```bash
docker run --rm -v "$PWD:/repo:ro" -v "$OUT:/out" --entrypoint sh zricethezav/gitleaks:v8.21.2 -c \
  "git config --global --add safe.directory /repo; gitleaks detect --source /repo --redact \
   --max-target-megabytes 2 --log-opts='--all -- . :!graphify-out :!**/*.csv :!**/*.ipynb :!**/data/** :!**/package-lock.json' \
   --report-format json --report-path /out/gitleaks.json"
```

Dataset CSV, notebook, `graphify-out` và lockfile bị loại vì quét cả repo làm container hết RAM (exit 137). 900 commit có đụng tới phần còn lại được quét.

17 phát hiện, **không có secret thật nào cần rotate**:

| Rule | File | Kết luận |
|---|---|---|
| generic-api-key | `services/blockchain-service/internal/config/config_test.go` | Private key tài khoản dev Hardhat #2, công khai, không có giá trị |
| generic-api-key | `services/asset-service/test/e2e/compose.e2e.yml`, `e2e_escrow.py` | Anvil dev #8 và #9, comment trong file đã ghi là key test công khai |
| generic-api-key | `services/user-service/internal/usecase/wallet_auth_test.go`, `scripts/wallet_demo/main.go` | Tài khoản dev Hardhat chuẩn ("fixed test vectors") |
| generic-api-key | `services/user-service/internal/usecase/mfa_test.go` | Secret mẫu của RFC 6238 (TOTP test vector) |
| generic-api-key | `services/notification-service/internal/handler/handler_test.go` | `Sec-WebSocket-Key` mẫu của giao thức |
| jwt, generic-api-key | `docs/test-data-txt/rbac-evidence.txt` (commit 4a6576b5, 26/05/2026) | JWT + refresh token thật từ môi trường test. Access hết hạn 26/05/2026, refresh (7 ngày) hết hạn đầu 06/2026. Chỉ có id, username, role; ký bằng secret của môi trường test, secret đó không nằm trong file |

Việc owner có thể làm (không bắt buộc): xoá hoặc che token trong `rbac-evidence.txt` nếu file này sẽ được công khai. Không cần viết lại lịch sử git.

## npm audit (`--omit=dev`)

- Trước: 39 lỗ hổng (1 critical, 28 high, 10 moderate).
- Đã sửa: `next` 14.2.5 → **14.2.35** (cùng dòng 14.2): vá cache poisoning, PostCSS XSS và nhiều lỗi khác của dòng 14. Typecheck, 1977 test Vitest và `next build` đều qua.
- Còn lại: vẫn 1 critical ở `next`, vì các advisory mới hơn (RCE trong Image Optimization với AVIF/SVG, SSRF trong rewrites, DoS Server Actions…) chỉ được vá từ Next 15/16. App không cấu hình `images.remotePatterns` và không bật `dangerouslyAllowSVG`, nên bề mặt Image Optimizer hẹp; app không dùng Server Actions. Nâng Next lên major mới là thay đổi stack trong CLAUDE.md nên cần owner quyết.
- High còn lại chủ yếu đi qua `wagmi`/`@reown/appkit` (`ws`, `zod`, `decode-uri-component`): `npm audit fix` chỉ sửa được bằng wagmi 3 (major). `npm audit fix` không `--force` viết lại khoảng 6000 dòng lockfile nên không áp dụng.

## pip-audit (`services/ai-service/requirements.txt`)

7 advisory, cùng ở `starlette 0.37.2` (đi theo FastAPI đang ghim). Bản vá từ 0.40.0 tới 1.3.1, cần nâng FastAPI. ai-service chỉ nghe ở 127.0.0.1 và chỉ nhận request qua gateway (có rate limit, cần đăng nhập), nên rủi ro thấp hơn một service public. Ghi là việc còn mở trong ADR-057.

## CI

`.github/workflows/ci.yml` có thêm `npm audit --omit=dev --audit-level=high` (job web) và `pip-audit -r requirements.txt` (job ai-service), đang để `continue-on-error: true`. Bỏ dòng đó sau khi nâng Next và FastAPI, để hai bước này chặn merge.
