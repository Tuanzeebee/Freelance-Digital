# ADR-007: Ví nhúng tự tạo cho tài khoản đăng nhập không bằng ví (Web3Auth + JWT của Prova)

- **Trạng thái:** Superseded (2026-10-16) bởi [ADR-010](010-independent-login-privy-wallet.md). Chưa từng được code. Giữ lại làm phương án dự phòng (ADR-010, phụ lục).
- **Người quyết định:** Tuan (owner), đề xuất bởi Claude Code
- **Tham chiếu:** [ADR-003](003-asset-management-v2.md) (non-custodial, seller tự ký), [ADR-005](005-passwordless-auth.md) (đăng nhập không cần đăng ký)

## 1. Bối cảnh

Từ ADR-005, người dùng có thể đăng nhập bằng Google, GitHub hoặc mã email mà không có ví. Các thao tác on-chain (đăng ký Asset theo EIP-712, rail ví của escrow, nhận NFT) đều cần một địa chỉ ví do chính người dùng ký. Owner muốn **mọi tài khoản không đăng nhập bằng ví đều tự có ví**, và sau này vẫn **thêm được ví ngoài** (MetaMask, OKX, Core).

Đã cân nhắc ba hướng:

| Hướng | Lý do bỏ / chọn |
|---|---|
| Server sinh và giữ key (custodial) | **Bỏ.** Phá nguyên tắc non-custodial của ADR-003. Lộ DB hoặc KEK là mất tiền của mọi người dùng. Platform thành bên giữ tiền hộ. |
| Không tạo ví, chỉ dùng rail QR | Không đáp ứng yêu cầu: người dùng vẫn không có ví để nhận NFT. |
| **Ví nhúng MPC (Web3Auth, nay là MetaMask Embedded Wallets)** | **Chọn.** Key được chia mảnh, chỉ ghép lại trong trình duyệt của người dùng. Server Prova không lưu key. |

## 2. Quyết định

1. **SDK:** `@web3auth/no-modal` (v11), **không** dùng `@web3auth/modal`. Lý do:
   - Bản modal kéo theo peer Solana bắt buộc, và WagmiProvider riêng của nó yêu cầu wagmi v3, đồng thời **không cho dùng connector ngoài**.
   - `no-modal` không phụ thuộc wagmi. Ta bọc EIP-1193 provider của nó thành một connector **wagmi v2** (`injected({ target })`), nằm cạnh các connector EIP-6963 hiện có (MetaMask/OKX/Core).
   - Không nâng wagmi.
   - Cần nâng `viem` lên `>=2.45` (cùng major v2) và image web lên `node:22-alpine` (SDK khai báo `engines.node >=22`).
2. **Danh tính là tài khoản Prova, không phải nhà cung cấp đăng nhập.** Dùng Custom JWT connection của Web3Auth, chọn user identifier là `sub` = `account_id`. Nhờ vậy Google, GitHub và email của cùng một tài khoản **ra cùng một ví**.
3. **Token riêng cho Web3Auth, không đưa access token cho bên thứ 3.**
   - Thêm `POST /auth/embedded-wallet/token` (yêu cầu đã đăng nhập). Trả JWT RS256 ký bằng **cùng key và `kid`** đang công bố ở `/.well-known/jwks.json`.
   - Claim: `aud="web3auth"`, `iss` giữ nguyên, `sub=account_id`, `exp` 5 phút, `jti` dùng một lần.
   - Gateway chỉ chấp nhận `aud="fdasmart-api"`, nên token này **không gọi được API Prova** nếu bị lộ từ phía Web3Auth.
4. **Liên kết ví vào tài khoản: dùng lại luồng SIWE link có sẵn** (`POST /auth/wallets/nonce` rồi `POST /auth/wallets`). Ví nhúng ký message SIWE như ví thường. Lưu một dòng trong `account_wallets` với `wallet_type='embedded'`.
   - Nếu tài khoản chưa có ví nào thì ví nhúng thành `is_primary`.
   - Không thêm bảng mới.
