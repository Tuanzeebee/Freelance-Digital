# UNIHACK Avalanche Showcase — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (owner chỉ dùng chạy native, không subagent). Dừng sau MỖI phase để owner duyệt. Steps dùng checkbox (`- [ ]`).

**Goal:** Nâng điểm UNIHACK (Final Demo Day 30/11/2026) ở các tiêu chí Avalanche Integration (25), Creativity (15), Presentation (10), UI/UX & Demo (10) bằng 5 phần: (1) Fuji + Snowtrace + README, (2) trang công khai "Verify on Avalanche", (3) ERC-721 khi đăng ký Asset, (4) x402 cho AI agent trên Fuji, (5) pitch + demo.

**Architecture:** Avalanche là lớp *niềm tin*, không phải lớp *tiền*: tiền thật vẫn chỉ đi VietQR (ADR-011). Mọi thứ on-chain ở đây chỉ chạy Fuji 43113, bật bằng cờ, không quy đổi VND. Phase 3 deploy `AssetRegistry` bản mới (ERC-721) tại địa chỉ mới. Bản ghi cũ vẫn kiểm được vì mỗi dòng ownership lưu `contract` + `chain_id` riêng. Phase 4 đặt middleware x402 ở Gateway, còn verify/settle chạy trong blockchain-service (key chỉ nằm ở đó). Tài nguyên bán là `/similarity/check` của ai-service.

**Tech Stack:** Solidity 0.8.28 + OpenZeppelin 5 (`ERC721`), Hardhat (`hardhat-verify` có sẵn trong toolbox), Go 1.26 + Fiber + go-ethereum (đã có ở blockchain-service), Next.js 14 + wagmi/viem, USDC Fuji (EIP-3009).

**Spec:** Thể lệ https://team1vn.xyz/ (thang điểm 25/25/15/15/10/10, "Put one real part of it on Avalanche", mạng Fuji được chấp nhận, track "Agent economy on x402"). ADR mới: `docs/decisions/063-unihack-avalanche-showcase.md` (viết ở Task 1.3, bổ sung ở mỗi phase).

## Global Constraints

- Chỉ Fuji `chainId 43113`; không tỉ giá, không đổi ra tiền, gắn nhãn "Testnet demo" ở mọi UI (ADR-011, ADR-054).
- Không dependency mới. `ERC721` có trong `@openzeppelin/contracts ^5.6.1`; `hardhat-verify` có trong `@nomicfoundation/hardhat-toolbox`; viem có trong `apps/web`.
- Private key không vào git. Key nằm ở `/opt/fdasmart/staging/.env` trên host, owner tự nhập.
- Blockchain call: retry 3 lần + exponential backoff (`rpcretry.Do`), verify receipt trước khi cập nhật DB.
- API envelope `{success,data,error,meta}`. Riêng HTTP 402 của x402 được thêm field `x402Version` + `accepts` ở top-level, cạnh envelope (ghi trong ADR-063).
- Error Go wrap `fmt.Errorf("pkg.Func: %w", err)`; tên test `TestUsecaseName_Scenario_ExpectedResult`.
- Rate limit mọi public endpoint mới.
- Nhánh: `feature/unihack-avalanche` từ `origin/main` (da0e531d), worktree `D:/Cap2BlockChain/fd-unihack`, không đụng `feature/job-dispute` đang dở.
- Sau mỗi phase: `graphify update .`, commit theo Conventional Commits, dừng chờ owner duyệt.
- **Local trước, staging sau (owner 24/11):** mọi bước "lên staging" chỉ làm khi cùng luồng đó đã pass trên stack local (`make up` + dev `.env` trỏ Fuji). Mỗi phase ghi kết quả local vào báo cáo trước khi xin deploy.
- GitHub Actions hết phút: deploy staging bằng build arm64 local + `deploy.sh` qua `ssh oracle` (runbook `docs/runbooks/deploy.md`).

## Review Focus

