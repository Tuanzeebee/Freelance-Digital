# Crypto Wallet Sandbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> **Owner rule for this repo:** execute natively (no subagents) and STOP at every `CHECKPOINT` for owner approval before the next phase.

**Goal:** Sandbox accounts pay for assets with testnet AVAX held by a `ProvaEscrow` contract on Fuji, and top up their wallet through a Prova "Sandbox Bank" QR backed by a capped faucet. No real money anywhere.

**Architecture:** The contract plugs into the existing escrow state machine through events and RabbitMQ only. escrow-service stays key-free. blockchain-service holds the three testnet keys (quote signer, arbiter relayer, faucet) and reads contract state at a confirmed height instead of scanning logs. Access is gated by an admin-granted RBAC role `SANDBOX` that escrow-service and asset-service project from an outbox event.

**Tech Stack:** Solidity 0.8.28 + Hardhat + OpenZeppelin 5 (installed), Go 1.26 + Fiber v2 + pgx + go-ethereum (blockchain-service only), Next.js 14 + wagmi v2 + viem, `uqr` (new, approved 17/11/2026), RabbitMQ, PostgreSQL 16.

**Spec:** `docs/superpowers/specs/2026-11-17-crypto-wallet-sandbox-design.md` (§14 records the amendments below).

## Trạng thái thực hiện (18/11/2026)

P0–P6 đã code trên `feature/wallet-sandbox`. P7: tài liệu, cấu hình, `make seed-sandbox` và quét bảo mật đã xong. **Chưa làm, cần owner:** tạo và nạp ba key testnet, deploy contract lên Fuji, deploy staging, đi hết kịch bản demo. P8 (Sepolia) chưa làm: contract và script deploy đã hỗ trợ, service và web mới chạy một chain.

Kiểm chứng trên stack `p3e2e` với Anvil: `e2e_wallet_topup.py` 31/31, `e2e_wallet_escrow.py` 47/47, `uat_web_wallet.cjs` 32/32 (Chromium, ví giả lập), `e2e_escrow.py` 86/86, `e2e_cart.py` 23/23, `e2e_licenses.py` 29/29. Những điểm lệch so với plan ghi ở ADR-054 §2a (A6–A15).

## Spec amendments found while planning (owner approves with this plan)

| # | Spec said | Plan does | Why |
|---|---|---|---|
| A1 | Buyer and top-up target pick any wallet from an escrow `account_wallets` projection, plus a backfill | Use the **primary wallet in the signed token** (`Viewer.Wallet`, `X-User-Wallet`), exactly as the current wallet rail does | Drops a projection, a consumer and a backfill. The primary wallet is already trusted for payments |
| A2 | `QUOTE_SIGNER_KEY` in escrow-service, synchronous signing | blockchain-service signs the quote: `escrow.quote_requested` → `escrow.quote_signed`; the web polls the order (it already does) until the quote is present | escrow-service has no go-ethereum (adding it would be a new dependency) and stays with zero keys, which is stronger than HANDOVER principle 1 |
| A3 | Listener scans `Deposited` logs | blockchain-service reads `deals(orderRef)` **at block `head − confirmations + 1`** when asked (`payment.escrow_lookup`). escrow-worker asks every 15 s for unpaid escrow orders; the web's tx-hash hint asks immediately | blockchain-service has no DB to keep a log cursor. Reading state is simpler, and "closed the browser after signing" still funds the order |
| A4 | `OnchainEscrowProvider` inside the ADR-038 executor | A small `ChainSettleUsecase` in escrow-worker dispatches SCHEDULED payouts and REQUESTED refunds of `ONCHAIN_ESCROW` orders as `chain.command`. Results go through the existing `payPayout` / refund-executed path, with the tx hash as the reference | The ADR-038 executor handles VND payouts only (`p.currency = 'VND'`), and refunds there are still manual. Bending it would touch two closed checkpoints |
| A5 | — | The anchor's nonce/send/wait code is extracted into `internal/txsend`, reused by the relayer and the faucet | One sender implementation for three keys |

## Global Constraints

- Chains allowed: 43113 (Fuji), 11155111 (Sepolia, P8 only), 31337 (local/E2E only). Anything else is refused by `config.Load` and by the contract constructor.
- `CRYPTO_SANDBOX_ENABLED=false` (the default) turns the whole module off. When it is false, a service that still has `QUOTE_SIGNER_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY` or `FAUCET_PRIVATE_KEY` set refuses to start.
- Wallet rail and top-up only when the viewer has role `SANDBOX` **and** (for orders) the seller is sandbox in the projection. Otherwise `403 SANDBOX_REQUIRED`.
- The top-up QR is a Prova URL `https://<host>/sandbox/topup/<id>#<token>`, never a VietQR payload. No VND amount, no exchange rate anywhere in the module.
- Every UI surface shows the label `Demo · testnet, không có giá trị`.
- Wording about Prova's power, used verbatim in ADR, UI and docs: "Prova không có quyền chuyển tài sản trong escrow đến một địa chỉ tuỳ ý. Việc phân phối tiền bị giới hạn bởi các địa chỉ và điều kiện đã được xác định trong contract. Tuy nhiên, các role được cấp quyền vẫn có thể quyết định thời điểm và tỷ lệ release/refund trong phạm vi số dư còn lại."
- Only new dependency: `uqr` in `apps/web`. Nothing else.
- Go: wrap every error with context; layered `handler → usecase → repository → entity`; tests named `TestUsecaseName_Scenario_ExpectedResult`; usecase coverage ≥ 80 %.
- Go tests run in Docker (AppControl blocks `*.test.exe`). Use the command in `services/escrow-service/HANDOVER.md` §5, with the service directory and migration path swapped.
- New migration numbers: user-service `0021`, escrow-service `0019`–`0021`, asset-service `0015`.
- Python that edits CRLF files keeps `\r\n` (`newline=''`).
- Never log keys, top-up tokens or quote signatures.

## Review Focus

