# ADR-010: Privy lo đăng nhập và ví nhúng, Prova cấp phiên riêng (Google, GitHub, email độc lập)

- **Trạng thái:** Accepted (2026-10-16). Owner chốt Q1–Q5, duyệt bản viết và các dependency mới cùng ngày (mục 7). **Sửa Q1 (2026-10-18):** owner chấp nhận để Privy gộp tài khoản theo email (xem Q1 ở mục 7).
- **Người quyết định:** Tuan (owner), đề xuất bởi Claude Code
- **Thay thế:** [ADR-007](007-embedded-wallet.md) (Web3Auth, chưa code). Với giao diện, thay mục 2.1 (mã email) và 2.3 (OAuth, quy tắc D3 auto-link) của [ADR-005](005-passwordless-auth.md): đăng nhập social và email chuyển sang Privy.
- **Giữ nguyên:** [ADR-003](003-asset-management-v2.md) non-custodial. ADR-005 mục 2.2 (ẩn mật khẩu) và 2.4 (ví ngoài EIP-6963 + SIWE trên web). Toàn bộ phần phiên của M01: JWT RS256 + JWKS, access 15 phút, refresh 7 ngày có rotation và phát hiện tái dùng, `packages/go-auth` ở gateway.

## 1. Yêu cầu của owner

1. Có **ví nhúng** ngay trong Prova, cả web lẫn app Flutter. Người dùng không cần cài MetaMask.
2. Người dùng **vẫn dùng được ví thường** (MetaMask, OKX, Core).
3. ~~Google, GitHub và email là các cách đăng nhập độc lập.~~ **Từ 2026-10-18:** Privy tự gộp theo email đã xác minh (`merge_accounts_by_email`, không tắt được trên dashboard). Mã email `X` và Google `X` ra **cùng một** tài khoản và cùng một ví; owner chấp nhận. Email khác nhau vẫn liên kết thủ công.
4. Một nhà cung cấp ví dùng chung cho web và app. Owner nhắm Privy hoặc thirdweb.
5. **Bản app đầu tiên không bắt buộc GitHub** (Q3, 2026-10-16).

## 2. Phân tích

### 2.1. Ai làm đăng nhập?

| Hướng | Mô tả |
|---|---|
| **A. Privy làm đăng nhập, Prova cấp phiên (chọn)** | Privy lo Google, GitHub và email. Client đưa token Privy cho user-service **một lần** để đổi lấy access/refresh của Prova. Từ đó mọi API dùng token Prova như hiện tại. |
| B. Prova làm đăng nhập, Privy chỉ giữ ví | user-service lo hết đăng nhập. Privy nhận JWT do Prova ký với `sub = account_id` (custom JWT). Xem phụ lục. |

Lý do chọn A:

- **App bản đầu không cần GitHub**, mà SDK Flutter của Privy có sẵn Google và email (thêm Apple trên iOS nếu muốn). Lý do lớn nhất buộc phải chọn B (Flutter không có GitHub) không còn.
- **Không cần tính năng custom JWT**, nên không còn phụ thuộc vào gói giá chưa xác minh. Gói Developer miễn phí đến 499 MAU.
- **Không có khoá nào của Prova mở được ví.** Ở hướng B, khoá ký JWT của Prova trở thành chìa khoá của mọi ví nhúng.
- **Q2 tự đạt:** phiên Privy độc lập với Prova, nên tài khoản bị ban vẫn mở được ví.
- **Ít code hơn:** không phải tự làm OAuth trên mobile (trình duyệt hệ thống, App Links, chống app giả mạo), Privy SDK đã lo.

Cái giá phải chấp nhận:

- **Danh tính nằm ở Privy** (Google sub, GitHub id, email). Rời Privy thì người dùng phải đăng nhập và liên kết lại; ví thì export key.
- **Mọi người đăng nhập đều là MAU của Privy.** Vượt 499 MAU là $299/tháng, kể cả người không dùng ví.
- Liên kết diễn ra trực tiếp giữa client và Privy, nên **Prova không ép được step-up**. Bù lại bằng cách phát hiện thay đổi và gửi email thông báo (3.4).
- App chưa có GitHub. Đổi từ A sang B sau khi đã có người dùng **nhiều khả năng sinh ra ví khác** (người dùng custom JWT là một Privy user khác). Nếu sau này app cần GitHub, cách ít đau nhất là chờ SDK Flutter của Privy hỗ trợ GitHub.

### 2.2. Chọn nhà cung cấp

Số liệu lấy từ trang chính thức ngày 2026-10-16.

| Tiêu chí | **Privy** | thirdweb | MetaMask Embedded Wallets (Web3Auth) |
|---|---|---|---|
| SDK Flutter chính chủ | **Có**: `privy_flutter` 0.11.0, publisher đã xác minh. Android 8.1+ (API 27), **iOS 17+**. Bản trước 1.0. | **Không** (chỉ có TypeScript, React, React Native, Unity, Unreal, .NET) | Có: `web3auth_flutter` |
| Đăng nhập có sẵn trên Flutter | Google, Apple (iOS), Twitter, Discord, Telegram, email, SMS. **Không có GitHub.** Web (React) có GitHub. | — | Có social login, nhưng muốn các cách đăng nhập ra cùng một ví thì phải gộp theo một giá trị chung, tức là email. Như vậy là trái Q1. |
| Key nằm ở đâu | **AWS Nitro Enclave.** Shamir 2-of-2. Key chỉ ghép trong enclave lúc ký, không bao giờ vào trình duyệt hay app. | Enclave | Ghép trong trình duyệt hoặc app |
| Export key | Web qua React SDK. Mobile mở trang do Privy host trong WebView. | Có | Có |
| Giá | Developer **miễn phí 0–499 MAU** (50K chữ ký/tháng). Core $299/tháng (500–2.499). Scale $499 (2.500–9.999). | Custom auth cần Growth $99/tháng | Base miễn phí 1.000 MAW nhưng không có third-party auth. Growth $69. |