1. **Asset đăng ký trên contract cũ (0x73a3…) sau khi đổi sang contract mới** phải vẫn hiện "khớp". Test ở Task 3.3: ownership row có `contract` cũ thì web đọc contract cũ.
2. **NFT bị chuyển ra ngoài Prova** (transferFrom trên ví): trang verify phải báo theo chain (chủ mới), không báo "khớp" theo DB cũ. Test ở Task 3.1 (`verifyOwnership` trả chủ mới) + Task 2.1 (mismatch hiển thị đúng).
3. **Asset đang bị tranh chấp**: NFT không chuyển được. Test ở Task 3.1.
4. **x402 replay**: dùng lại cùng `PAYMENT-SIGNATURE` lần 2 phải bị từ chối (nonce EIP-3009 đã dùng). Test ở Task 4.1.
5. **x402 trả tiền nhưng dịch vụ lỗi** (index similarity chưa nạp → 503): không được settle. Test ở Task 4.2.

---

## Phase 1 — Fuji thật trên staging + Snowtrace + README (≈0,5 ngày)

### Task 1.1: Verify 2 contract trên Snowtrace

**Files:**
- Modify: `contracts/hardhat.config.cjs` (thêm `etherscan` + `sourcify: { enabled: false }`)
- Modify: `contracts/package.json` (scripts `verify:fuji`)

**Interfaces:**
- Produces: link `https://testnet.snowtrace.io/address/<addr>#code` cho README (Task 1.3).

- [ ] **Step 1:** Thêm vào config:
  `etherscan: { apiKey: { avalancheFujiTestnet: process.env.SNOWTRACE_API_KEY || "snowtrace" }, customChains: [{ network: "avalancheFujiTestnet", chainId: 43113, urls: { apiURL: "https://api.routescan.io/v2/network/testnet/evm/43113/etherscan", browserURL: "https://testnet.snowtrace.io" } }] }`.
- [ ] **Step 2:** Verify AssetRegistry: `npx hardhat verify --network fuji 0x73a343aC31362fA33F752879f1DD7E69D795f8B5 0x0F6E28F4d275C183548b11a66efEa055c48ADa1A`. Expected: `Successfully verified`. Nếu báo bytecode mismatch thì `git log` xem compiler settings lúc deploy 13/11. Source không đổi kể từ f97bdce1.
- [ ] **Step 3:** Verify ProvaEscrow `0x25C8fB6001B3Df9e4eC3a2897632317b63cbed93` với 5 constructor args `(admin, quoteSigner, arbiter, feeRecipient, reclaimDelay)`. Owner đưa 4 địa chỉ đầy đủ từ `.env` gốc (memory chỉ có dạng rút gọn); `reclaimDelay` = 2592000 nếu lúc deploy không đặt `ESCROW_RECLAIM_DELAY`.
- [ ] **Step 4:** Mở 2 link Snowtrace, thấy tab "Contract ✓". Commit `chore(smart-contract): verify Fuji contracts on Snowtrace`.

### Task 1.2: Bật đủ rail Fuji — local rồi staging

Owner tự thao tác (key), Claude chỉ đưa lệnh tối thiểu.

- [ ] **Step 0 (local):** dev `.env` đã có `ESCROW_CONTRACT_ADDRESS` + `CRYPTO_SANDBOX_ENABLED=true`. Thêm `ASSET_REGISTRY_ADDRESS`, `REGISTRAR_PRIVATE_KEY`, `ANCHOR_PRIVATE_KEY` nếu thiếu. `make up-full`, chạy vòng ở Step 3 trên localhost với Fuji thật. Pass mới qua Step 1.
- [ ] **Step 1 (staging):** Trên host, `sudo bash -c` sửa `/opt/fdasmart/staging/.env`: `ESCROW_CONTRACT_ADDRESS=0x25C8…`, `CRYPTO_SANDBOX_ENABLED=true`, `ANCHOR_PRIVATE_KEY=<key testnet riêng>`, các key relayer/quote signer giống `.env` dev. Nạp ≥0,5 AVAX Fuji cho relayer + anchor (faucet Core).
- [ ] **Step 2:** `compose up -d` lại escrow-service + blockchain-service (IMAGE_REGISTRY=ghcr.io/tuanzeebee). `/health` của blockchain-service báo registrar + relay + anchor đều bật.
- [ ] **Step 3:** Admin cấp role `SANDBOX` cho 2 tài khoản demo (buyer, seller). Chạy một vòng: đăng Asset → register on-chain → mua bằng ví testnet → release → order có `anchor.status = ANCHORED`. Ghi 4 tx hash vào ADR-063 §Bằng chứng.

