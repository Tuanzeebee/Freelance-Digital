# Backlog: contract `EvidenceAnchor.sol`

> Ghi ngày 05/11/2026 theo quyết định Q2 của owner ([ADR-038](../decisions/038-verified-escrow-workflow.md) D10). **Chưa làm.**

**Hiện trạng:** escrow, dispute và job neo Merkle root bằng một self-transfer 0 AVAX, root nằm trong `data` (blockchain-service `internal/anchor`). Proof verify off-chain bằng `scripts/verify_proof.py`. Không có contract.

**Contract đem lại gì:** event `Anchored(root, …)` có index, tra được bằng log thay vì đọc `data` của từng tx; role `ANCHORER_ROLE` chặn ai khác neo vào "kênh" của Prova; có thể `verify` on-chain.

**Lưu ý khi làm:**
- Ba nguồn (escrow, dispute, job) dùng chung một anchor key, mỗi nguồn một chain theo đối tượng. Không áp ràng buộc `fromSeq = toSeq + 1` của plan gốc; nếu cần thì thêm trường `source` (bytes32).
- Merkle hiện tại là SHA-256 có tiền tố 0x00/0x01, nút lẻ đẩy lên, không phải sorted pairs của OpenZeppelin. `verify` on-chain phải cài đúng thuật toán này, nếu không proof cũ không verify được.
- Hardhat test: anchor hợp lệ, sai role, verify proof đúng/sai. Slither trước mainnet (CLAUDE.md bảo mật 7).
- Đổi blockchain-service từ self-transfer sang gọi contract; giữ retry 3 lần và verify receipt.