**Chọn Privy.** thirdweb bị loại vì không có SDK Flutter và cũng không có SDK Go; với nhà cung cấp nào thì phần Go cũng chỉ là xác minh JWT. MetaMask Embedded Wallets bị loại ở hướng A vì cách gộp ví của họ đi ngược Q1.

> **Chốt nhà cung cấp trước khi có người dùng thật.** Mỗi nhà cung cấp sinh địa chỉ ví khác nhau. Đổi sau đó thì mọi người dùng phải tự chuyển tài sản sang ví mới.

## 3. Quyết định

### 3.1. Luồng tổng thể

```mermaid
sequenceDiagram
    participant C as Web / App Flutter
    participant P as Privy
    participant U as user-service
    participant G as api-gateway
    C->>P: đăng nhập (Google, GitHub trên web, mã email) qua Privy SDK
    P-->>C: access token Privy (ES256, ~1 giờ) + identity token
    C->>U: POST /auth/privy/exchange {access_token, identity_token}
    U->>U: xác minh offline: chữ ký ES256, iss=privy.io, aud=PRIVY_APP_ID, exp
    U->>U: tra privy_did → account (chưa có thì tạo), kiểm trạng thái tài khoản
    U-->>C: access 15' + refresh 7 ngày của Prova (web: cookie, app: body)
    C->>G: gọi API bằng Bearer token Prova (go-auth, không đổi gì)
```

- Privy chỉ làm việc xác thực Google, GitHub và email. **Phiên dùng cho mọi API là phiên của Prova.** Gateway, RBAC, step-up M05, denylist và `token_version` giữ nguyên.
- Token Privy được dùng **một lần** ở exchange. Prova không lưu token Privy. Refresh của Prova không gọi Privy.
- Đăng xuất = logout của Prova + logout của Privy SDK.

### 3.2. Mô hình tài khoản

- **Một tài khoản Prova tương ứng với tối đa một Privy user.** Google, GitHub và email của cùng một người được liên kết **bên trong** Privy user đó.
- **Đăng nhập bằng mã email được giữ** (owner, 2026-10-16), chạy qua Privy:
  - Người dùng nhập email, nhận mã 6 số, nhập mã là vào. Lần đầu thì tài khoản tự được tạo, giống ADR-005.
  - **Danh tính chính là địa chỉ email.** Một địa chỉ email chỉ thuộc một tài khoản, cũng như một tài khoản Gmail là duy nhất. Đăng nhập lại bằng cùng email thì vào đúng tài khoản cũ.
  - Phương thức này độc lập với Google và GitHub (Q1). Ví dụ: `an@gmail.com` đăng nhập bằng mã email và `an@gmail.com` đăng nhập bằng nút Google là **hai tài khoản**, trừ khi người dùng tự liên kết.
  - Phải đi qua Privy chứ không qua endpoint mã email của Prova, vì chỉ người dùng Privy mới có ví nhúng.
- Bảng mới `privy_identities` (migration golang-migrate): `account_id` (PK, FK `accounts`), `privy_did` (UNIQUE), `contact_email`, `linked_methods` (JSONB, ảnh chụp các phương thức đã liên kết), `synced_at`.
- **Không ghi email lấy từ Privy vào `accounts.email`.** Cột này đang UNIQUE. Hai Privy user độc lập có cùng email (đúng tinh thần Q1) sẽ vi phạm UNIQUE khi tạo tài khoản thứ hai.
  - Email gửi thông báo = `accounts.email` nếu có, không thì `privy_identities.contact_email` (chỉ email đã xác minh). Khi code cần kiểm tra notification-service đang lấy email từ đâu.
- Tài khoản tạo bằng ví ngoài qua SIWE (web) giữ nguyên như cũ và không có `privy_did`.
- Tài khoản tạo bằng OAuth hoặc mã email của Prova hiện **chỉ có trong DB dev**: không migrate, chỉ cần reset DB dev.

### 3.3. Endpoint exchange

`POST /auth/privy/exchange`:

- **Đầu vào:** access token Privy (bắt buộc) và identity token (để lấy email, các phương thức đã liên kết, địa chỉ ví nhúng).
- **Xác minh offline**, không gọi API Privy: ES256, `iss="privy.io"`, `aud=PRIVY_APP_ID`, `exp`. Identity token xác minh cùng cách. Nếu Privy có JWKS URL thì dùng lại bộ cache JWKS của `packages/go-auth`; nếu không thì dùng verification key từ dashboard qua env `PRIVY_VERIFICATION_KEY`. Kiểm tra khi code.
- **`privy_did` chưa có** thì tạo tài khoản `active`, profile và role mặc định (dùng lại logic `registerVerifiedAccount`, bỏ phần email). **Đã có** thì đăng nhập vào tài khoản đó.
- **Tài khoản bị ban hoặc suspend** thì trả `403 ACCOUNT_RESTRICTED` và không cấp phiên Prova (xem 3.6).
- **2FA do Prova tự xử lý** (owner, 2026-10-16). Nếu tài khoản đã bật TOTP của Prova (M01 Phase 4), exchange trả `{mfa_required: true, mfa_token}` giống `/auth/login` và `/auth/email/verify` hiện nay. Người dùng nhập mã TOTP ở `/auth/mfa/verify` rồi mới có phiên. Không dùng MFA của Privy.
- Rate limit theo IP. Token cấp ra có `amr=["privy"]`. Ghi audit gồm IP và user agent.