5. **Thời điểm tạo:** ngay sau khi đăng nhập Google/GitHub/email thành công, nếu `/me` cho thấy tài khoản chưa có ví. Chạy nền và không chặn điều hướng. Lỗi thì thử lại ở lần đăng nhập sau. Đăng nhập bằng ví thì **không** tạo ví nhúng.
6. **Thêm ví sau:** dùng nguyên các endpoint `/auth/wallets` hiện có. Cần bổ sung thao tác **đổi ví chính** nếu chưa có (kiểm tra khi code).
7. **Mạng:** Web3Auth network `sapphire_devnet` cho dev và staging, chain Avalanche Fuji (`0xa869`). Chuyển sang `sapphire_mainnet` cùng Avalanche C-Chain khi lên production.

## 3. Rủi ro (đọc trước khi duyệt)

Phần này viết cho **mọi người trong nhóm**, kể cả người không làm blockchain. Thuật ngữ được giải thích ở mục 3.1.

### 3.1. Thuật ngữ

| Thuật ngữ | Nghĩa đơn giản |
|---|---|
| **Ví (wallet)** | Một cặp khoá. Ai có **private key** thì toàn quyền tiêu tiền và chuyển NFT trong ví. Mất key là mất ví vĩnh viễn, không có "quên mật khẩu". |
| **Custodial / non-custodial** | Custodial: công ty giữ key hộ người dùng, giống ngân hàng. Non-custodial: chỉ người dùng giữ key. Prova đã chọn non-custodial ở ADR-003. |
| **Ví nhúng (embedded wallet)** | Ví được tạo sẵn ngay trong web, người dùng không cần cài MetaMask. |
| **MPC / chia mảnh key** | Key được cắt thành nhiều mảnh, giữ ở các nơi khác nhau. Chỉ khi người dùng đăng nhập hợp lệ, các mảnh mới ghép lại **trong trình duyệt của người đó**. Không bên nào giữ key đầy đủ. |
| **JWT** | "Thẻ thông hành" có chữ ký điện tử mà Prova cấp sau khi người dùng đăng nhập. Web3Auth tin thẻ này để biết người đang mở ví là ai. |
| **JWKS** | Trang công khai chứa **public key** để bên khác kiểm tra chữ ký của JWT. Không chứa bí mật. |
| **Gas** | Phí AVAX trả cho mạng khi gửi giao dịch on-chain. |

### 3.2. Sổ rủi ro

Mức độ: **Cao** = có thể mất tiền hoặc tài sản của người dùng. **TB** = hỏng tính năng hoặc tốn chi phí. **Thấp** = khó chịu nhưng xử lý được.