1. **The seller changes their EVM payout account after a deposit.** The contract still pays the address from the quote. Expect: payouts go to the quoted seller address; the activity row shows that address. Test: `TestChainSettle_SellerChangedAccount_ReleasesToQuotedSeller` (Task 3.5).
2. **The quote arrives after the wallet TTL, or the buyer signs after `deadline`.** Expect: the contract reverts `QuoteExpired`; the order expires normally and no money is stuck. Test: Hardhat `deposit reverts after deadline` (Task 1.1) + `TestOrder_QuoteSignedAfterExpiry_Ignored` (Task 3.3).
3. **The role is revoked while an order is open or a top-up is CREATED.** Expect: an open escrow order still settles (money is already in the contract); a CREATED top-up confirm returns `400 TOPUP_INVALID`. Test: `TestTopup_ConfirmAfterSandboxRevoked_Invalid` (Task 5.2).
4. **The same `chain.command` is delivered twice, or the relayer dies after sending.** Expect: the contract's `commandUsed` makes the resend a no-op that reports SUCCEEDED; the ledger moves once. Test: `TestRelay_CommandAlreadyUsed_ReportsSucceeded` (Task 3.5) + `TestChainSettle_DuplicateResult_AppliesOnce` (Task 3.5).
5. **The buyer's primary wallet changes between order creation and deposit.** Expect: the quote binds the old address, so a deposit from the new wallet reverts `BadQuote`; the buyer cancels and re-orders. Test: Hardhat `deposit from another wallet reverts` (Task 1.1) + the web shows the bound address (Task 4.1).

---

## P0 — ADR

### Task 0.1: ADR-054 and spec amendments

**Files:**
- Create: `docs/decisions/054-crypto-wallet-sandbox.md`
- Modify: `docs/superpowers/specs/2026-11-17-crypto-wallet-sandbox-design.md` (append §14 with A1–A5)

