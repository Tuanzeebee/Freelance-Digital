# Crypto Wallet Sandbox: thanh toán bằng ví testnet qua smart contract escrow, nạp token qua QR

- **Ngày:** 17/11/2026
- **Trạng thái:** Spec chờ owner duyệt
- **ADR sẽ tạo ở P0:** ADR-054 (sửa một phần [ADR-011](../../decisions/011-payment-vietqr-primary-crypto-demo.md) D4)
- **Module đã đóng bị chạm:** escrow-service (M05), asset-service (M03). Đọc `services/escrow-service/HANDOVER.md` trước khi sửa
- **Nhánh:** `feature/wallet-sandbox` (worktree `D:/Cap2BlockChain/fd-wallet-sandbox`, tách từ `origin/main` 7f905cce)

---

## 1. Mục tiêu

Giảng viên muốn trải nghiệm trọn một luồng thanh toán Web3: có ví, nạp token, trả tiền mua asset, tiền nằm trong smart contract escrow, rồi được giải ngân cho seller hoặc hoàn cho buyer. **Không có tiền thật ở bất kỳ bước nào.**

Thành công khi một tài khoản sandbox trên provaspace.app làm được các bước sau:
1. Quét QR nạp và nhận AVAX testnet vào ví (kể cả ví nhúng Privy).
2. Mua asset của một seller sandbox, tiền nằm trong `ProvaEscrow` trên Fuji.
3. Thấy tiền được release cho seller khi đơn hoàn tất (payout chính, sau đó holdback), hoặc refund về buyer khi thắng tranh chấp.
4. Xem toàn bộ lịch sử nạp, trả, release và refund kèm tx hash và link explorer.

Người dùng thường không thấy và không gọi được bất cứ phần nào kể trên.

## 2. Ranh giới pháp lý

Căn cứ: ghi chú [Kiểm chứng pháp lý thanh toán bằng tiền ví](../../rules%20and%20regulations/) (15/10/2026) và ADR-011. Đây không phải tư vấn pháp lý.

- Dùng tiền mã hoá để thanh toán bị cấm (NĐ 52/2024 Đ8 k6; phạt theo NĐ 340/2025 Đ30 k6 điểm d).
- Cung cấp dịch vụ tài sản mã hoá phải có giấy phép của Bộ Tài chính (NQ 05/2025; phạt theo NĐ 284/2026 Đ7 k4). Đến 06/10/2026 chưa tổ chức nào được cấp phép.
- Luật chưa có "vùng an toàn" riêng cho token testnet. Yếu tố quyết định là **bản chất giao dịch, nguồn tiền và việc có trao đổi giá trị thực hay không**, chứ không phải cái nhãn "sandbox".

Vì vậy module **không tích hợp tổ chức cấp phép hay sàn crypto nào**, và giữ các ranh giới cứng sau. Mỗi ranh giới được kiểm ở backend và có test:

| # | Ranh giới | Cách thực thi |
|---|---|---|
| R1 | Chỉ testnet: Fuji 43113, Sepolia 11155111 (Hardhat/Anvil 31337 chỉ dùng khi test) | `config.Load` từ chối chain khác; constructor contract revert nếu `block.chainid` lạ |
| R2 | Không nhận VND thật để đổi lấy token | QR nạp **không phải VietQR**, chỉ là URL tới trang Sandbox Bank của Prova; app ngân hàng thật không trả được mã này |
| R3 | Không tỉ giá, không quy đổi, không rút token ra tiền | Bỏ quy đổi theo tỉ giá thật ở `apps/web/lib/rate.ts`; giá testnet do seller nhập tay |
| R4 | Chỉ tài khoản có role `SANDBOX` (admin cấp) dùng được; rail ví chỉ mở khi **cả buyer và seller** đều là sandbox | escrow-service kiểm qua projection; asset-service ẩn asset của tài khoản sandbox khỏi người dùng thường |
| R5 | Không quảng cáo là dịch vụ mua bán hay đầu tư crypto | Nhãn "Demo · testnet, không có giá trị" trên mọi màn hình liên quan |
| R6 | Công tắc tổng | `CRYPTO_SANDBOX_ENABLED=false` tắt toàn bộ module; khi tắt, service từ chối khởi động nếu vẫn có key faucet/quote/relayer |

**Câu diễn đạt về quyền của Prova** (dùng nguyên văn trong ADR, luận văn và UI):