**Kiểm:** 4 tx mở được trên Snowtrace; tài khoản không có role SANDBOX vẫn chỉ thấy VietQR.

### Task 1.3: README + ADR-063

**Files:**
- Modify: `README.md` (thêm mục `## Built on Avalanche` ngay sau đoạn mở đầu)
- Create: `docs/decisions/063-unihack-avalanche-showcase.md`

- [ ] **Step 1:** README: bảng "Cái gì on-chain" gồm 3 dòng (AssetRegistry: bằng chứng sở hữu commit-reveal + EIP-712; ProvaEscrow: escrow testnet; Anchor: Merkle root lịch sử order/case), địa chỉ + link Snowtrace + 4 tx mẫu, cách tự kiểm (`/verify`), câu ranh giới pháp lý "tiền thật = VietQR; Fuji = bằng chứng + demo". Sửa dòng `contracts/ … (AssetRegistry)` thành cả hai contract.
- [ ] **Step 2:** ADR-063 (Proposed): bối cảnh UNIHACK, 4 quyết định (Snowtrace/staging, verify công khai theo asset, ERC-721 v3, x402 Fuji), ranh giới pháp lý, ngoại lệ envelope 402.
- [ ] **Step 3:** Thêm 1 dòng vào `CLAUDE.md` mục Blockchain trỏ ADR-063, chép sang `AGENTS.md`. Commit `docs: Avalanche section in README + ADR-063`.

**⏸ Dừng — owner duyệt Phase 1.**

---

## Phase 2 — Trang công khai "Verify on Avalanche" theo Asset (≈0,5 ngày)

Đã có: `OwnershipCard` (`apps/web/app/components/marketplace/VerifyNFTOwnershipView.tsx`) đọc `verifyOwnership` trực tiếp qua RPC; `GET /assets/:id/ownership` là `OptionalAuth`; `/verify` đã nhận `?code=`, `?order=`, `?case=`. Chỉ thiếu `?asset=` cho khách chưa đăng nhập và nút dẫn tới.

### Task 2.1: `/verify?asset=<uuid>`

**Files:**
- Create: `apps/web/app/components/shared/AssetVerifyView.tsx`
- Modify: `apps/web/app/verify/page.tsx` (thêm nhánh `has('asset')`)
- Test: `apps/web/app/components/shared/AssetVerifyView.test.tsx`

**Interfaces:**
- Consumes: `OwnershipCard({ lang, assetId })`; `useOwnership(id)` từ `@/lib/assets`.
- Produces: URL `/verify?asset=<uuid>` (Task 2.2, Phase 5 dùng).

- [ ] **Step 1: Test fail.** `AssetVerifyView` với `?asset=` không phải UUID → hiện "Mã tài sản không hợp lệ" và không gọi API; UUID hợp lệ → render `OwnershipCard` với đúng `assetId`; ownership `mismatch` (chain owner ≠ DB owner) → hiện chủ theo chain + câu "chain là nguồn đúng". Mock `OwnershipCard`/wagmi như `AssetDetailsView.test.tsx`.
- [ ] **Step 2:** `npx vitest run app/components/shared/AssetVerifyView.test.tsx`, Expected: FAIL (module chưa có).
- [ ] **Step 3:** `export default function AssetVerifyView()`: đọc `asset` từ query, khung giống `VerifyProofView` (header công khai, không ClientLayout), nhãn "Avalanche Fuji · Testnet", link Snowtrace của contract. wagmi provider: nếu `/verify` chưa bọc `WagmiProvider` thì dùng `usePublicClient`-free cách của `VerifyProofView` (fetch JSON-RPC thô với `FUJI_RPC`) thay vì `useReadContract`, quyết định sau khi đọc `providers.tsx`.
- [ ] **Step 4:** Test PASS; `npx tsc --noEmit`, `npx eslint` sạch.
- [ ] **Step 5:** Commit `feat(web): public asset ownership verify on Avalanche`.

### Task 2.2: Nút + QR dẫn tới trang verify