- [ ] **Step 1:** Write ADR-054 in the house style of ADR-011. Status Proposed. Sections: context (legal notes, the teacher's request), decisions D1–D8 = spec R1–R6 + "rail `ONCHAIN_ESCROW` via `ProvaEscrow`" + "ADR-011 D4 becomes: wallet rail only for role `SANDBOX`, plus the master switch; ADR-011 is not edited". Include the verbatim wording from Global Constraints. Consequences: escrow holds no key; three testnet keys live in blockchain-service; faucet funding is manual.
- [ ] **Step 2:** Append spec §14 "Điều chỉnh khi lập plan (18/11/2026)" listing A1–A5 from the table above.
- [ ] **Step 3: Commit** `docs(escrow-service): ADR-054 crypto wallet sandbox (Proposed)`.

**CHECKPOINT P0:** owner approves ADR-054 + amendments.

---

## P1 — Contract

### Task 1.1: `ProvaEscrow` constructor and deposit

**Files:**
- Create: `contracts/contracts/ProvaEscrow.sol`
- Create: `contracts/test/ProvaEscrow.test.js`

**Interfaces — Produces** (later tasks and Go/web ABI use exactly these):

```solidity
contract ProvaEscrow is AccessControl, EIP712, ReentrancyGuard, Pausable {   // EIP712("ProvaEscrow", "1")
  bytes32 public constant QUOTE_SIGNER_ROLE = keccak256("QUOTE_SIGNER_ROLE");
  bytes32 public constant ARBITER_ROLE      = keccak256("ARBITER_ROLE");
  // Quote(bytes32 orderRef,address buyer,address seller,uint256 amount,uint256 deadline)
  enum Status { NONE, FUNDED, CLOSED }
  struct Deal { address buyer; address seller; uint128 amount; uint128 released; uint128 refunded; uint64 fundedAt; Status status; }
  uint64 public immutable RECLAIM_DELAY;
  address public feeRecipient;
  mapping(bytes32 => Deal) public deals;
  mapping(bytes32 => bool) public commandUsed;
  constructor(address admin, address quoteSigner, address arbiter, address feeRecipient_, uint64 reclaimDelay);
  function deposit(bytes32 orderRef, address seller, uint256 amount, uint256 deadline, bytes calldata sig) external payable;
  event Deposited(bytes32 indexed orderRef, address indexed buyer, address indexed seller, uint256 amount);
  error UnsupportedChain(); error ZeroAddress(); error BadQuote(); error QuoteExpired(); error WrongValue(); error DealExists();
}
```

- [ ] **Step 1: Write failing tests** in `ProvaEscrow.test.js` (ethers v6 via hardhat-toolbox, same style as `AssetRegistry.test.js`). The fixture deploys with `reclaimDelay = 30 * 24 * 3600`, signs quotes with `quoteSigner.signTypedData`, `amount = ethers.parseEther("0.01")`, `deadline = now + 600`:
  - `deploys only on allowed chains`: the hardhat chain (31337) succeeds; the constructor reverts `ZeroAddress` for any zero argument.
  - `deposit stores the deal and emits Deposited`: `deals(ref)` = `{buyer, seller, amount, 0, 0, status 1}`.
  - `deposit reverts with a quote from a non-signer` → `BadQuote`.
  - `deposit from another wallet reverts` (signed for buyer A, sent by B) → `BadQuote`.
  - `deposit reverts after deadline` (`time.increaseTo(deadline + 1)`) → `QuoteExpired`.
  - `deposit reverts on wrong msg.value` → `WrongValue`.
  - `deposit reverts on reused orderRef` → `DealExists`.
  - `deposit reverts while paused` (OZ `EnforcedPause`).
- [ ] **Step 2: Run** `cd contracts && npx hardhat test test/ProvaEscrow.test.js`. Expected: FAIL (contract missing).
- [ ] **Step 3: Implement.** The constructor checks `block.chainid ∈ {43113, 11155111, 31337}` (else `UnsupportedChain`), rejects zero addresses, and grants `DEFAULT_ADMIN_ROLE`/`QUOTE_SIGNER_ROLE`/`ARBITER_ROLE`. `deposit`: `whenNotPaused nonReentrant`; recover with `ECDSA.recover(_hashTypedDataV4(...))` and require `hasRole(QUOTE_SIGNER_ROLE, signer)`; buyer is `msg.sender`; checks then store then emit. `amount` must fit `uint128` (else `WrongValue`).
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(smart-contract): ProvaEscrow deposit with EIP-712 quote`.

### Task 1.2: Release, refund, reclaim, pause, invariants

**Files:**
- Modify: `contracts/contracts/ProvaEscrow.sol`
- Create: `contracts/contracts/test/ReentrantSeller.sol` (test-only attacker; its `receive()` calls `release`/`reclaim` again)
- Modify: `contracts/test/ProvaEscrow.test.js`

**Interfaces — Produces:**

```solidity
function release(bytes32 orderRef, bytes32 commandId, uint256 sellerAmount, uint256 fee) external;  // ARBITER_ROLE
function refund(bytes32 orderRef, bytes32 commandId, uint256 amount) external;                      // ARBITER_ROLE
function reclaim(bytes32 orderRef) external;                                                        // buyer only
function setFeeRecipient(address) external; function pause() external; function unpause() external; // DEFAULT_ADMIN_ROLE
event Released(bytes32 indexed orderRef, bytes32 commandId, uint256 sellerAmount, uint256 fee);
event Refunded(bytes32 indexed orderRef, bytes32 commandId, uint256 amount);
event Reclaimed(bytes32 indexed orderRef, uint256 amount);
error DealNotFunded(); error CommandUsed(); error ExceedsBalance(); error ZeroAmount(); error NotBuyer(); error TooEarly(); error AlreadySettled();
```

- [ ] **Step 1: Write failing tests:**
  - `release twice pays seller and fee then closes`: `release(ref, c1, payout, fee)` then `release(ref, c2, holdback, 0)`. Balance deltas are exact; `status == 2` once `released + refunded == amount`.
  - `refund partial then release rest` → CLOSED, buyer and seller deltas exact.
  - `release beyond remaining reverts ExceedsBalance`; `refund` beyond remaining likewise; a zero total reverts `ZeroAmount`.
  - `reused commandId reverts CommandUsed` (on both release and refund).
  - `non-arbiter cannot release or refund` (`AccessControlUnauthorizedAccount`).
  - `reclaim before delay reverts TooEarly`; `reclaim after delay returns everything`; `reclaim after any release reverts AlreadySettled`; `reclaim by non-buyer reverts NotBuyer`.
  - `pause blocks deposit but not refund or reclaim`.
  - `reentrant seller cannot drain`: seller = `ReentrantSeller`; the release reverts (inner call fails `ReentrancyGuardReentrantCall`) and no balances change.
  - `admin cannot move funds`: the admin without `ARBITER_ROLE` calling release reverts.
  - `invariant: released + refunded <= amount` asserted after every money test via a helper.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** with checks-effects-interactions and `Address.sendValue`. Mark `commandUsed` before transferring. Add `// ponytail: after the first release the rest is the arbiter's call; a dead relayer strands testnet holdback (no claimHoldback: it would break ADR-006 pinning)`.
- [ ] **Step 4: Run** `npx hardhat test` (whole suite, so AssetRegistry stays green). Expected: PASS.
- [ ] **Step 5: Commit** `feat(smart-contract): ProvaEscrow release/refund/reclaim with reentrancy and access tests`.

### Task 1.3: Deploy script, Slither, ABI export

**Files:**
- Create: `contracts/scripts/deploy-escrow.js` (env `ESCROW_ADMIN`, `ESCROW_QUOTE_SIGNER`, `ESCROW_ARBITER`, `ESCROW_FEE_RECIPIENT`, `ESCROW_RECLAIM_DELAY` default 2592000; prints the address)
- Modify: `contracts/hardhat.config.cjs` (add network `sepolia`, chainId 11155111, `SEPOLIA_RPC`; add `localhost` url `http://127.0.0.1:8545`)
- Modify: `contracts/package.json` (scripts `deploy:escrow:fuji`, `deploy:escrow:sepolia`)
- Create: `services/blockchain-service/internal/contract/ProvaEscrow.abi.json` (copied from `artifacts/.../ProvaEscrow.json` `.abi`)
- Create: `apps/web/lib/provaEscrowAbi.ts` (`export const provaEscrowAbi = [...] as const`, only `deposit`, `deals`, `Deposited`)

- [ ] **Step 1:** Run `npx hardhat run scripts/deploy-escrow.js` against the in-process network. Expected: prints `ProvaEscrow deployed at 0x…`.
- [ ] **Step 2:** Slither (the image is a tool, not a project dependency): `docker run --rm -v "$(pwd -W)/contracts:/src" -w /src ghcr.io/trailofbits/eth-security-toolbox:nightly bash -c "solc-select install 0.8.28 && solc-select use 0.8.28 && slither contracts/ProvaEscrow.sol --solc-remaps @openzeppelin=node_modules/@openzeppelin --exclude-dependencies"`. Expected: no High/Medium findings. Fix, or justify each Low in the ADR appendix.
- [ ] **Step 3: Commit** `chore(smart-contract): ProvaEscrow deploy script, Slither clean, ABI export`.

**CHECKPOINT P1:** Hardhat suite output + Slither report.

---

## P2 — Role `SANDBOX`, projections, gating

### Task 2.1: user-service role and event

**Files:**
- Create: `services/user-service/migrations/0021_sandbox_role.{up,down}.sql` (insert role `SANDBOX`, name `Sandbox`, description `Dùng thử ví testnet (ADR-054)`, `is_system TRUE`; down deletes its links and the role)
- Modify: `services/user-service/internal/usecase/rbac_usecase.go`; its constructor call site in `services/user-service/main.go`
- Test: `services/user-service/internal/usecase/rbac_usecase_test.go` (or the existing integration test file for RBAC)

**Interfaces — Produces:** routing key `account.sandbox_changed`, payload `{"event_id": uuid, "account_id": uuid, "sandbox": bool, "at": RFC3339}`. `NewRBACUsecase(accounts, rbac, tx repository.TxManager)` (use whatever name the `WithinTx` owner has in `querier.go`).

- [ ] **Step 1: Failing tests:** `TestRBACUsecase_AssignSandbox_EmitsSandboxChangedTrue`, `TestRBACUsecase_RevokeSandbox_EmitsSandboxChangedFalse`, `TestRBACUsecase_AssignOtherRole_NoSandboxEvent`, `TestRBACUsecase_AssignSandbox_OutboxFails_RoleRolledBack`.
- [ ] **Step 2: Run** in Docker. Expected: FAIL.
- [ ] **Step 3: Implement.** For code `SANDBOX`, Assign/Revoke run `r.RBAC.AssignRole|RevokeRole` + `r.Outbox.Insert(ctx, "account.sandbox_changed", …)` inside `tx.WithinTx`. Other roles keep the current path. Audit uses the existing `enqueueAudit` pattern if the RBAC handler has it; otherwise the event is the audit.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(user-service): SANDBOX role with account.sandbox_changed event`.

### Task 2.2: escrow-service projection, config guard, payment-methods

**Files:**
- Create: `services/escrow-service/migrations/0019_sandbox_accounts.{up,down}.sql` (`escrow.sandbox_accounts(account_id UUID PK, sandbox BOOL NOT NULL, updated_at TIMESTAMPTZ NOT NULL)`)
- Create: `services/escrow-service/internal/usecase/sandbox_usecase.go`; `internal/repository/sandbox_accounts.go`
- Modify: `internal/config/config.go`, `internal/handler/handler.go` (`viewer`, `paymentMethods`), `main.go` (bind `account.sandbox_changed` on `queue.CatalogQueue`), `internal/usecase/events.go`
- Test: `internal/usecase/sandbox_integration_test.go`, `internal/config/config_test.go`, `internal/handler/handler_test.go`

**Interfaces — Produces:**
- `usecase.Viewer.Sandbox bool` (true when `ident.Roles` contains `SANDBOX`)
- `(*SandboxUsecase).Apply(ctx, payload []byte) error` (ignores an event older than the stored `updated_at`); `(*repository.Store).IsSandbox(ctx, accountID) (bool, error)`
- `config.Config.CryptoSandbox struct { Enabled bool; ChainID int64; EscrowContract string }` from `CRYPTO_SANDBOX_ENABLED`, `ESCROW_CHAIN_ID` (default 43113), `ESCROW_CONTRACT_ADDRESS`
- `usecase.MethodEVMEscrow = "evm_escrow"`

- [ ] **Step 1: Failing tests:** `TestConfig_SandboxMainnetChain_Refused` (43114 → error), `TestConfig_SandboxEnabledWithoutContract_Refused`, `TestSandbox_OlderEvent_Ignored`, `TestSandbox_RevokeThenGrant_Latest`, `TestHandler_PaymentMethods_NonSandbox_NoEVMEscrow`, `TestHandler_PaymentMethods_SandboxEnabled_HasEVMEscrow`, `TestHandler_PaymentMethods_SwitchOff_NoEVMEscrow`.
- [ ] **Step 2: Run** in Docker. Expected: FAIL.
- [ ] **Step 3: Implement** the projection (upsert `WHERE excluded.updated_at > sandbox_accounts.updated_at`) and the config checks (chain ∈ {43113, 11155111, 31337}; 31337 only when `APP_ENV` is development/test). `paymentMethods` lists `evm_escrow` iff `Enabled && viewer.Sandbox`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(escrow-service): sandbox projection and evm_escrow availability`.

### Task 2.3: asset-service hides sandbox sellers' assets

**Files:**
- Create: `services/asset-service/migrations/0015_sandbox_accounts.{up,down}.sql` (same table, schema of asset-service)
- Modify: `internal/queue/consumer.go` (case `account.sandbox_changed`), `internal/repository/market_repository.go` `ListListed`, the handler that builds `ListQuery` (add `ViewerSandbox bool` from roles)
- Test: `internal/repository/market_repository_integration_test.go` (or the existing market test file)

- [ ] **Step 1: Failing tests:** `TestListListed_SandboxSeller_HiddenFromRegularViewer`, `TestListListed_SandboxSeller_VisibleToSandboxViewer`, `TestConsumer_SandboxChanged_Upserts`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement:** `AND ($n OR NOT EXISTS (SELECT 1 FROM sandbox_accounts s WHERE s.account_id = a.<owner column> AND s.sandbox))`. Detail pages are not filtered (R4 is enforced at payment).
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(asset-service): hide sandbox sellers' listings from regular viewers`.

### Task 2.4: Admin toggle and web session helper

**Files:**
- Modify: `apps/web/lib/adminQuery.ts` (add `'SANDBOX'` to `EDITABLE_ROLES`, `ROLE_LABEL.SANDBOX = ['Sandbox (ví testnet)', 'Sandbox (testnet wallet)']`)
- Modify: `apps/web/lib/session.ts` (`export function isSandbox(s: Session | null): boolean`)
- Test: `apps/web/app/components/admin/UserDetailView.test.tsx`, `apps/web/lib/session.test.ts`

- [ ] **Step 1: Failing tests:** `roleChanges` adds and removes `SANDBOX`; `isSandbox` is true only with role `SANDBOX`.
- [ ] **Step 2: Run** `cd apps/web && npx vitest run lib/session.test.ts app/components/admin/UserDetailView.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): admin can grant SANDBOX; isSandbox helper`.

**CHECKPOINT P2:** integration test output; a regular account sees no `evm_escrow` and no sandbox listings.

---

## P3 — Contract rail in the backend

### Task 3.1: Extract `txsend` from the anchorer

**Files:**
- Create: `services/blockchain-service/internal/txsend/txsend.go`, `txsend_test.go`
- Modify: `services/blockchain-service/internal/anchor/anchor.go` (delegate sending)

**Interfaces — Produces:**

```go
type Client interface { /* the anchor.Client methods + BalanceAt, CallContract, EstimateGas */ }
type Receipt struct { TxHash common.Hash; BlockNumber, Confirmations uint64; Status uint64 }
func New(c Client, keyHex string, chainID *big.Int, confirmations uint64) (*Sender, error)
func (s *Sender) Address() common.Address
func (s *Sender) Send(ctx context.Context, to common.Address, value *big.Int, data []byte) (Receipt, error) // nonce lock, rpcretry 3x, waits for confirmations
func (s *Sender) Balance(ctx context.Context) (*big.Int, error)
```

- [ ] **Step 1:** Move the anchor tests that cover nonce/resync/wait into `txsend_test.go` as `TestSender_Send_ConfirmsAfterN`, `TestSender_NonceTooLow_Resyncs`, `TestSender_Reverted_ReturnsStatus0`. Keep `anchor_test.go` asserting anchor behaviour.
- [ ] **Step 2: Run** `go test ./internal/anchor/... ./internal/txsend/...` in Docker. Expected: txsend FAIL.
- [ ] **Step 3: Implement** by moving the code (not rewriting it); `Anchorer` holds a `*txsend.Sender`.
- [ ] **Step 4: Run.** Expected: PASS for both packages.
- [ ] **Step 5: Commit** `refactor(blockchain-service): extract txsend from anchorer`.

### Task 3.2: Escrow contract binding, quote signing, deal lookup

**Files:**
- Create: `services/blockchain-service/internal/contract/prova_escrow.go` (+ test, using the simulated backend like `asset_registry.go`)
- Create: `services/blockchain-service/internal/escrowchain/escrowchain.go` (+ test)
- Modify: `internal/config/config.go` (`CRYPTO_SANDBOX_ENABLED`, `ESCROW_CONTRACT_ADDRESS`, `QUOTE_SIGNER_PRIVATE_KEY`, `RELAYER_PRIVATE_KEY`, `FAUCET_PRIVATE_KEY`, same chain/switch rules as Task 2.2), `internal/queue/queue.go` (queue `blockchain-service.escrow`, bindings `escrow.quote_requested`, `payment.escrow_lookup`, `chain.command`), `main.go`

**Interfaces — Produces** (message contracts; escrow-service mirrors these structs):

```go
// escrow.quote_requested → escrow.quote_signed
type QuoteRequested struct { EventID, OrderID string; ChainID int64; OrderRef, Buyer, Seller, AmountWei string; Deadline time.Time }
type QuoteSigned    struct { EventID, OrderID string; Contract, Signature string; Deadline time.Time }
// payment.escrow_lookup → payment.escrow_funded | payment.chain_rejected
type EscrowLookup   struct { EventID, OrderID string; ChainID int64; OrderRef, Buyer, Seller, AmountWei string }
type EscrowFunded   struct { EventID, OrderID string; ChainID int64; OrderRef, Buyer, AmountWei string; Confirmations uint64; At time.Time }
func (e *Escrow) DealAt(ctx context.Context, orderRef [32]byte, confirmations uint64) (contract.Deal, error) // CallContract at head-confirmations+1
```

- [ ] **Step 1: Failing tests:** `TestQuote_SignatureRecoversToSigner_AcceptedByContract` (simulated backend: deploy `ProvaEscrow` bytecode from the artifact, sign, deposit succeeds); `TestLookup_NotFunded_NoEvent`; `TestLookup_FundedMatching_EmitsFunded`; `TestLookup_BuyerMismatch_Rejected`; `TestLookup_BelowConfirmations_NoEvent`; `TestConfig_KeysWithSwitchOff_Refused`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Sign EIP-712 with domain `{name "ProvaEscrow", version "1", chainId, verifyingContract}` via `apitypes.TypedDataAndHash`, then `wallet.SignHash`. Lookup: not funded means ack and publish nothing (the sweep retries); a mismatch publishes `payment.chain_rejected` with `reason` `escrow_mismatch`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(blockchain-service): ProvaEscrow binding, quote signer, confirmed deal lookup`.

### Task 3.3: escrow-service `evm_escrow` order creation

**Files:**
- Create: `services/escrow-service/migrations/0020_onchain_escrow.{up,down}.sql`: extend every `payment_rail` CHECK with `'ONCHAIN_ESCROW'` and the rail/currency pair `ONCHAIN_ESCROW`↔`AVAX_WEI`; `orders` gets `quote_signature TEXT`, `quote_deadline TIMESTAMPTZ`, `seller_wallet TEXT`; table `escrow.chain_dispatches(command_id UUID PK, kind TEXT CHECK (kind IN ('release','refund')), order_id UUID NOT NULL REFERENCES escrow.orders, payout_id UUID NULL, refund_id UUID NULL, status TEXT CHECK (status IN ('DISPATCHED','SUCCEEDED','FAILED')), tx_hash TEXT, reason TEXT, attempts INT NOT NULL DEFAULT 1, next_attempt_at TIMESTAMPTZ NOT NULL, created_at, updated_at)` with indexes on `order_id` and `(status, next_attempt_at)`
- Modify: `internal/entity/order.go` (`RailOnchainEscrow Rail = "ONCHAIN_ESCROW"`), `internal/usecase/order_usecase.go` (`railFor`, `newOrder`, `View`), `internal/usecase/events.go`, `internal/handler/handler.go` (error mapping), `main.go` (bind `escrow.quote_signed`)
- Create: `internal/usecase/quote_usecase.go`
- Test: `internal/usecase/onchain_escrow_integration_test.go`

**Interfaces — Produces:**
- `OrderView.Escrow *EscrowPayment` with JSON `{method:"evm_escrow", chain_id, contract, order_ref, buyer, seller, amount_wei, deadline, signature, expires_at}`. Nil until the signature has arrived.
- Errors: `ErrSandboxRequired` → 403 `SANDBOX_REQUIRED`; `ErrSellerWalletMissing` → 409 `SELLER_WALLET_MISSING`; existing `ErrWalletRequired`, `ErrRailUnavailable`.
- `(*QuoteUsecase).ApplySigned(ctx, payload []byte) error`

- [ ] **Step 1: Failing tests:** `TestOrder_EVMEscrow_NonSandboxBuyer_403`, `TestOrder_EVMEscrow_NonSandboxSeller_403`, `TestOrder_EVMEscrow_NoSellerEVMAccount_409`, `TestOrder_EVMEscrow_Created_PublishesQuoteRequested` (payload amount = `offer.price_avax_wei`, buyer = lower(primary wallet), seller = EVM payout address, deadline = `PaymentExpiresAt`), `TestOrder_QuoteSigned_ViewHasEscrowPayment`, `TestOrder_QuoteSignedAfterExpiry_Ignored`, `TestOrder_SwitchOff_RailUnavailable`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** `ChainRef` (32 random bytes, already generated for wallet orders) is the `orderRef`. `Destination` = contract address. The quote request goes into the outbox in the same transaction as the order insert.
- [ ] **Step 4: Run** the escrow suite (all existing tests stay green). Expected: PASS.
- [ ] **Step 5: Commit** `feat(escrow-service): evm_escrow orders with signed ProvaEscrow quote`.

### Task 3.4: Funding from contract state

**Files:**
- Modify: `internal/usecase/funding_usecase.go` (`ApplyEscrowFunded`), `cmd/escrow-worker/main.go` (15 s sweep), `internal/usecase/order_usecase.go` (`SubmitChainTx` also publishes a lookup for escrow orders), `main.go` (bind `payment.escrow_funded`)
- Create: `internal/usecase/escrow_sweep.go`
- Test: `internal/usecase/onchain_escrow_integration_test.go`

**Interfaces — Produces:** `(*FundingUsecase).ApplyEscrowFunded(ctx, payload []byte) error` builds `entity.IncomingPayment{Provider: "evm_escrow", TxnID: "escrow:" + hex(orderRef), Rail: RailOnchainEscrow, Amount, ChainRef: orderRef, From: buyer}` and calls the existing `Fund` path. `(*EscrowSweep).Run(ctx) (int, error)` publishes `payment.escrow_lookup` for `AWAITING_PAYMENT` escrow orders that have a quote.

- [ ] **Step 1: Failing tests:** `TestFund_EscrowFunded_ClaimWindowAndLedger`, `TestFund_EscrowFundedTwice_Duplicate`, `TestFund_EscrowFundedAfterExpiry_LatePath` (same as the existing late-payment handling), `TestSweep_OnlyAwaitingEscrowWithQuote`, `TestSubmitChainTx_EscrowOrder_PublishesLookup`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(escrow-service): fund escrow orders from confirmed contract state`.

### Task 3.5: Release and refund through the relayer

**Files:**
- Create: `services/escrow-service/internal/usecase/chain_settle_usecase.go`, `internal/repository/chain_dispatches.go`
- Modify: `internal/usecase/payout_usecase.go` (expose an internal `markRefundExecuted(ctx, tx, r, by *uuid.UUID, ref string, now)` if not already separate; admin `MarkPayoutPaid`/`MarkRefundExecuted` return `ErrChainManaged` → 409 `CHAIN_MANAGED` for `ONCHAIN_ESCROW` orders), `cmd/escrow-worker/main.go`, `main.go` (bind `chain.command_result`)
- Create: `services/blockchain-service/internal/relay/relay.go` (+ test)
- Test: `services/escrow-service/internal/usecase/chain_settle_integration_test.go`

**Interfaces — Produces:**

```go
// chain.command (escrow → blockchain) / chain.command_result (blockchain → escrow, also used by Task 5)
type ChainCommand struct { EventID, CommandID, Kind string /* release|refund|faucet_send */; ChainID int64
  OrderRef, SellerAmountWei, FeeWei, AmountWei, To string }
type ChainCommandResult struct { EventID, CommandID, Kind, Status /* SUCCEEDED|FAILED */, TxHash, Reason string; At time.Time }
func (u *ChainSettleUsecase) Dispatch(ctx context.Context) (int, error)   // worker, every 15 s
func (u *ChainSettleUsecase) ApplyResult(ctx context.Context, payload []byte) error
```

Rules:
- `command_id` = payout id or refund id. A main payout (`Payout.Kind == main`) sends `fee = order.PlatformFee`; a holdback payout sends fee 0.
- A FAILED result is retried with the executor's `backoff` up to 4 attempts, then stays FAILED and visible to admin.
- A relay that finds `commandUsed(commandId) == true` (or a `CommandUsed` revert) reports SUCCEEDED, with the tx hash empty.

- [ ] **Step 1: Failing tests:** `TestChainSettle_ScheduledPayout_DispatchesRelease`, `TestChainSettle_HoldbackPayout_FeeZero`, `TestChainSettle_RequestedRefund_DispatchesRefund`, `TestChainSettle_Succeeded_PayoutPaidWithTxRef`, `TestChainSettle_DuplicateResult_AppliesOnce`, `TestChainSettle_Failed_RetriedThenStops`, `TestChainSettle_SellerChangedAccount_ReleasesToQuotedSeller` (no address in the command; the contract decides), `TestPayout_AdminMarkPaid_EscrowOrder_409`, `TestRelay_Release_SendsAndReports`, `TestRelay_CommandAlreadyUsed_ReportsSucceeded`, `TestRelay_Revert_ReportsFailedWithReason`.
- [ ] **Step 2: Run** both services' tests. Expected: FAIL.
- [ ] **Step 3: Implement.** Dispatch inserts `chain_dispatches` and the outbox message in one transaction. ApplyResult locks the dispatch row; on SUCCEEDED it calls `payPayout` / `markRefundExecuted` with `ref = tx hash` (or `"escrow:" + command_id` when empty) and `by = nil`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(escrow-service,blockchain-service): settle ProvaEscrow payouts and refunds via relayer`.

### Task 3.6: E2E on Anvil

**Files:**
- Create: `services/asset-service/test/e2e/e2e_wallet_escrow.py` (stdlib only, like `e2e_escrow.py`)
- Modify: `services/asset-service/test/e2e/compose.e2e.yml` (sandbox env for escrow/blockchain: Anvil dev keys #5 quote signer, #6 relayer, #7 faucet; `ESCROW_CONTRACT_ADDRESS` = address printed by the deploy), `README.md` (deploy step `npx hardhat run scripts/deploy-escrow.js --network localhost` after Anvil starts)

- [ ] **Step 1:** Write checks: grant `SANDBOX` to buyer and seller via `/admin/rbac`; the seller adds an EVM payout account; create an `evm_escrow` order; wait for the quote; deposit by signing with the buyer's Anvil key through raw JSON-RPC (`eth_sendTransaction` with the unlocked Anvil account); the order reaches `CLAIM_WINDOW` **without** calling chain-submission (the browser-closed case); confirm; main release, then holdback release (`/dev/clock`); the seller's on-chain balance delta = payout + holdback; a second order → dispute → refund to the buyer; a non-sandbox buyer gets 403.
- [ ] **Step 2: Run** per README. Expected: all checks PASS, no existing E2E regresses (`e2e_escrow.py` 80/80).
- [ ] **Step 3: Commit** `test(escrow-service): E2E ProvaEscrow rail on Anvil`.

**CHECKPOINT P3:** E2E output.

---

## P4 — Web checkout and testnet prices

### Task 4.1: Checkout pays through `deposit`

**Files:**
- Modify: `apps/web/lib/orders.ts` (`EscrowPayment` type; `evm_escrow` method), `apps/web/app/components/marketplace/CheckoutPanel.tsx`
- Test: `apps/web/app/components/marketplace/CheckoutPanel.test.tsx`

- [ ] **Step 1: Failing tests:** shows `Trả bằng ví (testnet)` only when payment-methods has `evm_escrow`; shows the demo label; waits for `escrow` (quote) before enabling Pay; calls `switchChain` when the chain is wrong; calls `writeContract({abi: provaEscrowAbi, functionName:'deposit', args:[order_ref, seller, amount_wei, deadline, signature], value: amount_wei})`; user rejection shows `Bạn đã huỷ ký giao dịch`; insufficient funds shows a link to Ví của tôi → Nạp; displays the bound buyer address; posts the tx hash to chain-submission as a hint.
- [ ] **Step 2: Run** `npx vitest run app/components/marketplace/CheckoutPanel.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** with wagmi `useWriteContract`, `useSwitchChain`, `useBalance`. Keep the old `avalanche_fuji_native` branch as is.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): checkout pays ProvaEscrow deposit for sandbox accounts`.

### Task 4.2: Testnet price entered by hand, no exchange rate

**Files:**
- Modify: `apps/web/app/components/marketplace/ui.tsx` (`PriceFields`, `Price`), `apps/web/app/components/marketplace/AssetAssist.tsx`
- Delete: `apps/web/lib/rate.ts` (and `NEXT_PUBLIC_AVAX_VND_RATE` from env examples) once nothing imports it
- Test: `LicensesEditor.test.tsx`, `UploadAssetView.test.tsx`, a new `Price` test in `ui.test.tsx` if absent

- [ ] **Step 1: Failing tests:** `PriceFields` never fetches a rate; a sandbox seller sees a separate `Giá testnet (AVAX)` input with the demo label; a regular seller sees no AVAX input; `Price` shows AVAX only to sandbox viewers.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** Remove the rate suggestion (closes the ADR-011 D3 debt in HANDOVER §7).
- [ ] **Step 4: Run** `npx vitest run` (whole web suite). Expected: PASS.
- [ ] **Step 5: Commit** `fix(web): testnet price typed by seller, drop real AVAX/VND rate (ADR-011 D3)`.

**CHECKPOINT P4:** Chrome run on local stack (Next on :3000, Anvil): buy with MetaMask and with a Privy embedded wallet.

---

## P5 — Top-up through the Sandbox Bank QR

### Task 5.1: Faucet in the relayer

**Files:**
- Modify: `services/blockchain-service/internal/relay/relay.go` (kind `faucet_send`), `internal/config/config.go` (`FAUCET_MAX_RECIPIENT_WEI` default 0.5 AVAX, `FAUCET_FLOOR_WEI` default 0.2 AVAX), `main.go` (`/health` `faucet: ok|low|disabled`), metrics (`faucet_balance_wei` gauge)
- Test: `internal/relay/relay_test.go`

- [ ] **Step 1: Failing tests:** `TestRelay_Faucet_SendsAndReports`, `TestRelay_Faucet_LowBalance_FailedFaucetLow`, `TestRelay_Faucet_RecipientHasEnough_FailedBalanceEnough`, `TestRelay_Faucet_DuplicateCommand_NoSecondSend` (in-memory set of command ids already sent this process + the recipient balance check; documented `ponytail:` ceiling: a restart between send and result can resend once, bounded by the recipient cap).
- [ ] **Step 2–4:** run → implement → run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(blockchain-service): capped testnet faucet in relayer`.