> Prova không có quyền chuyển tài sản trong escrow đến một địa chỉ tuỳ ý. Việc phân phối tiền bị giới hạn bởi các địa chỉ và điều kiện đã được xác định trong contract. Tuy nhiên, các role được cấp quyền vẫn có thể quyết định thời điểm và tỷ lệ release/refund trong phạm vi số dư còn lại.

## 3. Phạm vi

**Trong phạm vi:** mua asset bằng ví qua contract escrow; nạp token testnet qua QR; màn "Ví của tôi"; role `SANDBOX`; Fuji, với Sepolia ở phase tuỳ chọn cuối.

**Ngoài phạm vi:**
- Trả bằng ví cho gói subscription (billing) và cho job.
- App mobile.
- Mainnet.
- Stake và Slash.
- Đổi state machine của escrow.
- Xoá rail treasury cũ `avalanche_fuji_native`: giữ code theo HANDOVER, nhưng sandbox chỉ mở rail contract.

## 4. Kiến trúc

Các phần đã có và được dùng lại: kết nối ví (ADR-022/028/029, Privy ADR-010), link ví bằng SIWE, verifier receipt, state machine và ledger của escrow, `EscrowProvider` cùng executor (ADR-038), outbox và RabbitMQ, thông báo WebSocket (ADR-015).

```
web ── Ví của tôi: số dư (wagmi, chỉ hiển thị) · nạp · lịch sử
       Checkout: "Trả bằng ví (testnet)" → deposit() qua wagmi
       /sandbox/topup/<id>#<token>: trang Sandbox Bank (public)
        │ gateway (X-User-Roles có SANDBOX, ký HMAC như hiện tại)
user-service ── role SANDBOX + AssignRole/RevokeRole ─▶ outbox account.sandbox_changed
escrow-service
  ├─ projection sandbox_accounts (account.sandbox_changed), account_wallets (auth.wallet.linked/unlinked)
  ├─ POST /orders payment_method=evm_escrow: kiểm R4, ký báo giá EIP-712 bằng QUOTE_SIGNER_KEY
  ├─ Fund() nhận payment.chain_confirmed từ event Deposited
  ├─ OnchainEscrowProvider (Execute → outbox chain.command {release|refund}, trả UNKNOWN)
  ├─ wallet_topups + POST /wallet/topups, POST /sandbox/topups/:id/confirm → chain.command {faucet_send}
  └─ GET /me/wallet/activity
asset-service ── projection sandbox_accounts → ẩn asset của tài khoản sandbox với người thường
blockchain-service (relayer, không DB)
  ├─ listener: quét event Deposited của ProvaEscrow → payment.chain_confirmed
  ├─ chain.command: release/refund (ARBITER key), faucet_send (FAUCET key); retry 3 lần, exponential backoff; verify receipt
  └─ chain.command_result → escrow
notification-service ── "Đã nạp …", "Đã nhận thanh toán …" (consumer có sẵn)
ProvaEscrow.sol trên Fuji (Sepolia ở P8)
```

**Key** (tất cả chỉ dùng testnet, nằm trong Vault ở prod, không bao giờ commit):

| Key | Ở đâu | Quyền | Không làm được |
|---|---|---|---|
| `QUOTE_SIGNER_KEY` | escrow-service | Ký báo giá deposit | Không chuyển được tiền |
| `RELAYER_KEY` (role `ARBITER`) | blockchain-service | release/refund | Không gửi được tiền tới địa chỉ khác buyer/seller/`feeRecipient` |
| `FAUCET_KEY` | blockchain-service | Gửi token testnet khi nạp | Bị giới hạn bởi quota và trần |

`QUOTE_SIGNER_KEY` không phải key treasury, nên nguyên tắc 1 của HANDOVER escrow vẫn đúng. ADR-054 ghi rõ điểm này.

## 5. Contract `ProvaEscrow.sol`

Nằm ở `contracts/contracts/`, Solidity ^0.8.24, dùng OpenZeppelin 5 đã cài (AccessControl, EIP712, ReentrancyGuard, Pausable). Không thêm dependency.

```
Deal { buyer, seller, amount, released, refunded, fundedAt, status: NONE | FUNDED | CLOSED }
roles: DEFAULT_ADMIN, QUOTE_SIGNER, ARBITER   ·   feeRecipient   ·   RECLAIM_DELAY (immutable)
```