`POST /auth/privy/sync` (yêu cầu đăng nhập, nhận identity token mới): client gọi sau khi liên kết hoặc gỡ một phương thức trong Privy. Prova cập nhật ảnh chụp `linked_methods`, ghi audit và gửi email thông báo. Exchange cũng so sánh ảnh chụp này mỗi lần đăng nhập.

### 3.4. Liên kết (Q1)

- **Độc lập:** đăng nhập bằng một phương thức chưa liên kết thì Privy tạo user mới, và Prova tạo tài khoản mới tương ứng.
  - **Phải kiểm thật** rằng Privy không tự gộp theo email: đăng nhập bằng mã email X, rồi đăng nhập Google cùng email X, kết quả phải là **hai** `privy_did`. Đây là test nghiệm thu của P1. Nếu Privy tự gộp thì dừng lại và quay về hướng B.
- **Liên kết:** làm trong trang Cài đặt. Web dùng `useLinkAccount` (`linkGoogle`, `linkGithub`, `linkEmail`). Người dùng phải đang đăng nhập và phải hoàn tất OAuth hoặc mã OTP của phương thức mới. Với app Flutter, cần kiểm tra SDK có hàm liên kết không; nếu chưa có thì liên kết trên web.
- **Xung đột:** **tắt "Login method transfer"** trên dashboard Privy. Tính năng này xoá tài khoản cũ và bỏ lại ví nhúng của tài khoản đó. Khi tắt, Privy trả lỗi nếu phương thức đã thuộc user khác. UI hướng dẫn người dùng đăng nhập tài khoản kia, gỡ phương thức đó ra, rồi liên kết lại. Không gộp, không chuyển tự động.
- **Gỡ:** qua Privy (`unlink…`). Cần kiểm tra Privy có chặn gỡ phương thức cuối cùng không; nếu không thì UI tự chặn.
- **Thông báo:** mọi lần liên kết hoặc gỡ đều đi qua `sync` (3.3), có email và audit. Webhook của Privy chỉ có ở gói Scale nên không dùng.

### 3.5. Ví nhúng

- **Tạo ví:**
  - Web: `createOnLogin: "users-without-wallets"`.
  - App: gọi `createEthereumWallet` sau khi đăng nhập nếu chưa có ví.
  - Người đăng nhập bằng ví ngoài (SIWE) không có Privy user nên không có ví nhúng.
- **Ghi vào `account_wallets`** với `wallet_type='embedded'`. Nếu tài khoản chưa có ví chính thì ví này thành ví chính.
  - Địa chỉ lấy từ **identity token đã xác minh chữ ký**, không tin địa chỉ do client gửi lên.
  - Nếu identity token không chứa ví nhúng thì ký SIWE qua `/auth/wallets` như cũ. Kiểm tra khi code.
- **Chain:** Avalanche Fuji (43113), đặt bằng `chainId` trong request. Tài liệu Privy không nhắc tới Avalanche, nên **phải thử thật ở đầu P2/P3**.
- **Web:** `@privy-io/react-auth` dùng hook headless, giữ giao diện AuthView hiện có. EIP-1193 provider của ví Privy được bọc thành connector wagmi v2 `injected({ target })`, đặt cạnh các connector EIP-6963. Không nâng wagmi. Phiên bản React/Next/Node mà SDK yêu cầu: kiểm tra khi cài.
- **Không bật MFA ví của Privy** (owner, 2026-10-16: 2FA do Prova lo). Đổi lại, người dùng phải chấp nhận một rủi ro: TOTP của Prova bảo vệ **tài khoản Prova**, nhưng ký bằng ví nhúng đi thẳng từ client tới Privy, không qua Prova. Vì vậy ví chỉ an toàn bằng đúng mức an toàn của hộp mail hoặc tài khoản Google của người dùng (R1). Nếu sau này ví giữ giá trị lớn, bật MFA ví của Privy là việc gạt một công tắc, không phải sửa code.

### 3.6. Tài khoản bị ban hoặc suspend (Q2: khoá marketplace, không khoá tài sản)

- **Phía Prova:** exchange và refresh trả `403 ACCOUNT_RESTRICTED`. Không có phiên Prova thì mọi API nghiệp vụ đều bị chặn.
- **Phía ví:** phiên Privy độc lập với Prova. UI chuyển sang **chế độ chỉ ví** (xem số dư, chuyển tiền đi, export key), chạy bằng Privy SDK và RPC trực tiếp, không qua API Prova. Prova không khoá ví và cũng không nên khoá.
- So với hướng B: không cần allowlist route hay claim mới trong token.
- Ví ngoài: người dùng tự giữ, Prova không đụng tới.

### 3.7. Escrow: ghi chú pháp lý, sẽ làm lại sau (Q2)

Owner quyết định **làm lại escrow ở đợt sau**. ADR này không sửa M05. Các điểm cần mang theo khi làm lại:

- **Hiện trạng M05 (ADR-004) là mô hình C:** Prova nhận tiền tập trung rồi tự phân phối.
  - Rail QR: tiền vào tài khoản ngân hàng của Prova.
  - Rail ví: AVAX vào địa chỉ treasury của Prova, trạng thái lưu off-chain. Đây là **Prova giữ tài sản mã hoá thay người dùng**, không phải mô hình B (smart contract giữ token).
- **Nghị định 52/2024/NĐ-CP** xếp ví điện tử, hỗ trợ thu hộ, chi hộ và cổng thanh toán điện tử vào nhóm **dịch vụ trung gian thanh toán**. Tổ chức không phải ngân hàng muốn cung ứng các dịch vụ này phải đáp ứng điều kiện và có giấy phép tương ứng.
- Tài liệu đã kiểm chứng trong repo ([law_Kiểm chứng pháp lý thanh toán…](../rules%20and%20regulations/)) ghi thêm hai điểm: **dùng tiền mã hoá để thanh toán bị cấm** (NĐ 52/2024 Điều 3 khoản 11, Điều 8 khoản 6), và rail AVAX chỉ chấp nhận được trên Fuji testnet. Điều này ảnh hưởng trực tiếp tới mô hình B nếu chạy với tiền thật.
- **Ba mô hình để cân nhắc khi làm lại:**

