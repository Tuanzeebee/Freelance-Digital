---
name: audit-contract
description: Audit bảo mật smart contract bằng agent contract-auditor. Gọi bằng /audit-contract [tên contract].
disable-model-invocation: true
argument-hint: "[tên contract, để trống = tất cả]"
context: fork
agent: contract-auditor
---

Audit contract: `$ARGUMENTS` (để trống = mọi contract trong `contracts/`).

1. `slither .` trong `contracts/`, phân tích từng finding
2. Reentrancy, access control, overflow, event emission
3. Test có đủ happy path + edge case (`npx hardhat test`)
4. Gas optimization
5. Ghi report `docs/audits/YYYY-MM-DD-<contract>-audit.md`