### Task 5.2: `wallet_topups` in escrow-service

**Files:**
- Create: `services/escrow-service/migrations/0021_wallet_topups.{up,down}.sql`: `escrow.wallet_topups(id UUID PK, account_id UUID NOT NULL, chain_id BIGINT NOT NULL, address TEXT NOT NULL, amount_wei NUMERIC(78,0) NOT NULL CHECK (amount_wei > 0), token_hash BYTEA NOT NULL, status TEXT NOT NULL CHECK (status IN ('CREATED','CONFIRMED','SENT','FAILED','EXPIRED')), tx_hash TEXT, reason TEXT, expires_at, confirmed_at, created_at, updated_at)`; index `(account_id, created_at)`, `(status, expires_at)`
- Create: `internal/usecase/topup_usecase.go`, `internal/repository/topups.go`, `internal/handler/topup_handler.go`
- Modify: `cmd/escrow-worker/main.go` (expire sweep), the `chain.command_result` consumer (route `faucet_send` to topups), `internal/usecase/events.go` (`wallet.topup.sent`, `wallet.topup.failed` for notification-service)
- Modify: `services/api-gateway/internal/proxy/proxy.go`: `POST /wallet/topups` (auth), `GET /wallet/topups/:id` (auth), `POST /sandbox/topups/:id/confirm` (**public**, rate limit 10/min per IP)
- Test: `internal/usecase/topup_integration_test.go`, `internal/handler/topup_handler_test.go`, gateway route test