**Files:**
- Modify: `apps/web/app/components/marketplace/AssetDetailsView.tsx` (nút "Kiểm chứng trên Avalanche" mở `/verify?asset=<id>` ở tab mới)
- Modify: `apps/web/app/components/marketplace/LicenseCertificate.tsx` (thêm link verify asset cạnh mã license, nếu asset đã registered)
- Test: cập nhật `AssetDetailsView.test.tsx` (nút có `href` đúng; ẩn khi chưa registered)

- [ ] **Step 1–4:** test fail → code → pass → commit `feat(web): link asset pages to public Avalanche verify`.
- [ ] **Step 5:** Kiểm trên web local (`localhost:3000/verify?asset=`) bằng cửa sổ ẩn danh trước; pass mới deploy web lên staging, mở bằng trình duyệt ẩn danh (chưa đăng nhập) với asset đã register ở Task 1.2 → "Khớp".

**⏸ Dừng — owner duyệt Phase 2.**

---

## Phase 3 — Mint ERC-721 khi đăng ký Asset (≈1 ngày)

Quyết định: `AssetRegistry` v3 **chính nó là ERC-721** (`tokenId = uint256(assetId)`), không thêm contract thứ hai. Event `AssetRegistered` giữ nguyên chữ ký nên registrar Go không cần đổi logic. Dùng `_mint` (không `_safeMint`) để không có callback `onERC721Received` trong `register` (tránh reentrancy). `tokenURI` để trống (ponytail: thêm baseURI khi cần hiển thị trên marketplace NFT).

### Task 3.1: Contract v3

**Files:**
- Modify: `contracts/contracts/AssetRegistry.sol`
- Test: `contracts/test/AssetRegistry.test.js`

**Interfaces:**
- Produces: `contract AssetRegistry is ERC721, AccessControl, EIP712`; `ERC721("Prova Asset", "PROVA")`; `register(...)` không đổi tham số + `_mint(owner, uint256(assetId))`; xoá `transfer(bytes32,address)` (thay bằng `transferFrom`/`safeTransferFrom` chuẩn); override `_update(to, tokenId, auth)` để chặn khi `status != ACTIVE` (revert `InvalidStatus`), đồng bộ `_assets[id].owner = to` và vẫn emit `AssetTransferred`; override `supportsInterface` cho cả ERC721 + AccessControl. `verifyOwnership`, `getAsset`, `flagDispute`, `resolveDispute` giữ nguyên chữ ký.

- [ ] **Step 1: Test fail** (thêm vào file có sẵn, giữ test cũ trừ test `transfer`):
  - `register mints token to owner`: `ownerOf(BigInt(assetId)) == seller`, `balanceOf(seller) == 1`, emit `Transfer(0x0, seller, id)`.
  - `transferFrom moves ownership and verifyOwnership follows`: sau `transferFrom(seller, buyer, id)`, `verifyOwnership(assetId, hash)[0] == buyer`, emit `AssetTransferred`.
  - `transfer frozen while disputed`: `flagDispute` → `transferFrom` revert `InvalidStatus`; `resolveDispute(ACTIVE)` → chuyển được.
  - `approved operator can transfer` / `stranger cannot` (revert `ERC721InsufficientApproval`).
  - `supportsInterface` true cho `0x80ac58cd` (ERC721) và `0x7965db0b` (AccessControl).
- [ ] **Step 2:** `npx hardhat test`, Expected: FAIL ở các test mới.
- [ ] **Step 3:** Implement theo Interfaces.
- [ ] **Step 4:** `npx hardhat test` PASS toàn bộ (gồm ProvaEscrow); `npx hardhat coverage` cho AssetRegistry 100% line; chạy Slither (`docker run --rm -v ...:/src trailofbits/eth-security-toolbox slither /src/contracts`), không có High/Medium mới.
- [ ] **Step 5:** Commit `feat(smart-contract): AssetRegistry v3 is ERC-721`.

### Task 3.2: Bindings Go + web

**Files:**
- Modify: `services/blockchain-service/internal/contract/testdata/AssetRegistry.bin`, `AssetRegistry.abi.json` (chép lại từ `contracts/artifacts`)
- Modify: `apps/web/lib/registry.ts` (`assetRegistryAbi`: bỏ `transfer`, thêm `ownerOf`, `Transfer`)
- Test: `services/blockchain-service/internal/...` test hiện có (simulated chain)