| # | Rủi ro | Chuyện gì xảy ra (nói đơn giản) | Mức | Cách giảm rủi ro | Trạng thái |
|---|---|---|---|---|---|
| R1 | **Lộ key ký JWT của Prova** | Kẻ tấn công tự cấp được "thẻ thông hành" cho bất kỳ ai, rồi mở và rút sạch **mọi ví nhúng**. Đây là rủi ro lớn nhất. | Cao | Production để `JWT_PRIVATE_KEY_PEM` trong Vault, không bao giờ để trong `.env` hay git. Bật MFA của Web3Auth: khi bật, có JWT thôi vẫn không mở được ví. Có quy trình xoay key (R6). | Phải làm trước mainnet |
| R2 | **Chiếm được tài khoản email, Google hoặc GitHub của người dùng** | Ai vào được hộp mail sẽ nhận được mã đăng nhập Prova, tức là mở được ví nhúng. Ví chỉ an toàn bằng hộp mail của người dùng. | Cao | Khuyến nghị bật MFA của Web3Auth (`mfaLevel: "optional"` khi demo, `"mandatory"` khi ví có giá trị). Cảnh báo người dùng chuyển tài sản lớn sang ví cứng hoặc MetaMask. TOTP của Prova vẫn áp dụng cho đăng nhập email. | Có trong thiết kế |
| R3 | **Lỗ hổng XSS trên web Prova** | Key được ghép lại **trong trình duyệt**. Nếu web bị chèn mã độc, mã đó có thể ra lệnh cho ví ký giao dịch. | Cao | Giữ CSP chặt, không `dangerouslySetInnerHTML` với dữ liệu người dùng, rà soát XSS định kỳ. Giao dịch giá trị lớn luôn hiện màn hình xác nhận. | Cần kiểm tra lại CSP |
| R4 | **Web3Auth ngừng dịch vụ, đổi giá hoặc bị sự cố** | Người dùng tạm thời không mở được ví nhúng. Có thể phải trả phí theo số ví hoạt động. | TB | SDK cho người dùng **export private key** để chuyển sang MetaMask. Kiểm tra bảng giá mainnet trước khi lên production (**chưa xác minh**). Người dùng luôn có thể thêm ví ngoài (mục 2.6). | Chưa xác minh giá |
| R5 | **Ví mới không có AVAX để trả gas** | Người dùng có ví nhưng **không gửi được giao dịch** (đăng ký Asset, rail ví của escrow) vì ví trống. | TB | Fuji dùng faucet. Production: người dùng thanh toán qua rail QR (Module 05, không cần gas), hoặc sau này platform trả gas hộ (paymaster/ERC-4337, cần ADR riêng). | Việc còn mở |
| R6 | **Đổi key ký JWT làm mọi người mất ví** | Web3Auth nhận diện người dùng theo `sub`, không theo key, nên đổi key **không** đổi ví. Nhưng nếu JWKS chưa có public key mới thì toàn bộ đăng nhập ví nhúng sẽ lỗi. | TB | Quy trình xoay key: đưa public key mới lên JWKS trước, rồi mới ký bằng key mới, giữ key cũ trong JWKS đến khi token cũ hết hạn. | Ghi vào runbook |
| R7 | **JWKS không truy cập được từ Internet** | Server Web3Auth không kiểm tra được thẻ thông hành, nên không ai tạo hay mở được ví nhúng. Ở dev chắc chắn gặp vì localhost không public. | TB | Dev: host `jwks.json` (chỉ public key) ở một URL public cố định, ví dụ GitHub Gist raw. Production: `https://<api-domain>/.well-known/jwks.json` qua gateway. | Có hướng dẫn |
| R8 | **Đổi user identifier hoặc connection trên dashboard** | Web3Auth sinh ví từ (connection, `sub`). Đổi connection ID, đổi identifier từ `sub` sang `email`, hoặc chuyển devnet sang mainnet sẽ cho **ví khác**: ví cũ không mất nhưng không mở bằng đăng nhập mới được nữa. | Cao | **Chốt và không đổi** connection ID cùng identifier `sub` sau khi có người dùng thật. Devnet chỉ dùng thử. Trước khi lên mainnet, báo người dùng thử chuyển tài sản đi. | Quy ước |
| R9 | **Người dùng mất quyền truy cập tài khoản Prova** | Không đăng nhập được Prova thì cũng không mở được ví nhúng. | TB | Ví đi theo tài khoản: còn **bất kỳ** cách đăng nhập nào (email, Google, GitHub) thì vẫn mở được ví. Khuyến khích export key hoặc thêm ví ngoài khi tài sản lớn. | Có trong thiết kế |
| R10 | **Xoá hoặc khoá tài khoản Prova** | Prova dùng soft delete hoặc ban, nhưng ví là non-custodial nên **tiền trong ví vẫn là của người dùng**. Prova không đóng băng được, và cũng không nên. | Thấp | Trước khi xoá tài khoản, nhắc người dùng export key hoặc chuyển tài sản đi. Lệnh ban on-chain (nếu có) hoạt động theo địa chỉ ví như hiện tại. | Việc còn mở (UI) |
| R11 | **Rủi ro chuỗi cung ứng npm** | `@web3auth/no-modal` kéo theo nhiều thư viện con. Một gói con bị chèn mã độc là ảnh hưởng tới web. | TB | Pin phiên bản chính xác, commit lockfile, chạy `npm audit` trong CI, chỉ nâng phiên bản có chủ đích. | Làm khi cài |
| R12 | **Quyền riêng tư** | Web3Auth nhận thông tin để nhận diện người dùng. | Thấp | Token gửi Web3Auth **chỉ chứa `sub` (UUID)**, không có email, tên hay IP. Access token API của Prova không bao giờ gửi cho Web3Auth (mục 2.3). | Có trong thiết kế |
| R13 | **Người dùng nhầm giữa nhiều ví** | Một tài khoản có thể có ví nhúng cộng MetaMask: gửi tiền nhầm ví, hoặc NFT về ví không ngờ tới. | Thấp | UI ghi rõ tên ("Prova Wallet" với "MetaMask"), đánh dấu **ví chính**, cho đổi ví chính. Trên Avalanche thì cùng chain nên không mất tiền, chỉ nằm ở ví khác. | Làm cùng UI |
| R14 | **Rủi ro pháp lý** | Nếu Prova giữ key (custodial), Prova có thể bị coi là đơn vị giữ tài sản hộ. | Thấp (với hướng đã chọn) | Hướng MPC non-custodial giảm rủi ro này, nhưng R1 cho thấy Prova vẫn là một mắt xích tin cậy. Cần tư vấn pháp lý trước khi vận hành với tiền thật. | Ngoài phạm vi kỹ thuật |

