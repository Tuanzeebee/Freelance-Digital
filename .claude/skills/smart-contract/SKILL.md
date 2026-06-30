# SKILL: Smart Contract Development

## Khi nào dùng skill này?
- Viết hoặc sửa file `.sol` trong `contracts/`
- Deploy smart contract lên testnet
- Viết test cho smart contract
- Audit security smart contract

---

## Stack & Version
- Solidity: ^0.8.20
- Framework: Hardhat 2.x
- Libraries: OpenZeppelin 5.x
- Audit: Slither
- Network: Avalanche Fuji (testnet), Avalanche Mainnet

---

## Coding Standards

### Thứ tự khai báo trong contract (CHUẨN)
```solidity
// 1. License + Pragma
// 2. Imports
// 3. Interfaces
// 4. Libraries
// 5. Contract declaration
//    5.1 Type declarations (enum, struct)
//    5.2 State variables (constants → immutable → storage)
//    5.3 Events
//    5.4 Errors (custom errors, gas hiệu quả hơn revert string)
//    5.5 Modifiers
//    5.6 Constructor
//    5.7 External functions
//    5.8 Public functions
//    5.9 Internal functions
//    5.10 Private functions
//    5.11 View/Pure functions
```

### Custom Errors (LUÔN dùng thay revert string)
```solidity
// ✅ Đúng — tiết kiệm gas
error InsufficientStake(uint256 provided, uint256 required);
error AssetAlreadyRegistered(bytes32 fileHash);
error AccountBanned(address account);

// ❌ Sai — tốn gas
require(msg.value >= MIN_STAKE, "Insufficient stake amount");
```

### Events — LUÔN indexed cho searchable fields
```solidity
event AssetRegistered(
    uint256 indexed tokenId,   // ← indexed để filter
    address indexed seller,    // ← indexed để filter
    bytes32 fileHash,
    uint256 price
);
```

### Reentrancy Pattern
```solidity
// LUÔN: Check → Effects → Interactions
function withdraw() external nonReentrant {
    uint256 amount = balances[msg.sender]; // Check
    balances[msg.sender] = 0;              // Effects (state trước)
    payable(msg.sender).transfer(amount);  // Interactions (transfer sau)
}
```

---

## Security Checklist (PHẢI check trước khi deploy)

- [ ] Reentrancy: dùng `ReentrancyGuard` hoặc CEI pattern
- [ ] Access control: `onlyOwner` / `onlyRole` đúng chỗ
- [ ] Integer overflow: Solidity 0.8+ tự check, nhưng vẫn verify
- [ ] Front-running: commit-reveal scheme nếu cần
- [ ] Gas limit: tránh unbounded loops
- [ ] Slither audit: `npx slither contracts/ --exclude-informational`
- [ ] Không hardcode địa chỉ contract (dùng constructor parameter)

---

## Test Template (PHẢI có đủ)

```javascript
describe("ContractName", () => {
  // Happy path
  it("✅ [function] succeeds when [condition]", async () => {});

  // Revert cases
  it("❌ [function] reverts when [bad condition]", async () => {
    await expect(contract.fn()).to.be.revertedWithCustomError(
      contract, "ErrorName"
    );
  });

  // Event emission
  it("✅ emits [EventName] with correct args", async () => {
    await expect(contract.fn())
      .to.emit(contract, "EventName")
      .withArgs(arg1, arg2);
  });

  // State changes
  it("✅ updates state correctly after [action]", async () => {});
});
```

---

## Deploy Checklist

```bash
# 1. Compile
npx hardhat compile

# 2. Test (100% pass)
npx hardhat test --config hardhat.config.cjs

# 3. Audit
npx slither contracts/ --exclude-informational

# 4. Deploy testnet
npx hardhat run scripts/deploy.cjs --network fuji

# 5. Verify trên Snowtrace
npx hardhat verify --network fuji CONTRACT_ADDRESS

# 6. Lưu địa chỉ vào .env và CLAUDE.md
```

---

## Gas Optimization Tips

- Dùng `uint256` thay vì `uint8`, `uint16` (EVM word = 32 bytes)
- Pack struct variables cùng type gần nhau
- Dùng `calldata` thay `memory` cho read-only params
- Dùng `custom error` thay `revert string`
- Cache `storage` vào `memory` trong loops
- Dùng `unchecked` khi chắc chắn không overflow

---

## References
- `/contracts/contracts/AssetRegistry.sol` — Contract chính
- `/contracts/test/AssetRegistry.test.cjs` — Test suite
- OpenZeppelin docs: https://docs.openzeppelin.com/contracts/5.x
- Avalanche Fuji faucet: https://faucet.avax-test.network