**Interfaces — Produces:**
- `POST /wallet/topups {chain_id, pack: "small"|"large"}` → `201 {id, url, amount_wei, address, expires_at}` (packs: small = 0.05, large = 0.1 AVAX, in wei)
- `POST /sandbox/topups/:id/confirm {token}` → `200 {status:"CONFIRMED", amount_wei, address_masked}`
- `GET /wallet/topups/:id` → current status (web polls)
- `TOPUP_QUOTA_PER_DAY` default 3; `TOPUP_PUBLIC_URL` (e.g. `https://provaspace.app`)

- [ ] **Step 1: Failing tests:** `TestTopup_Create_NonSandbox_403`, `TestTopup_Create_NoPrimaryWallet_400WalletRequired`, `TestTopup_Create_FourthToday_429Quota`, `TestTopup_Confirm_WrongToken_TopupInvalid`, `TestTopup_Confirm_Expired_TopupInvalid`, `TestTopup_Confirm_Twice_SecondInvalid`, `TestTopup_Confirm_ConcurrentTwice_OneCommand`, `TestTopup_ConfirmAfterSandboxRevoked_Invalid`, `TestTopup_Result_Sent_StoresTxAndEmitsNotification`, `TestTopup_Result_FaucetLow_FailedWithReason`, `TestTopup_Response_NeverContainsTokenHash`.
- [ ] **Step 2–4:** run → implement → run. The token is 16 bytes from `crypto/rand`, base64url in the URL fragment; compare SHA-256 with `subtle.ConstantTimeCompare`. Confirm is one transaction: `SELECT … FOR UPDATE`, checks, `CREATED→CONFIRMED`, outbox `chain.command{kind: faucet_send, command_id: topup id, to: address, amount_wei}`.
- [ ] **Step 5: Commit** `feat(escrow-service,api-gateway): sandbox wallet top-ups with single-use QR token`.