| Hàm | Ai gọi | Hành vi |
|---|---|---|
| `deposit(orderRef, seller, amount, quoteDeadline, sig)` payable | buyer | Kiểm chữ ký EIP-712 `Quote(orderRef, buyer, seller, amount, deadline)` của `QUOTE_SIGNER`, với buyer = `msg.sender`, `block.timestamp ≤ deadline`, `msg.value == amount` và `orderRef` chưa dùng. Lưu Deal, phát `Deposited(orderRef, buyer, seller, amount)` |
| `release(orderRef, commandId, sellerAmount, fee)` | `ARBITER` | Trả `sellerAmount` cho seller và `fee` cho `feeRecipient`. Gọi được nhiều lần (payout chính, rồi holdback). Phát `Released` |
| `refund(orderRef, commandId, amount)` | `ARBITER` | Trả cho buyer đã deposit. Dùng cho thắng dispute, clawback, hoặc hết suất giấy phép. Phát `Refunded` |
| `reclaim(orderRef)` | buyer | Chỉ khi `released == 0 && refunded == 0` và đã qua `fundedAt + RECLAIM_DELAY` (mặc định 30 ngày). Buyer rút toàn bộ |
| `pause()` / `unpause()` | admin | Chỉ chặn `deposit`, không bao giờ chặn refund hay reclaim |
| `setFeeRecipient` | admin | Đổi địa chỉ nhận phí |

Khi `released + refunded == amount`, deal chuyển sang `CLOSED`.

**Bất biến (mỗi cái có test):**
1. Tiền ra chỉ tới buyer hoặc seller đã ghi trong Deal, hoặc phí tới `feeRecipient`.
2. `released + refunded ≤ amount`.
3. Mỗi `commandId` chỉ dùng được một lần, nên `EscrowProvider.Execute` gửi lại an toàn.
4. Constructor revert nếu `block.chainid ∉ {43113, 11155111, 31337}`.
5. Mọi hàm chuyển tiền có `nonReentrant`, tuân thủ checks-effects-interactions, chuyển tiền bằng `Address.sendValue`.

**Trần đã biết:** sau lần `release` đầu tiên, phần còn lại (holdback) hoàn toàn do arbiter quyết. Không có `claimHoldback` cho seller, vì hàm đó sẽ phá cơ chế ghim holdback khi có vi phạm (ADR-006). Nếu relayer chết vĩnh viễn thì holdback testnet bị kẹt. Trường hợp này chấp nhận được ở sandbox và được ghi bằng comment `ponytail:`.

## 6. Nối với escrow-service (state machine giữ nguyên)

| Bước của escrow | Phía contract |
|---|---|
| `POST /orders` với `payment_method=evm_escrow` và `chain_id` | Kiểm R4. Buyer phải chọn một ví trong `account_wallets` của mình. Seller nhận vào payout account loại `EVM` (đã có, `Kind EVM`); seller sandbox chưa có thì trả `409 SELLER_WALLET_MISSING`. Response gồm địa chỉ contract, `orderRef`, `amount` (wei), `deadline` và chữ ký |
| Giá | Dùng cột `offers.price_avax_wei` đã có (migration 0001). Seller nhập tay; không quy đổi (R3). Sepolia (P8) thêm cột giá wei riêng cho ETH |
| Fund | listener phát `payment.chain_confirmed` từ event `Deposited` sau đủ `PAYMENT_CONFIRMATIONS`, rồi đi chung `Fund()`. `POST /orders/:id/chain-submission` chỉ là gợi ý |
| COMPLETED → payout chính | Executor tạo lệnh, `OnchainEscrowProvider.Execute` → `release(Payout, Fee)` |
| Hết hạn holdback | `release(Holdback, 0)` |
| Dispute thắng cho buyer, hoặc `license_unavailable` | `refund(amount còn lại)` |
| Clawback do vi phạm | `refund(phần holdback)` |
| `chain.command_result` | Cập nhật `provider_commands`, rồi luồng áp dụng kết quả của ADR-038 §4.5 chạy như cũ |

Executor chọn provider **theo rail của đơn**: `FIAT_QR` dùng `ESCROW_PROVIDER` như hiện nay, `evm_escrow` dùng `OnchainEscrowProvider`. `Command.validate` được nới cho currency `AVAX`/`ETH` chỉ ở provider on-chain. `Recipient` = `deal:<orderRef>`.

## 7. Nạp token qua QR