### 3.3. Những gì **không** thay đổi

- Người dùng đăng nhập bằng MetaMask, OKX hay Core: **không** tạo ví nhúng, mọi thứ giữ nguyên.
- Contract, ADR-003 (seller tự ký EIP-712) và rail QR của escrow: không sửa.
- Server Prova vẫn **không lưu private key** của bất kỳ người dùng nào.

### 3.4. Phụ thuộc và chi phí

- **Dependency mới (owner đã đồng ý 2026-10-09):** `@web3auth/no-modal`. Kèm theo: nâng `viem` lên `>=2.45` và image web lên Node 22.
- Cần tài khoản dashboard Web3Auth và `clientId`. Devnet miễn phí. **Giá mainnet: chưa xác minh.**
- **Mobile Flutter:** chưa làm. Web3Auth có SDK Flutter, dùng cùng custom connection nên ra cùng ví.
- **Test:**
  - Unit test cho endpoint token: kiểm tra `aud`, `exp`, `jti`, và việc gateway từ chối token này.
  - Component test cho connector, có mock provider.
  - Luồng thật (devnet) kiểm tra thủ công vì cần JWKS public.

## 4. Kế hoạch triển khai

1. **Backend** (user-service):
   - Endpoint `POST /auth/embedded-wallet/token` kèm test.
   - Chấp nhận `wallet_type='embedded'` khi link.
   - Kiểm tra đã có API đổi ví chính chưa.
2. **Gateway:** thêm test xác nhận token `aud=web3auth` bị từ chối (401).
3. **Web:**
   - Thêm `@web3auth/no-modal` và nâng viem.
   - Tạo `lib/embeddedWallet.ts` (khởi tạo SDK, `connectTo` CUSTOM bằng token ở bước 1, connector wagmi).
   - Tự tạo và link ví sau khi đăng nhập không bằng ví.
   - Hiện ví "Prova Wallet" trong MyWalletView.
4. **Hạ tầng:** thêm env `NEXT_PUBLIC_WEB3AUTH_CLIENT_ID` và `NEXT_PUBLIC_WEB3AUTH_CONNECTION_ID`, đổi web Dockerfile sang Node 22, viết hướng dẫn host JWKS cho dev vào `.env.example`.
5. **Owner tự làm:** tạo project trên dashboard Web3Auth, tạo Custom JWT connection (JWKS URL, `iss`, `aud=web3auth`, identifier `sub`), rồi điền `clientId`.