| Mô hình | Cách chạy | Rủi ro pháp lý |
|---|---|---|
| A. Smart contract chỉ ghi điều kiện bàn giao | Khách trả VND qua ngân hàng hoặc đối tác thanh toán được phép. Contract lưu trạng thái đơn, bằng chứng bàn giao và điều kiện giải ngân. Dòng tiền do đơn vị được phép xử lý. | Có thể thấp hơn, **nếu** Prova thật sự không nhận, giữ hay chuyển tiền thay khách. Vẫn phải thẩm định hợp đồng và luồng tiền. |
| B. Smart contract giữ AVAX hoặc stablecoin | Khách nạp token vào escrow trên Avalanche. Contract giữ token đến khi đủ điều kiện giải ngân. | Cao hơn. Phải phân tích thêm quy định về tài sản mã hoá, dịch vụ tài sản mã hoá, phương thức thanh toán và phạm vi thí điểm hiện hành. Smart contract không tự tạo ra ngoại lệ pháp lý. |
| C. Prova nhận tiền tập trung rồi phân phối (**M05 hiện tại**) | Prova giữ tiền của nhiều người, theo dõi công nợ, giải ngân cho freelancer khi đơn hoàn thành. | Cần thẩm định nghiêm ngặt nhất: trung gian thanh toán, thu hộ/chi hộ, nghĩa vụ với khách hàng, quản lý dòng tiền. |

- Không mô hình nào được coi là hợp pháp mặc nhiên. Không thể kết luận B chắc chắn trái luật chỉ vì contract giữ token. Cũng không thể kết luận một mô hình hợp pháp chỉ vì tiền không đi qua tài khoản ngân hàng của Prova. **Cần tư vấn pháp lý trước khi chạy tiền thật.**
- Ví nhúng của ADR này là non-custodial: Prova không giữ key và không nhận tiền vào ví người dùng thay họ. Khi tư vấn pháp lý, nên hỏi luôn để xác nhận ví nhúng tự quản không thuộc diện "ví điện tử" của NĐ 52/2024.
- Việc làm lại escrow đã được ghi vào [HANDOVER escrow §7](../../services/escrow-service/HANDOVER.md).

### 3.8. Ví ngoài (Q4: để giai đoạn sau)

- Đợt này **không làm thêm gì cho ví ngoài**. Phạm vi mới chỉ là ví nhúng.
- **Web:** đăng nhập MetaMask/OKX/Core bằng SIWE của Prova (ADR-005 mục 2.4) đang chạy, giữ nguyên. Người dùng Privy gắn thêm ví ngoài qua `/auth/wallets` hiện có.
- **App:** chưa có ví ngoài. Sau này dùng WalletConnect (Reown AppKit cho Flutter, cần `projectId`) và xác minh bằng SIWE.
- **Để sau:** người dùng đăng nhập bằng ví (không có Privy user) muốn thêm Google. Khi đó cần endpoint gắn `privy_did` vào tài khoản đang đăng nhập.
- **Schema đã sẵn sàng:** `account_wallets.wallet_type` và `oauth_identities.provider` đều đã có.

## 4. Rủi ro

Mức: **Cao** = có thể mất tiền hoặc tài sản. **TB** = hỏng tính năng hoặc tốn tiền. **Thấp** = phiền nhưng xử lý được.

| # | Rủi ro | Mức | Cách giảm |
|---|---|---|---|
| R1 | Kẻ xấu chiếm tài khoản Google hoặc hộp mail của người dùng | Cao | **Tài khoản Prova** được TOTP của Prova bảo vệ, nếu người dùng bật. **Ví nhúng** thì không, vì không bật MFA ví của Privy (3.5); owner chấp nhận rủi ro này. Giảm bớt bằng email thông báo mỗi lần đăng nhập mới hoặc liên kết, và khuyến nghị chuyển tài sản lớn sang ví ngoài. |
| R2 | **Tài khoản quản trị dashboard Privy của nhóm bị chiếm**: kẻ chiếm đổi cấu hình cho mọi người dùng, ví dụ bật transfer hoặc thêm origin lạ | Cao | Bật 2FA cho tài khoản của **người quản trị** dashboard Privy (như bật 2FA cho GitHub). Đây không phải 2FA của người dùng cuối. Ít người có quyền. Cấu hình chuẩn ghi trong runbook. |
| R3 | XSS trên web hoặc mã độc trong app ra lệnh ký | TB | Key không rời enclave nên không bị lấy mất key. CSP chặt, chỉ mở đúng domain Privy. Giao dịch luôn có màn hình xác nhận. |
| R4 | Privy tự gộp tài khoản theo email, trái Q1 | — | **Đã xảy ra và được chấp nhận (2026-10-18).** Nghiệm thu thật: mã email X rồi Google X ra một tài khoản. Owner giữ hành vi này, không quay về hướng B. |
| R5 | Privy đổi giá hoặc ngừng dịch vụ; vượt 499 MAU thì $299/tháng | TB | Theo dõi MAU trên dashboard, cảnh báo khi chạm 400. Export key luôn có. Ví ngoài là đường thoát. |
| R6 | Privy sập | TB | Người đã có phiên Prova dùng bình thường, vì exchange xác minh offline và refresh không gọi Privy. Chỉ đăng nhập mới và ký bằng ví nhúng bị ảnh hưởng. |
| R7 | Lộ token Privy, kẻ tấn công đổi được phiên Prova trong khoảng 1 giờ | TB | Rate limit, audit IP/UA ở exchange, có logout-all. |
| R8 | Một người có nhiều tài khoản | Thấp | Chấp nhận theo Q1. Trang Cài đặt hiện rõ các phương thức đã liên kết. |
| R9 | SDK Flutter dưới 1.0 đổi API; iOS 17+ loại một phần máy cũ | TB | Pin phiên bản, gom code Privy vào một lớp `auth_service`/`wallet_service` trong app. |
| R10 | Chuỗi cung ứng npm/pub | TB | Pin phiên bản, commit lockfile, `npm audit`/`osv-scanner` trong CI. |
| R11 | Pháp lý của escrow (mô hình C) | Cao | Ngoài phạm vi ADR này, xem 3.7. |