```
Ví của tôi ─ chọn chain + gói (0,05 | 0,1 AVAX testnet) + ví nhận (một trong account_wallets)
  POST /wallet/topups ─▶ wallet_topups CREATED, expires_at = now + 10 phút,
                          token 128 bit ngẫu nhiên, DB chỉ lưu SHA-256
  ◀─ { id, url: https://provaspace.app/sandbox/topup/<id>#<token> }  → web vẽ QR bằng uqr
Điện thoại quét ─▶ /sandbox/topup/<id>: "Xác nhận nạp 0,1 AVAX testnet vào ví 0xab…cd"
  POST /sandbox/topups/:id/confirm {token}   (public, rate limit theo IP và theo id)
  transaction: kiểm token, hạn, trạng thái CREATED; quota; CREATED→CONFIRMED; outbox chain.command{faucet_send}
relayer: số dư faucet ≥ amount + gas, số dư ví nhận < trần ─▶ gửi ─▶ verify receipt
  ─▶ chain.command_result ─▶ SENT {tx_hash} | FAILED {reason} ─▶ thông báo WebSocket
```

- Trạng thái: `CREATED → CONFIRMED → SENT | FAILED`, và `CREATED → EXPIRED`.
- Token nằm sau `#` nên không xuất hiện trong log của Caddy hay gateway. Không log token.
- Có nút "Xác nhận trên máy này" cho trường hợp demo không có điện thoại.
- **Giới hạn mặc định** (cấu hình được): 3 lần nạp mỗi tài khoản mỗi ngày; từ chối khi ví nhận đã có ≥ 0,5 AVAX (`BALANCE_ENOUGH`); faucet từ chối khi số dư dưới mức sàn (`FAUCET_LOW`).
- Giám sát: `/health` báo `faucet: ok|low`, gauge Prometheus `faucet_balance_wei`. Owner nạp quỹ cho faucet bằng tay (RUNBOOK).
- Không có bút toán VND nào cho việc nạp. `wallet_topups` không đi vào ledger escrow, vì không có tiền nào của người dùng được giữ.

## 8. Role `SANDBOX` và projection

- Migration user-service seed role `SANDBOX` (`is_system = TRUE`).
- `AssignRole`/`RevokeRole` với role `SANDBOX` ghi audit và phát `account.sandbox_changed {account_id, sandbox, at}` qua outbox, trong cùng transaction.
- Prova Admin có nút bật/tắt trên trang chi tiết người dùng.
- escrow-service và asset-service mỗi bên có bảng `sandbox_accounts(account_id, sandbox, updated_at)` và bỏ qua event cũ hơn bản đang có, giống cách offer projection làm.
- Role có hiệu lực ở header sau khi access token được làm mới (tối đa 15 phút). Projection thì cập nhật ngay.
- **Backfill:** projection chỉ nhận event mới, nên ví đã link từ trước sẽ thiếu trong `account_wallets` của escrow. P2 thêm lệnh một lần ở user-service (`make` target) phát lại `auth.wallet.linked` cho mọi ví còn hiệu lực qua outbox. Consumer đã idempotent theo `(account_id, address)`. `sandbox_accounts` không cần backfill vì role mới có từ P2.

## 9. Web

- **Checkout:** chỉ hiện "Trả bằng ví (testnet)" khi `GET /orders/payment-methods` có `evm_escrow`, vì backend đã kiểm R4. Các bước: chọn ví, `switchChain` nếu sai mạng, `writeContract(deposit)`, chờ đơn sang `CLAIM_WINDOW` bằng cách poll order có sẵn. Xử lý các trường hợp: user từ chối ký, không đủ token (gợi ý nạp kèm link), tx revert.
- **Giá:** seller sandbox nhập giá testnet bằng tay. Bỏ gợi ý theo tỉ giá thật; `Price` chỉ hiện giá testnet kèm nhãn demo, và chỉ với người xem là sandbox.
- **Ví của tôi:** danh sách ví đã link (địa chỉ, mạng, `useBalance`), nút nạp, lịch sử từ `GET /me/wallet/activity` (Nạp / Thanh toán / Release / Hoàn tiền, tx hash, trạng thái, link explorer `testnet.snowtrace.io` / `sepolia.etherscan.io`).
- **Sandbox Bank:** trang `/sandbox/topup/[id]`, tối giản, không cần đăng nhập.
- **Dependency mới (owner đã duyệt 17/11/2026):** `uqr` để vẽ QR. Không dùng dịch vụ QR bên ngoài vì sẽ lộ token.