- [ ] **Step 1:** Chép artifact; `grep -rn "transfer" services/blockchain-service apps/web/lib apps/web/app --include=*.go --include=*.ts --include=*.tsx` (bỏ qua node_modules). Không còn ai gọi `transfer(bytes32,address)`.
- [ ] **Step 2:** `go test ./...` trong docker (lệnh ở `services/blockchain-service/README.md`) PASS: digest EIP-712 vẫn khớp, `Registered()` vẫn nhận event.
- [ ] **Step 3:** web `npx vitest run` PASS, `tsc` sạch. Commit `chore(blockchain-service): bindings for AssetRegistry v3`.

### Task 3.3: Deploy v3 lên Fuji + nối staging

- [ ] **Step 1:** Owner chạy `npm run deploy:fuji` với `ADMIN_ADDRESS=0x0F6E…ADa1A` (registrar cũ), rồi `npx hardhat verify` như Task 1.1.
- [ ] **Step 1b (local):** dev `.env` `ASSET_REGISTRY_ADDRESS=<v3>`, chạy Step 3 trên local trước.
- [ ] **Step 2:** Staging `.env`: `ASSET_REGISTRY_ADDRESS=<v3>`; restart blockchain-service + asset-service. Kiểm `grep -rn "ASSET_REGISTRY_ADDRESS\|NEXT_PUBLIC_.*REGISTRY" apps/web services/asset-service`: nếu web lấy địa chỉ từ ownership row thì không cần build lại web.
- [ ] **Step 3:** Test Review Focus #1: asset đăng ký ở contract cũ vẫn "Khớp" trên `/verify?asset=`; asset mới đăng ký → Snowtrace hiện token ERC-721 "PROVA" trong ví seller.
- [ ] **Step 4:** README + ADR-063 cập nhật địa chỉ v3 (giữ v1 ghi "legacy, vẫn kiểm được"). Sửa dòng glossary "Mint" trong `CLAUDE.md`/`AGENTS.md` nếu cần cho khớp thực tế. Commit `docs: AssetRegistry v3 on Fuji`.

**⏸ Dừng — owner duyệt Phase 3.**

---

## Phase 4 — x402: AI agent trả tiền theo lượt bằng USDC Fuji (≈2 ngày, rủi ro cao nhất)

Câu chuyện: bất kỳ AI agent nào (không cần tài khoản Prova) cũng mua được lượt "kiểm trùng nội dung" của Prova, mỗi lượt 0,01 USDC **testnet** trên Fuji, qua chuẩn HTTP 402 / x402. Không đụng ví AI Credit hay VND.

Flow (đúng thứ tự spec x402 `exact`: verify → serve → settle):
`agent → POST /api/v1/x402/similarity/check` (không có `PAYMENT-SIGNATURE`) → **402** + header `PAYMENT-REQUIRED` + `accepts` → agent ký EIP-3009 `TransferWithAuthorization` → gửi lại kèm `PAYMENT-SIGNATURE` (base64 JSON) → Gateway gọi blockchain-service `/x402/verify` → proxy tới ai-service `/similarity/check` (buffer response) → nếu 2xx thì gọi `/x402/settle` → trả 200 + header `PAYMENT-RESPONSE`; nếu ai lỗi thì **không settle**, trả lỗi của ai.

### Task 4.0: Spike đối chiếu spec (bắt buộc, CLAUDE.md bước 6)

Kết quả 25/11: spec đã lên **x402 v2**, chỉ đổi tên (network CAIP-2 `eip155:43113`, header `PAYMENT-REQUIRED`/`PAYMENT-SIGNATURE`/`PAYMENT-RESPONSE`, field `amount`), thiết kế giữ nguyên. Facilitator x402.org không hỗ trợ Fuji nên tự làm trong blockchain-service đúng như plan. Giá trị chốt ở ADR-063 §x402.

- [x] Đọc `github.com/coinbase/x402` (specs/schemes/exact, `PaymentRequirements`, `PaymentPayload`, header names, tên network `avalanche-fuji`) và địa chỉ USDC Fuji trên trang Circle (dự kiến `0x5425890298aed601595a70AB815c96711a31Bc65`, EIP-712 domain `name="USD Coin"`, `version="2"`, kiểm bằng `name()`/`version()` on-chain). Ghi các giá trị chốt vào ADR-063 §x402. Nếu spec khác plan này thì sửa plan và báo owner trước khi code.