## 5. Ảnh hưởng tới M01 và kế hoạch

M01 vẫn chạy PHASE-GATED.

### 5.1. Đóng CP6 trước (Q5)

Đổi mục k6 của DoD §13 sang luồng đăng nhập đang chạy. CP6 chỉ đóng khi **chạy đạt**, không đóng chỉ vì đã đổi kịch bản.

| Kịch bản k6 | Ngưỡng đạt |
|---|---|
| Mã email: `/auth/email/start` rồi `/auth/email/verify`, có cả mã đúng lẫn mã sai | p95 < 200ms @ 100 rps, lỗi 5xx < 1%, mã sai trả đúng 4xx |
| SIWE: `/auth/wallet/nonce` rồi `/auth/wallet/verify` | p95 < 200ms @ 100 rps |
| `/auth/refresh` (rotation) | p95 < 200ms @ 100 rps |
| Sau đăng nhập: `/me` và `GET /auth/wallets` | p95 < 200ms @ 100 rps |
| Gateway nhận token hết hạn, sai chữ ký, sai `aud` | 100% trả 401, không request nào lọt; p99 < 50ms (mục tiêu gateway trong CLAUDE.md) |

- **Không load test** Google, GitHub hay Privy. Đó là dịch vụ bên ngoài; đẩy tải vào đó vi phạm điều khoản và sẽ bị rate limit. Phần phụ thuộc vào họ được kiểm bằng timeout cho mọi lời gọi ra ngoài và bằng test cho trường hợp provider chết.
- `/auth/privy/exchange` được load test ở P4: staging dùng một khoá test thay verification key, k6 tự ký token giả Privy.
- Các đường trên không chạy argon2id, nên dự kiến đạt ngay trên máy dev, không phải chờ staging k3s như quyết định 2026-07-17. Cách chạy: stack compose, `RATE_LIMIT_ENABLED=false`, SMTP đổ vào Mailhog. Mã email đúng lấy qua API của Mailhog hoặc seed sẵn vào Redis.
- Mã email của Prova sẽ bị ẩn ở P2, nhưng CP6 đo hệ thống **đang chạy hôm nay**. Đường này vẫn là đường dự phòng cho tới khi P5 dọn code.

### 5.2. Các phase sau CP6

| Phase | Nội dung | Test / điều kiện qua |
|---|---|---|
| **P1 Backend** | Migration `privy_identities`. `/auth/privy/exchange` và `/auth/privy/sync`. Xác minh token Privy. Ghi ví nhúng từ identity token. `ACCOUNT_RESTRICTED`. Cách chọn email liên hệ. | Unit test usecase: sai chữ ký, sai `iss`/`aud`, hết hạn, `did` mới tạo tài khoản, hai `did` cùng email ra hai tài khoản, tài khoản bị ban nhận 403. Contract test OpenAPI. Coverage ≥ 80%. **Test thật trên dashboard Privy:** email X rồi Google X phải ra hai `did`. |
| **P2 Web** | Đăng nhập Privy headless (Google, GitHub, email). Connector wagmi. Trang Cài đặt liên kết/gỡ + `sync`. Chế độ chỉ ví. CSP. Ẩn nút OAuth và mã email của Prova. | Vitest cho hook và connector. Playwright: đăng nhập Google → liên kết GitHub → đăng nhập GitHub ra cùng tài khoản và cùng ví. Thử ví nhúng trên Fuji. |
| **P3 App Flutter** | Riverpod (đúng CLAUDE.md), API client, `flutter_secure_storage` cho refresh token Prova, `privy_flutter` (Google, email), exchange, màn hình ví, chế độ chỉ ví | Widget test. Chạy thật trên một máy Android và một máy iOS 17+ với Fuji. |
| **P4 Hardening** | k6 cho exchange, rà rủi ro mục 4, README/runbook (gồm cấu hình chuẩn của dashboard Privy) | Như DoD §13 |
| **P5 Dọn** | Gỡ OAuth Google/GitHub và mã email của user-service khi P2–P3 đã chạy ổn, để không còn hai hệ đăng nhập song song | Test và contract test xanh sau khi gỡ |
| Sau | GitHub trên app, ví ngoài trên app, gắn Google cho tài khoản đăng nhập bằng ví, Apple | ADR riêng nếu cần |

**Dependency mới (owner duyệt 2026-10-16):**

- Web: `@privy-io/react-auth`.
- App: `privy_flutter`, `flutter_secure_storage`, `flutter_riverpod` (CLAUDE.md đã quy định Riverpod nhưng `pubspec.yaml` chưa có).
- **Không cần** `flutter_web_auth_2`, vì Privy lo OAuth trên mobile. `@web3auth/no-modal` của ADR-007 chưa từng được cài.

**Cấu hình Privy: người triển khai làm một lần, người dùng cuối không bao giờ thấy.**

Đây là việc cài đặt phía nhà phát triển, giống việc tạo Google OAuth client ở M01 Phase 5. Mất khoảng 20–30 phút, làm một lần cho dev và một lần cho production. Người dùng cuối chỉ bấm "Google" hoặc nhập email là vào, ví tự tạo, không có seed phrase.