## 10. Lỗi và mã trả về

| Tình huống | Mã |
|---|---|
| Không phải sandbox, hoặc seller không phải sandbox | `403 SANDBOX_REQUIRED` |
| Module tắt | `400 RAIL_UNAVAILABLE` (giữ mã của ADR-011) |
| Ví không thuộc tài khoản | `400 WALLET_NOT_LINKED` |
| Seller chưa có payout account EVM | `409 SELLER_WALLET_MISSING` |
| Nạp: token sai, hết hạn, đã xác nhận | `400 TOPUP_INVALID` (không phân biệt ba trường hợp, để tránh dò) |
| Vượt quota | `429 TOPUP_QUOTA` |
| Faucet cạn, ví đã đủ | trạng thái `FAILED` với `reason` `FAUCET_LOW` hoặc `BALANCE_ENOUGH` |
| Lệnh on-chain không rõ kết quả | `UNKNOWN`, executor reconcile như ADR-038; quá ngưỡng thì `NEEDS_ADMIN` |

Mọi response theo chuẩn `{success, data, error, meta}`. Lỗi Go được wrap kèm context.

## 11. Phase

Mỗi phase dừng ở checkpoint để owner duyệt.

| Phase | Nội dung | Xong khi |
|---|---|---|
| P0 | ADR-054, plan chi tiết | Owner duyệt ADR |
| P1 | `ProvaEscrow.sol`, test Hardhat, Slither, script deploy | Test xanh, Slither sạch |
| P2 | Role `SANDBOX`, event, nút trong Admin, projection ở escrow và asset, chặn R4 | Integration test: người thường bị chặn |
| P3 | Backend rail contract: `evm_escrow`, báo giá, listener, `OnchainEscrowProvider`, relayer release/refund | E2E trên Anvil: mua → release × 2; dispute → refund; clawback; đóng tab sau khi ký |
| P4 | Web checkout + giá testnet (bỏ quy đổi theo tỉ giá) | Vitest + Chrome thật |
| P5 | Nạp tiền: `wallet_topups`, Sandbox Bank, `uqr`, faucet, quota, thông báo | E2E nạp, kể cả các trường hợp lỗi |
| P6 | Ví của tôi + `GET /me/wallet/activity` | Vitest + Chrome |
| P7 | Deploy Fuji, cấu hình staging, seed cặp demo, kịch bản demo, cập nhật HANDOVER/RUNBOOK/CLAUDE.md/AGENTS.md | Thầy đi trọn luồng trên provaspace.app |
| P8 (tuỳ chọn) | Sepolia | E2E P3 và P5 lặp lại trên Sepolia |

## 12. Kiểm thử

| Tình huống | Ở đâu |
|---|---|
| Deposit/release/refund/reclaim, báo giá giả hoặc hết hạn hoặc sai buyer, `orderRef`/`commandId` trùng, vượt số dư, sai role, reentrancy, chain lạ, pause không chặn refund | Hardhat P1 (100% happy path + edge case, đúng quy định CLAUDE.md) |
| Người không phải sandbox gọi thẳng API; seller không phải sandbox | integration P2 |
| Pending, revert, chưa đủ confirmations, log của contract khác | unit listener/verifier P3 |
| Mua → hoàn tất → payout + holdback; dispute → refund; clawback; lệnh `UNKNOWN` → reconcile | E2E P3 (Anvil, stack p3e2e) |
| Đóng trình duyệt sau khi ký | E2E P3 (fund qua listener) |
| Từ chối ký, sai mạng, không đủ token | Vitest P4 |
| Xác nhận nạp hai lần, token sai, hết hạn, vượt quota, faucet cạn, ví đã đủ | integration + E2E P5 |
| Prod không thể bật nhầm (R1, R6) | unit config P2–P3 |
| Bảo mật | `gosec`, `govulncheck`, Slither, review bảo mật trước PR |

Go: usecase coverage ≥ 80%, tên test `TestUsecaseName_Scenario_ExpectedResult`.

## 13. Rủi ro và câu hỏi còn mở

- **Faucet công khai hạn chế:** faucet Fuji/Sepolia cấp ít và có thể đòi số dư mainnet hoặc coupon. Gói nạp vì vậy giữ nhỏ. Cần owner chuẩn bị quỹ faucet trước P7.
- **RAM trên Oracle A1:** listener và relayer chạy trong blockchain-service đang có, không thêm container.
- **ADR-011 D4** đổi từ "tắt theo môi trường" sang "chỉ bật cho role `SANDBOX`, cộng công tắc tổng". ADR-054 ghi rõ, ADR-011 không bị sửa trực tiếp.
- **Mobile** chưa có. Nếu cần sau này, mobile dùng chung API.