### Task 4.1: blockchain-service `x402` package

**Files:**
- Create: `services/blockchain-service/internal/x402/x402.go`, `x402_test.go`
- Modify: `services/blockchain-service/main.go` (route `POST /x402/verify`, `POST /x402/settle`, bật khi `X402_ENABLED=true` + có relay key)
- Modify: `services/blockchain-service/internal/config/config.go` (`X402Enabled bool`, `X402PayTo common.Address`, `X402USDC common.Address`, `X402PriceAtomic *big.Int` = 10000)

**Kết quả 25/11:** xong. Lệch nhỏ so với Interfaces: body chỉ `{ "payment": "<base64>" }` (blockchain-service tự giữ payTo/asset/giá trong config và tự so với `accepted`, không tin requirements từ gateway); x402 dùng chung `txsend.Sender` của relayer sandbox nên `X402_ENABLED` cần `CRYPTO_SANDBOX_ENABLED=true`; gas cap settle 300k. Coverage package 85,5%.

**Interfaces:**
- Produces:
  - `type Requirements struct { Scheme, Network, Amount, Asset, PayTo string; MaxTimeoutSeconds int; Extra map[string]string }`
  - `type Payload struct { X402Version int; Accepted Requirements; Payload struct{ Signature string; Authorization Authorization } }`, `Authorization{From, To, Value, ValidAfter, ValidBefore, Nonce string}`
  - `func (s *Service) Verify(ctx context.Context, p Payload, r Requirements) (payer common.Address, err error)`: kiểm scheme/network/chainId 43113, `to == PayTo`, `value >= price`, cửa sổ thời gian, khôi phục chữ ký EIP-712 theo domain USDC == `from`, `balanceOf(from) >= value`, `authorizationState(from, nonce) == false`.
  - `func (s *Service) Settle(ctx context.Context, p Payload, r Requirements) (txHash common.Hash, payer common.Address, err error)`: `Verify` lại, rồi gửi `transferWithAuthorization(...)` bằng `txsend.Sender` của relayer (retry + chờ receipt có sẵn), receipt status 1 mới trả OK.
  - HTTP: `POST /x402/verify|settle` body `{ "payment": "<base64 PAYMENT-SIGNATURE>", "requirements": Requirements }` → envelope `data: { "payer": "0x…", "tx_hash": "0x…"? }`, lỗi → 402 với `error.code` (mã theo ADR-063 §x402, vd. `invalid_exact_evm_payload_signature`, `insufficient_funds`, `nonce_used`).
- Consumes: `txsend.Sender`, `rpcretry.Do`.