| Bước | Để làm gì | Ghi chú |
|---|---|---|
| 1. Tạo app trên dashboard Privy | Lấy `PRIVY_APP_ID` cho web, app và backend | Bắt buộc |
| 2. Chọn phương thức đăng nhập: Google, GitHub, email | Quyết định nút nào hiện trên màn hình đăng nhập | Bắt buộc |
| 3. Nhập Google client và GitHub OAuth App | Để màn hình đồng ý của Google/GitHub hiện tên **Prova** chứ không phải Privy | Dùng lại client đã có từ M01, chỉ thêm redirect URI của Privy. Khi dev có thể bỏ qua nếu Privy cho dùng credential mặc định (kiểm tra) |
| 4. Khai báo domain web, bundle id iOS và package Android | Chỉ web và app thật của Prova dùng được App ID; trang khác không mượn được | Bắt buộc: Privy yêu cầu app client cho mobile |
| 5. Bật identity token | Prova biết email và địa chỉ ví ngay lúc exchange, không phải gọi thêm API | Bỏ qua nếu mặc định đã bật |

Không cần làm gì với "Login method transfer": tính năng này **mặc định tắt**. Chỉ cần ghi trong runbook rằng không được bật nó. Hướng dẫn từng bước kèm ảnh chụp sẽ nằm trong README/runbook ở P4.

## 6. Việc phải kiểm tra khi code

Các điểm dưới đây tài liệu Privy chưa nói rõ. Mỗi điểm có sẵn phương án dự phòng:

| Điểm | Nếu không như mong đợi |
|---|---|
| Privy không tự gộp theo email | Quay về hướng B (phụ lục) |
| Identity token có chứa địa chỉ ví nhúng | Ký SIWE qua `/auth/wallets` |
| Privy có JWKS URL | Dùng verification key qua env |
| SDK Flutter có hàm liên kết tài khoản | Liên kết trên web |
| Privy chặn gỡ phương thức cuối | UI tự chặn |
| Ví nhúng chạy được trên Fuji 43113 | Dừng lại báo owner trước khi làm tiếp P2/P3 |
| Email chứa mã OTP do Privy gửi có hiện tên và logo Prova | Chấp nhận người gửi là Privy, ghi rõ trên màn hình nhập mã ("mã được gửi qua Privy, đối tác bảo mật của Prova") |

### 6.1. Kết quả sau đợt backend + web (2026-10-17)

Nhánh `feature/auth-privy` (user-service + web). Những điểm chỉ một lần đăng nhập
Privy thật mới trả lời được thì **chưa kiểm**: ghi là "chờ owner nghiệm thu",
không đánh dấu đã xác minh. Cần dashboard Privy đã cấu hình (mục 5.2) và các giá
trị `PRIVY_APP_ID`, `PRIVY_VERIFICATION_KEY`, `NEXT_PUBLIC_PRIVY_APP_ID`.

| Điểm | Kết quả | Bằng chứng / việc còn lại |
|---|---|---|
| Privy không tự gộp theo email | **Chờ owner nghiệm thu** | Đăng nhập mã email X rồi Google cùng email X, phải ra **hai** `privy_did`. Nếu gộp thì dừng, quay về hướng B. Unit test chỉ chứng minh phía Prova (hai `did` cùng email ra hai tài khoản), không chứng minh hành vi của Privy |
| Identity token có chứa địa chỉ ví nhúng | **Chờ owner nghiệm thu** | Code đọc ví từ `linked_accounts` (`type=wallet`, `wallet_client_type=privy`, chain ethereum hoặc rỗng) và đã có test với payload giả. Chưa thấy token thật. Nếu không có thì ký SIWE qua `/auth/wallets` |
| Dạng thật của `linked_accounts` | **Chờ owner nghiệm thu** | Verifier nhận cả snake_case lẫn camelCase cho trường ví; `linked_accounts` thiếu hoặc không parse được thì coi là rỗng (`internal/privy/privy.go`). Cần đối chiếu một identity token thật rồi chốt lại tên trường |
| Ví nhúng chạy được trên Fuji 43113 | **Chờ owner nghiệm thu** | Web cấu hình `defaultChain` và `supportedChains` là Avalanche Fuji (`app/providers.tsx`), nhưng chưa ký giao dịch thật bằng ví nhúng. Tài liệu Privy không nhắc Avalanche. **Dừng lại báo owner nếu không chạy** trước khi làm P3 |
| Email mã OTP của Privy có hiện tên/logo Prova | **Chờ owner nghiệm thu** | Phụ thuộc cấu hình dashboard. Phương án dự phòng giữ nguyên (ghi rõ người gửi là Privy trên màn nhập mã) |
| Privy có JWKS URL | **Không cần**: đã trả lời bằng code | user-service dùng **verification key tĩnh EC P-256 (PEM) qua env `PRIVY_VERIFICATION_KEY`**, xác minh hoàn toàn offline, không gọi JWKS hay API Privy (`internal/privy/privy.go`: `NewVerifier` chỉ nhận PEM P-256, `verify` dùng ES256 + `iss=privy.io` + `aud=PRIVY_APP_ID` + `exp`, leeway 30 giây). Không dùng lại cache JWKS của `packages/go-auth` |
| Privy chặn gỡ phương thức cuối | **Chưa kiểm hành vi của Privy**; UI đã tự chặn | Trang Cài đặt vô hiệu hoá nút gỡ khi chỉ còn một phương thức (`LoginMethodsSection.tsx`), nên không phụ thuộc câu trả lời của Privy |
| SDK Flutter có hàm liên kết tài khoản | **Ngoài phạm vi plan này** | Plan này chỉ có backend + web. App Flutter có plan riêng (P3), kiểm khi viết plan đó. Phương án dự phòng: liên kết trên web |