### Task 5.3: Web top-up dialog and Sandbox Bank page

**Files:**
- Modify: `apps/web/package.json` (`npm install uqr`)
- Create: `apps/web/app/components/wallet/TopupDialog.tsx` (+ test), `apps/web/app/sandbox/topup/[id]/page.tsx`, `apps/web/app/sandbox/topup/[id]/SandboxBankView.tsx` (+ test), `apps/web/lib/topups.ts`

- [ ] **Step 1: Failing tests:** the dialog renders an `<svg>` from `renderSVG(url)`; shows the pack amount in AVAX testnet and no `đ`/VND anywhere; polls until SENT and shows the explorer link; `Xác nhận trên máy này` opens the bank view; the bank view reads the token from `location.hash`, posts confirm, shows success or `Mã nạp không hợp lệ hoặc đã hết hạn`, and carries the demo label.
- [ ] **Step 2–4:** run `npx vitest run app/components/wallet app/sandbox` → implement → run. Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): QR top-up dialog and Sandbox Bank confirm page`.

### Task 5.4: Notification and E2E

**Files:**
- Modify: notification-service consumer and templates for `wallet.topup.sent` / `wallet.topup.failed` (same pattern as the `billing.*` notifications of ADR-048)
- Create: `services/asset-service/test/e2e/e2e_wallet_topup.py`

- [ ] **Step 1:** Failing notification test `TestConsumer_TopupSent_CreatesNotification`; run → implement → run.
- [ ] **Step 2:** E2E checks: create → confirm → SENT and the Anvil balance increased by exactly the pack; confirm again → 400; wrong token → 400; fourth top-up today → 429; drain the faucet key on Anvil, then top-up → FAILED `FAUCET_LOW`; the recipient above the cap → FAILED `BALANCE_ENOUGH`; a non-sandbox account → 403.
- [ ] **Step 3: Commit** `feat(notification-service): top-up notifications; test(e2e): wallet top-up`.

**CHECKPOINT P5:** E2E output + a phone scan on the local network.

---

## P6 — Ví của tôi

### Task 6.1: `GET /me/wallet/activity`

**Files:**
- Create: `services/escrow-service/internal/usecase/wallet_activity.go`, repository query in `internal/repository/topups.go`
- Modify: handler + gateway route (auth)
- Test: `internal/usecase/wallet_activity_integration_test.go`

**Interfaces — Produces:** `[]ActivityItem{Kind "topup"|"payment"|"release"|"refund"; ChainID int64; AmountWei string; Address string; TxHash string; Status string; OrderID *uuid.UUID; At time.Time}`, newest first, limit 50 (`ponytail:` no pagination, same as `/me/orders`). Payments come from the buyer's `ONCHAIN_ESCROW` orders; release/refund come from `chain_dispatches` of orders where the viewer is the seller or the buyer.

- [ ] **Step 1–4:** tests `TestActivity_MixesTopupsPaymentsReleases_NewestFirst`, `TestActivity_OtherAccountsHidden`, `TestActivity_NonSandbox_403` → implement → PASS.
- [ ] **Step 5: Commit** `feat(escrow-service): wallet activity feed`.

### Task 6.2: Wallet view in the profile wallet tab

**Files:**
- Create: `apps/web/app/components/wallet/SandboxWalletView.tsx` (+ test)
- Modify: `apps/web/app/components/workspace/LinkedWalletsPanel.tsx` (render `SandboxWalletView` under the list when `isSandbox(session)`)

- [ ] **Step 1–4:** tests: hidden for non-sandbox; shows the primary address, the network, `useBalance` value, `Nạp testnet` opening `TopupDialog`, activity rows with explorer links (`https://testnet.snowtrace.io/tx/<hash>`, `https://sepolia.etherscan.io/tx/<hash>`), the demo label and the verbatim power wording → implement → PASS.
- [ ] **Step 5: Commit** `feat(web): Ví của tôi for sandbox accounts`.