- [x] **Step 1: Test fail** (simulated chain + deploy một ERC-20 có EIP-3009 trong testdata; nếu không có sẵn thì viết `contracts/contracts/test/MockUSDC3009.sol` dựa trên OpenZeppelin `ERC20Permit` + hàm `transferWithAuthorization`, chỉ dùng cho test):
  - `TestVerify_ValidAuthorization_ReturnsPayer`
  - `TestVerify_WrongPayTo_ReturnsError`, `TestVerify_AmountBelowPrice_ReturnsError`, `TestVerify_Expired_ReturnsError`, `TestVerify_WrongChain_ReturnsError`
  - `TestSettle_Valid_TransfersAndReturnsTx` (balance payTo tăng đúng 10000)
  - `TestSettle_ReplaySameNonce_ReturnsNonceUsed` (Review Focus #4)
- [x] **Step 2:** chạy `go test ./internal/x402/...` trong docker, Expected: FAIL.
- [x] **Step 3:** Implement. Không log chữ ký hay payload đầy đủ, chỉ log payer + tx hash.
- [x] **Step 4:** PASS + coverage ≥80% cho package. Commit `feat(blockchain-service): x402 exact-scheme verify and settle on Fuji`.

### Task 4.2: Gateway route + middleware

**Files:**
- Create: `services/api-gateway/internal/proxy/x402.go`, `x402_test.go`
- Modify: `services/api-gateway/internal/proxy/proxy.go` (đăng ký `api.Post("/x402/similarity/check", <limiter theo IP 30/phút>, x402Paywall(cfg), <forward tới ai-service path /similarity/check>)` chỉ khi `cfg.X402Enabled`. proxy.go chỉ có `perAccountLimit` + `forward(base)` (dòng 305, 340): route này không có account nên thêm limiter theo IP cạnh `perAccountLimit`, và rewrite path theo cách các route ai khác đang làm)
- Modify: config gateway (`X402_ENABLED`, `BLOCKCHAIN_SERVICE_URL` nếu chưa có, `X402_PAY_TO`, `X402_USDC`, `X402_PRICE_ATOMIC`)
- Modify: `services/api-gateway/internal/proxy/mcp_guard_test.go` nếu guard test đi hết bảng route (route này không thuộc allowlist MCP)

**Kết quả 25/11:** xong, proxy coverage 92,8%. `perAccountLimit(30)` rơi về IP khi không có account; route chỉ đăng ký khi `X402_ENABLED=true` nên guard test MCP không đổi. Thêm `TestX402_SettleFails_Returns402WithoutResult` và `TestX402_ChainDown_Returns502AndSkipsUpstream`. Bẫy: `c.Get` của fiber trỏ vào buffer request, bị proxy ghi đè → phải `strings.Clone`.

**Interfaces:**
- Consumes: blockchain-service `POST /x402/verify|settle` (Task 4.1).
- Produces: `func x402Paywall(cfg Config) fiber.Handler`. Không có `PAYMENT-SIGNATURE` → 402, body = envelope + `"x402Version": 2, "resource": {url, description, mimeType}, "accepts": [Requirements]` + cùng object đó base64 trong header `PAYMENT-REQUIRED` (`url` = URL đầy đủ của route, `description` = "Prova similarity check (Fuji testnet)", `mimeType` = "application/json", `maxTimeoutSeconds` = 60, `extra` = `{name, version}` domain USDC).

- [x] **Step 1: Test fail** (httptest giả blockchain-service + ai-service):
  - `TestX402_NoPaymentHeader_Returns402WithAccepts` (có `accepts[0].network == "eip155:43113"`, `payTo`, `amount == "10000"`, header `PAYMENT-REQUIRED`, và vẫn có `success:false`, `meta.request_id`)
  - `TestX402_VerifyFails_Returns402AndSkipsUpstream`
  - `TestX402_UpstreamError_DoesNotSettle` (ai trả 503 → settle không được gọi, client nhận 503) (Review Focus #5)
  - `TestX402_Success_SetsPaymentResponseHeader` (base64 JSON `{success:true, transaction, network, payer}`)
  - `TestX402_Disabled_RouteNotFound`
- [x] **Step 2–4:** fail → implement → `go test ./...` PASS trong docker.
- [x] **Step 5:** Commit `feat(api-gateway): x402 paywall for similarity check`.

### Task 4.3: Agent demo + trang giới thiệu

**Files:**
- Create: `scripts/x402-agent/agent.mjs` (Node 20, `viem` resolve từ `apps/web/node_modules`, chạy `node scripts/x402-agent/agent.mjs <file> <lang>`), `scripts/x402-agent/README.md`
- Modify: trang MCP `?v=mcp` (hoặc DocsView) thêm 1 khối "Agent payments on Avalanche (x402, Fuji testnet)" kèm curl + link tx mẫu

- [x] **Step 1:** Agent: gọi route → đọc 402 → ký `TransferWithAuthorization` (viem `signTypedData`, key `AGENT_PRIVATE_KEY` từ env, nonce 32 byte ngẫu nhiên) → gọi lại → in kết quả similarity + link Snowtrace của tx settle.
- [x] **Step 2:** *(25/11: staging deploy a1e9f386, 12/12 healthy, `.env` thêm `X402_ENABLED=true` + `X402_PAY_TO` (backup `.env.before-x402-20261125060737`), `/health` x402 enabled, index đã nạp, `https://provaspace.app/api/v1/x402/similarity/check` trả 402.)* Owner nạp USDC Fuji cho ví agent (faucet.circle.com) + AVAX cho relayer; bật `X402_ENABLED=true` trên staging; kiểm `/similarity/status` trên staging trả index đã nạp (nếu 503 thì xử lý trước khi demo).
- [x] **Step 2b (local):** *(25/11 PASS với ví agent có 20 USDC Fuji: 402 → trả 0.01 USDC → 200 + kết quả, settle tx `0x00d6af5e3111e8f65f2a1f077e19ecfdb0b38f52bd8a7acb824be247cc1d8042` (block 61603906, status success, relayer trả gas); gửi lại cùng payment → 402 `nonce_used`.)* *(Trước đó chạy một phần: bật x402 bằng biến shell, agent ví rỗng key tạm trong bộ nhớ → 402 offer đúng, chữ ký viem qua kiểm EIP-712 theo domain USDC Fuji thật, đọc Fuji → `insufficient_funds`. Còn thiếu: ví agent có USDC để settle.)* `X402_ENABLED=true` trên stack local, chạy agent vào `localhost` theo Step 3. Pass mới bật trên staging.
- [x] **Step 3:** *(25/11 PASS: settle tx `0x9dbed42010970d6254c0b7014eb1cdc9c644ef1b5d28fbe390b6e7efe89c5ab3` block 61604989 success; gửi lại → 402 `nonce_used`.)* Chạy agent với staging 2 lần: lần 1 có tx settle trên Snowtrace; gửi lại header cũ → 402 `nonce_used`. Ghi tx vào README + ADR-063.
- [x] **Step 4:** *(1c1215f4 + 56eed7e1, 836ef8e1, 91caa09e)* Commit `feat(x402): demo agent and docs`. ADR-063 vẫn Proposed tới khi owner duyệt.

**⏸ Dừng — owner duyệt Phase 4.** Nếu tới tối 28/11 Phase 4 chưa xanh trên staging thì cắt: bỏ route khỏi staging (`X402_ENABLED=false`), pitch chỉ nhắc ở mục "next".

---

## Phase 5 — Pitch + demo (≈1 ngày, 28–29/11)

**Files:**
- Create: `docs/presentations/unihack-2026/pitch-script.md`, `qa.md`, `demo-runbook.md`

- [ ] **Step 1: Kịch bản 4 phút** theo thang điểm: Vấn đề (30s: freelancer VN bị copy sản phẩm số, không chứng minh được mình làm trước) → Giải pháp + kiến trúc 1 slide (30s) → **Demo live** (2 phút: đăng Asset → AI kiểm trùng → ký register trên Fuji → nhận NFT "PROVA" → mở `/verify?asset=` ẩn danh → Snowtrace; agent x402 trả 0,01 USDC lấy kết quả kiểm trùng) → Pháp lý VN + vì sao tiền thật đi VietQR (30s) → Số liệu (k6 500 VU, app Play Store, staging chạy thật) + next (30s).
- [ ] **Step 2: Q&A** ≥10 câu kèm câu trả lời 2–3 câu: "blockchain ở đâu nếu tiền đi VietQR?", "sao không mainnet?", "khác OpenSea/Upwork gì?", "AI kiểm trùng sai thì sao?", "chi phí gas ai trả?", "x402 khác thanh toán thường?", "người dùng thật bao nhiêu?", "mô hình doanh thu?", "chống key admin làm bậy?", "vì sao Avalanche mà không chain khác?".
- [ ] **Step 3: Demo runbook**: tài khoản demo (role SANDBOX), asset mẫu, ví có AVAX/USDC Fuji, thứ tự tab mở sẵn, phương án B khi mất mạng/Fuji chậm (video quay sẵn 2–3 phút, ảnh chụp các tx).
- [ ] **Step 4:** Cập nhật slide Canva/Google Slides theo kịch bản (owner làm; Claude đưa nội dung từng slide). Quay video demo dự phòng.
- [ ] **Step 5:** Tập 2 lượt có bấm giờ. Commit `docs: UNIHACK pitch, Q&A and demo runbook`.

**⏸ Dừng — owner duyệt Phase 5.**

---

## Lịch đề xuất

| Ngày | Phase |
|---|---|
| 24–25/11 | P1 + P2 |
| 25–26/11 | P3 |
| 26–28/11 | P4 (cắt nếu tối 28/11 chưa xanh) |
| 28–29/11 | P5 + tập pitch |
| 30/11 | Final Demo Day 08:30 |