**Quyết định triển khai khác với bản thảo ở trên:**

- **Mã lỗi tài khoản bị khoá:** đợt này **dùng lại `ACCOUNT_BANNED` / `ACCOUNT_SUSPENDED`
  (403) có sẵn**, không thêm `ACCOUNT_RESTRICTED` như 3.3, 3.6 và P1 đã viết.
  Web coi cả hai mã là "bị khoá" để bật chế độ chỉ ví (`lib/session.ts`). Gộp thành `ACCOUNT_RESTRICTED`
  là việc đổi tên tuỳ chọn, để lại nếu app Flutter cần.
- **CSP:** web hiện **chưa có CSP**. Việc thêm CSP (R3, P2) để lại, không nằm trong
  đợt này. Khi làm chỉ mở đúng domain Privy.
- **2FA khi đăng nhập bằng ví (owner chốt 2026-10-17):** chữ ký ví (SIWE) chỉ là yếu tố
  thứ nhất.
  - Tài khoản chưa bật TOTP được cấp phiên ngay.
  - Tài khoản đã bật TOTP nhận `{mfa_required, mfa_token}` rồi đi qua `/auth/mfa/verify`,
    giống email và Privy.
  - Ví nhúng vẫn không được dùng để đăng nhập SIWE (403 `EMBEDDED_WALLET_USE_PRIVY`), vì
    khoá của nó do chính Google/email nắm.
- **Ví cho thanh toán và tài sản (2026-10-17):** claim `wallet` trong access token luôn là
  **ví chính** của tài khoản.
  - Cổng ví trên web (`useWalletGate`):
    - Nếu ví chính là ví nhúng, cổng kết nối qua connector Privy.
    - Nếu không, cổng kết nối qua ví trình duyệt.
  - `ensureWalletSession` không đăng nhập SIWE lần hai:
    - Tài khoản chưa có ví chính: liên kết ví đầu tiên rồi cấp lại token.
    - Ví đang kết nối không phải ví chính: báo `WALLET_NOT_PRIMARY`, không tự liên kết thêm ví.
  - Chưa tách ví định danh với ví thanh toán: hiện chưa có nhu cầu. Nếu sau này cần thì làm
    bằng một ADR mới.

## 7. Quyết định của owner (2026-10-16)

| # | Câu hỏi | Quyết định |
|---|---|---|
| Q1 | Email có độc lập không? | **Sửa 2026-10-18: không.** Privy gộp theo email đã xác minh và owner giữ hành vi đó. Phần dưới là quyết định gốc ngày 16/10: **Có.** Google, GitHub và email là các phương thức riêng. Chỉ liên kết khi người dùng đang đăng nhập, xác thực phương thức mới và đồng ý. Gặp xung đột thì từ chối (3.4). |
| Q2 | Tài khoản bị ban có mở được ví không? | **Có.** Khoá marketplace, không khoá tài sản (3.6). Escrow làm lại sau, kèm ghi chú pháp lý (3.7). |
| Q3 | Nhà cung cấp, và ai làm đăng nhập? | App bản đầu **không bắt buộc GitHub**, nên chọn **hướng A với Privy** (2.1). |
| Q4 | Ví ngoài | Để sau. Đợt này chỉ làm ví nhúng. Web giữ đăng nhập ví đang có (3.8). |
| Q5 | CP6 | Đổi tiêu chí k6 sang luồng đang chạy, chỉ đóng khi chạy đạt (5.1), rồi mới sang P1. |
| Bổ sung | Đăng nhập bằng mã email | **Giữ.** Danh tính là địa chỉ email, mỗi địa chỉ là một tài khoản (3.2). |
| Bổ sung | 2FA | **Prova tự xử lý** bằng TOTP ở bước exchange (3.3). Không bật MFA ví của Privy, owner chấp nhận rủi ro R1. |
| Bổ sung | Dependency | Duyệt `@privy-io/react-auth`, `privy_flutter`, `flutter_secure_storage`, `flutter_riverpod`. |

## Phụ lục: hướng B (nếu sau này app bắt buộc có GitHub)

- Prova làm đăng nhập. Privy nhận custom JWT với `sub = account_id`. Cần xác minh tính năng này thuộc gói nào (trang giá chưa ghi rõ). Nếu chỉ có ở Enterprise thì dùng MetaMask Embedded Wallets Growth ($69/tháng).
- Privy chỉ kiểm tra **chữ ký và `exp`** của custom JWT, không kiểm `aud`. Vì vậy phải dùng **khoá ký riêng cho ví** và một JWKS riêng (`/.well-known/wallet-jwks.json`). Lộ khoá API thì không mở được ví.
- OAuth của Prova chuyển sang dạng `result_code` dùng một lần + PKCE verifier của client + `/auth/oauth/exchange`, state lưu ở Redis. Cách này chặn CSRF lúc liên kết và chặn app giả mạo đón redirect trên mobile (RFC 8252).
- Cùng bẫy `accounts.email` UNIQUE như mục 3.2.
- Chuyển từ A sang B khi đã có người dùng nhiều khả năng sinh ra ví khác (xem 2.1).

## Phụ lục 2026-11-21: CAPTCHA của Privy

Lỗi "Không xác minh được bạn là người thật" (`captcha_failure`, `captcha_timeout`, `invalid_captcha`).
Audit mã `@privy-io/react-auth` 3.49.1 và 3.52.0. CAPTCHA của Privy là Cloudflare Turnstile với sitekey
của Privy; Privy tự Siteverify khi gửi mã email và khi bắt đầu Google/GitHub, backend Prova kiểm token
Privy ở `privyExchange`. Không thêm Turnstile hay Siteverify riêng cho đăng nhập: người dùng sẽ bị xác minh
hai lần và hai widget không dùng chung kết quả.