## 14. Điều chỉnh khi lập plan (18/11/2026)

Các điều chỉnh này thắng phần tương ứng ở trên.

| # | Spec ban đầu | Điều chỉnh | Lý do |
|---|---|---|---|
| A1 | Chọn ví từ projection `account_wallets`, kèm backfill | Dùng ví chính trong token đã ký (`X-User-Wallet`), như rail ví hiện tại. Mã lỗi là `WALLET_REQUIRED` | Bỏ một bảng, một consumer và một lệnh backfill |
| A2 | `QUOTE_SIGNER_KEY` ở escrow-service | blockchain-service ký báo giá qua `escrow.quote_requested` → `escrow.quote_signed`; web poll đơn hàng | escrow-service không có go-ethereum và không giữ key nào |
| A3 | Listener quét log `Deposited` | Đọc `deals(orderRef)` tại block `head − confirmations + 1`, theo yêu cầu `payment.escrow_lookup` | blockchain-service không có DB để lưu con trỏ log |
| A4 | `OnchainEscrowProvider` trong executor ADR-038 | `ChainSettleUsecase` trong escrow-worker, dùng lại đường trả tiền/hoàn tiền hiện có | Executor ADR-038 chỉ xử lý payout VND |
| A5 | — | Tách phần gửi tx của anchor thành `internal/txsend` | Ba key dùng chung một bộ gửi |
| A6 | Rail mới `ONCHAIN_ESCROW` | Rail vẫn là `ONCHAIN_WALLET`; đơn qua contract có dòng trong `escrow.contract_orders`, API dùng `payment_method=evm_escrow` | asset-service từ chối `payment_rail` lạ trong `payment.completed` |
| A7 | Chỉ ẩn asset sandbox với người thường | Danh sách công khai ẩn với **mọi người**; tài khoản sandbox xem ở `GET /assets/sandbox` | Cache và search dùng chung, không đổi theo người xem |
| A8 | Phí trả riêng | Phí đi cùng lần release đầu; `seller_account_id` chốt khi tạo đơn; dispatch lỗi thử lại tối đa 4 lần rồi admin xử lý | Contract chỉ cần một lệnh, tránh đổi ví giữa chừng |
| A9 | Gauge Prometheus cho faucet | `/health` và log cảnh báo | blockchain-service chưa có metrics |
| A10 | Chỉ chặn rail ví | Asset của seller sandbox **không mua được bằng VietQR hay rail treasury**; `GET /orders/payment-methods?asset_id=` chỉ trả `evm_escrow` cho tài khoản sandbox và rỗng cho người khác | Tiền thật không được đi vào tài sản demo, kể cả khi công tắc tắt |
| A11 | Bỏ gợi ý tỉ giá ở web | Giá AVAX thành **tuỳ chọn** ở asset-service (migration `0016`); người bán thường chỉ nhập VND | Trước đây niêm yết bắt buộc có giá AVAX, bỏ tỉ giá sẽ chặn người bán thường |
| A12 | Đổi tài khoản nhận tiền luôn cần 2FA | Tài khoản sandbox được đặt **đúng ví trong phiên của mình** làm ví nhận EVM mà không cần step-up | Web chưa có màn step-up cho payout; ví đã được SIWE chứng minh và không có giá trị thật |
| A13 | Ví của tôi nằm trong tab ví của hồ sơ | Thay màn mẫu ở tab `wallet` của dashboard cho tài khoản sandbox | Màn mẫu hiện số dư USD giả và nút rút về ngân hàng, trái ranh giới của module |
| A14 | Trang Sandbox Bank đọc token từ URL rồi xác nhận | Thêm `POST /sandbox/topups/:id/preview`; token luôn đi trong body | Trang cần hiện số lượng trước khi xác nhận mà không đưa token vào URL server thấy |
| A15 | `Price` hiện AVAX cho mọi tài khoản sandbox | Chỉ tài sản demo hiện giá testnet, thay cho giá VND; tài sản demo không vào giỏ | Đặt cạnh nhau, hai giá đọc như một tỉ giá |

Số ADR đổi thành 054 vì 053 đã dùng cho báo cáo sự cố đơn hàng.