**CHECKPOINT P6:** Chrome walk-through: top up → buy → confirm → see release in activity.

---

## P7 — Fuji, staging, docs

### Task 7.1: Deploy, configure, seed, document

**Files:**
- Create: `docs/runbooks/wallet-sandbox-demo.md` (demo script for the teacher, faucet refill, key rotation, kill switch)
- Modify: `services/escrow-service/HANDOVER.md` (§1 third rail, §3 file map, §4 API/events, §6 traps, §7 debts incl. the holdback ceiling), `services/escrow-service/RUNBOOK.md`, `docker-compose.yml` (new env vars, all empty by default), `CLAUDE.md` + `AGENTS.md` (Blockchain section: one line on ADR-054), `Makefile` (`seed-sandbox`: grants `SANDBOX` to two given emails and creates a demo listing with a testnet price)

- [ ] **Step 1:** The owner generates three fresh testnet keys and funds the faucet + relayer. Deploy with `npm run deploy:escrow:fuji`. Record the address in the ADR and on staging (`.env` on the host only, never committed).
- [ ] **Step 2:** Build arm64 images and deploy per `docs/runbooks/deploy.md`. Expected: `/health` of blockchain-service shows `escrow: enabled, faucet: ok`.
- [ ] **Step 3:** Run `make seed-sandbox` for the teacher's and the team's accounts; walk the demo script end to end on provaspace.app.
- [ ] **Step 4:** `gosec` + `govulncheck` on the touched services, Slither again, security review of the branch diff. Fix any High/Medium.
- [ ] **Step 5:** `graphify update .`; **Commit** `docs: wallet sandbox HANDOVER, RUNBOOK, demo script, CLAUDE.md`.

**CHECKPOINT P7:** owner walks the demo script on staging; ADR-054 → Accepted.

---

## P8 (optional) — Sepolia

### Task 8.1: Second chain

- [ ] Add `sepolia` to `apps/web/lib/wagmi.ts` chains/transports; make blockchain-service hold one `Escrow` + `Sender` set per configured chain (`ESCROW_CHAINS=43113,11155111` with per-chain RPC/contract env); add an escrow-service offer column `price_eth_wei` (migration 0022) and a seller input; the top-up pack in ETH (0.01 / 0.02); re-run `e2e_wallet_escrow.py` and `e2e_wallet_topup.py` with `CHAIN=11155111` against a second Anvil started with `--chain-id 11155111`. Commit `feat: Sepolia as second sandbox chain`. **CHECKPOINT P8.**