Nguyên nhân:
- **R1:** Google/GitHub bấm khi Turnstile chưa có token (vừa mở đăng nhập, vừa Logout) thì lỗi ngay.
  Privy sửa ở 3.51.0, nên **nâng lên 3.52.0** (pin chính xác).
- **R2:** Turnstile lỗi một lần thì Privy giữ lỗi tới khi tải lại trang.
- **R3:** token dùng một lần bị gửi lại ("Gửi lại mã", hoặc gửi mã rồi bấm Google). R2 và R3 vẫn còn ở 3.52.0.
- `useCaptcha` (có `reset()`) không được export ở 3.52.0.

Quyết định (owner chọn phương án B1):
- `lib/captchaRetry.ts` + `usePrivyLogin`: lỗi CAPTCHA từ gửi mã email, Google hoặc GitHub thì tải lại trang
  vào đúng phương thức đó, qua handoff `?login=<method>#email=` có sẵn (email nằm trong fragment, không
  tới server). Không lưu OTP hay token.
- Tối đa 2 lần tự tải lại trong 5 phút, đếm ở `sessionStorage`. Không đọc được storage thì không tự tải lại.
  Thành công thì xoá bộ đếm. Hết lượt thì hiện lỗi kèm nút "Tải lại xác minh".
- Lỗi khác và bước nhập OTP không bao giờ tải lại.
- Rê chuột, focus hoặc chạm nút Đăng nhập (`data-auth-intent`) thì tải Privy sớm, để Turnstile chạy trước lúc bấm.
- Log `[auth] login failed` chỉ có mã lỗi, phương thức, lượt, ms từ lúc Privy ready, có iframe Turnstile hay không.

Không làm:
- Không dùng `config.headless`, `@privy-io/react-auth/internal` hay `window.turnstile`.
- Khi Privy export `useCaptcha`, thay việc tải lại trang bằng `reset()`.

Bật proxy, WAF, Managed Challenge và rate limit của Cloudflare (MinIO, TURN giữ DNS only; không bật
Bot Fight Mode toàn domain) sẽ có ADR riêng sau khi phần này qua UAT. Plan: `docs/superpowers/plans/2026-11-21-privy-captcha.md`.

## Phụ lục 2026-12-04: khoảng ân hạn khi refresh token bị trình lại

**Vấn đề.** Khi rà UI trên staging, phiên bị mất sau vài lần tải lại trang liên tiếp. Mỗi lần tải trang, web gửi refresh cookie lên `/auth/refresh`; server xoay sang token mới trong cùng family. Nếu trang bị huỷ trước khi trình duyệt lưu cookie mới (F5 nhanh), hoặc hai tab cùng refresh, token cũ quay lại lần nữa và bị coi là đánh cắp: cả family bị thu hồi, người dùng bị đăng xuất.

**Quyết định (owner duyệt 04/12/2026).** Token đã dùng được trình lại **không quá 30 giây** sau lần dùng, khi nó chưa bị thu hồi và **chưa token con nào được dùng hoặc bị thu hồi**, thì được xoay tiếp (cấp thêm một token con trong cùng family) thay vì khoá. Mọi trường hợp khác giữ nguyên phát hiện tái dùng: thu hồi cả family và trả `TOKEN_REUSED`.

- Token con đã được dùng nghĩa là client thật đã đi tiếp, nên token cũ quay lại vẫn là dấu hiệu đánh cắp.
- Đăng xuất thu hồi token con, nên token cha không thể hồi sinh phiên đã đăng xuất.
- Lần xoay trong khoảng ân hạn ghi audit `refresh.reuse_within_grace` để theo dõi.
- Đánh đổi: kẻ gian có token cha trong 30 giây đầu, trước khi client thật dùng token con, cũng nhận được token. Đây là cùng cửa sổ mà các nhà cung cấp lớn cho phép (Okta: grace period, Auth0: reuse interval).
- Migration `0024` thêm index `refresh_tokens(prev_id)` cho truy vấn token con.
- OAuth của MCP (ADR-060, Q8) vẫn giữ quy tắc chặt, không có khoảng ân hạn.

## 8. Nguồn (truy cập 2026-10-16)

- Privy: [OAuth theo nền tảng](https://docs.privy.io/authentication/user-authentication/login-methods/oauth.md), [access token](https://docs.privy.io/authentication/user-authentication/access-tokens.md), [chuyển tài khoản trên mobile](https://docs.privy.io/recipes/mobile-account-transfer.md), [JWT-based auth setup](https://docs.privy.io/authentication/user-authentication/jwt-based-auth/setup.md), [usage theo nền tảng](https://docs.privy.io/authentication/user-authentication/jwt-based-auth/usage.md), [kiến trúc bảo mật ví](https://docs.privy.io/security/wallet-infrastructure/architecture.md), [Security FAQ](https://docs.privy.io/security/security-faqs.md), [export key trên mobile](https://docs.privy.io/recipes/mobile-key-export.md), [Flutter quickstart](https://docs.privy.io/basics/flutter/quickstart.md), [`privy_flutter`](https://pub.dev/packages/privy_flutter), [bảng giá](https://www.privy.io/pricing)
- thirdweb: [custom auth](https://portal.thirdweb.com/wallets/custom-auth), [bảng giá](https://thirdweb.com/pricing)
- MetaMask Embedded Wallets: [trang sản phẩm và giá](https://metamask.io/developer/embedded-wallets), [group connections](https://docs.metamask.io/embedded-wallets/authentication/group-connections), [`web3auth_flutter`](https://pub.dev/packages/web3auth_flutter)
- Pháp lý: Nghị định 52/2024/NĐ-CP về thanh toán không dùng tiền mặt; tài liệu kiểm chứng trong `docs/rules and regulations/`
