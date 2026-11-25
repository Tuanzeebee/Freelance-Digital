const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

// Note on the project test checklist (CLAUDE.md): overflow is covered by
// solc >=0.8 checked arithmetic (no unchecked blocks here); reentrancy: the
// contract holds no value, register mints with _mint (no receiver callback),
// and the only external call is OpenZeppelin's onERC721Received check in
// safeTransferFrom, made after all state is written. Access control, the
// EIP-712 path and the dispute freeze on transfers are exercised below.
describe("AssetRegistry", function () {
  async function deploy() {
    const [admin, oracle, alice, bob] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("AssetRegistry");
    const registry = await Registry.deploy(admin.address);
    await registry.waitForDeployment();
    await registry.grantRole(await registry.REGISTRAR_ROLE(), oracle.address);

    const contentHash = ethers.sha256(ethers.toUtf8Bytes("bundle-1"));
    const fpRoot = ethers.id("fingerprint-root");
    const cid = "bafybeigdyrzt5example";
    const salt = ethers.id("salt-1");
    const assetIdFor = (hash, owner) =>
      ethers.keccak256(ethers.solidityPacked(["bytes32", "address"], [hash, owner]));

    const domain = {
      name: "AssetRegistry",
      version: "1",
      chainId: (await ethers.provider.getNetwork()).chainId,
      verifyingContract: await registry.getAddress(),
    };
    const types = {
      RegisterAttestation: [
        { name: "assetId", type: "bytes32" },
        { name: "owner", type: "address" },
        { name: "contentHash", type: "bytes32" },
        { name: "fingerprintRoot", type: "bytes32" },
        { name: "cidHash", type: "bytes32" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    };

    const registerAsOracle = (owner, overrides = {}) => {
      const o = { contentHash, fpRoot, cid, salt, nonce: 0, deadline: 0, sig: "0x", ...overrides };
      return registry
        .connect(oracle)
        .register(assetIdFor(o.contentHash, owner), owner, o.contentHash, o.fpRoot, o.cid, o.salt, o.nonce, o.deadline, o.sig);
    };

    return { registry, admin, oracle, alice, bob, contentHash, fpRoot, cid, salt, assetIdFor, domain, types, registerAsOracle };
  }

  const Status = { NONE: 0n, COMMITTED: 1n, ACTIVE: 2n, DISPUTED: 3n, REVOKED: 4n };

  describe("constructor", function () {
    it("rejects zero admin", async function () {
      const Registry = await ethers.getContractFactory("AssetRegistry");
      await expect(Registry.deploy(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        Registry,
        "ZeroAddress"
      );
    });

    it("grants admin + registrar to the admin", async function () {
      const { registry, admin } = await loadFixture(deploy);
      expect(await registry.hasRole(await registry.DEFAULT_ADMIN_ROLE(), admin.address)).to.be.true;
      expect(await registry.hasRole(await registry.REGISTRAR_ROLE(), admin.address)).to.be.true;
    });
  });

  describe("commit (Pha 0)", function () {
    it("stores the priority timestamp and emits", async function () {
      const { registry, alice } = await loadFixture(deploy);
      const commitHash = ethers.id("commit-1");
      const tx = await registry.connect(alice).commit(commitHash);
      const at = (await tx.getBlock()).timestamp;
      await expect(tx).to.emit(registry, "AssetCommitted").withArgs(commitHash, at);
      expect(await registry.commitTimestamp(commitHash)).to.equal(at);
    });

    it("rejects re-commit so a timestamp cannot be reset", async function () {
      const { registry, alice, bob } = await loadFixture(deploy);
      const commitHash = ethers.id("commit-1");
      await registry.connect(alice).commit(commitHash);
      await expect(registry.connect(bob).commit(commitHash)).to.be.revertedWithCustomError(
        registry,
        "CommitAlreadyExists"
      );
    });
  });

  describe("register — registrar path (Pha 2)", function () {
    it("activates the asset and emits", async function () {
      const { registry, alice, contentHash, fpRoot, cid, assetIdFor, registerAsOracle } =
        await loadFixture(deploy);
      const assetId = assetIdFor(contentHash, alice.address);

      await expect(registerAsOracle(alice.address))
        .to.emit(registry, "AssetRegistered")
        .withArgs(assetId, alice.address, contentHash, cid);

      const a = await registry.getAsset(assetId);
      expect(a.owner).to.equal(alice.address);
      expect(a.contentHash).to.equal(contentHash);
      expect(a.fingerprintRoot).to.equal(fpRoot);
      expect(a.cid).to.equal(cid);
      expect(a.status).to.equal(Status.ACTIVE);
      expect(a.committedAt).to.equal(0n); // no prior commit
      expect(a.registeredAt).to.be.greaterThan(0n);
    });

    it("preserves the commit timestamp on reveal and consumes the commitment", async function () {
      const { registry, alice, contentHash, salt, assetIdFor, registerAsOracle } =
        await loadFixture(deploy);
      const commitHash = ethers.keccak256(
        ethers.solidityPacked(["bytes32", "address", "bytes32"], [contentHash, alice.address, salt])
      );
      const commitTx = await registry.connect(alice).commit(commitHash);
      const committedAt = (await commitTx.getBlock()).timestamp;
      await time.increase(3600);

      await registerAsOracle(alice.address);
      const a = await registry.getAsset(assetIdFor(contentHash, alice.address));
      expect(a.committedAt).to.equal(committedAt);
      expect(a.registeredAt).to.be.greaterThan(a.committedAt);
      expect(await registry.commitTimestamp(commitHash)).to.equal(0n);
    });

    it("rejects zero owner", async function () {
      const { registry, registerAsOracle } = await loadFixture(deploy);
      await expect(registerAsOracle(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        registry,
        "ZeroAddress"
      );
    });

    it("rejects an assetId that does not bind contentHash+owner", async function () {
      const { registry, oracle, alice, contentHash, fpRoot, cid, salt } = await loadFixture(deploy);
      await expect(
        registry
          .connect(oracle)
          .register(ethers.id("wrong"), alice.address, contentHash, fpRoot, cid, salt, 0, 0, "0x")
      ).to.be.revertedWithCustomError(registry, "InvalidAssetId");
    });

    it("rejects duplicate assetId", async function () {
      const { registry, alice, registerAsOracle } = await loadFixture(deploy);
      await registerAsOracle(alice.address);
      await expect(registerAsOracle(alice.address)).to.be.revertedWithCustomError(
        registry,
        "AssetAlreadyExists"
      );
    });

    it("rejects the same contentHash under a different owner", async function () {
      const { registry, alice, bob, registerAsOracle } = await loadFixture(deploy);
      await registerAsOracle(alice.address);
      await expect(registerAsOracle(bob.address)).to.be.revertedWithCustomError(
        registry,
        "AssetAlreadyExists"
      );
    });
  });

  describe("register — EIP-712 attestation path", function () {
    async function signedArgs(f, signer, overrides = {}) {
      const deadline = overrides.deadline ?? (await time.latest()) + 3600;
      const value = {
        assetId: f.assetIdFor(f.contentHash, f.alice.address),
        owner: f.alice.address,
        contentHash: f.contentHash,
        fingerprintRoot: f.fpRoot,
        cidHash: ethers.keccak256(ethers.toUtf8Bytes(f.cid)),
        nonce: 7,
        deadline,
      };
      const sig = await signer.signTypedData(f.domain, f.types, value);
      return [value.assetId, value.owner, value.contentHash, value.fingerprintRoot, f.cid, f.salt, value.nonce, deadline, sig];
    }

    it("lets the owner register with an oracle-signed attestation", async function () {
      const f = await loadFixture(deploy);
      const args = await signedArgs(f, f.oracle);
      await expect(f.registry.connect(f.alice).register(...args)).to.emit(
        f.registry,
        "AssetRegistered"
      );
      const a = await f.registry.getAsset(f.assetIdFor(f.contentHash, f.alice.address));
      expect(a.status).to.equal(Status.ACTIVE);
    });

    it("rejects an expired attestation", async function () {
      const f = await loadFixture(deploy);
      const args = await signedArgs(f, f.oracle, { deadline: (await time.latest()) - 1 });
      await expect(f.registry.connect(f.alice).register(...args)).to.be.revertedWithCustomError(
        f.registry,
        "AttestationExpired"
      );
    });

    it("rejects an attestation signed by a non-registrar", async function () {
      const f = await loadFixture(deploy);
      const args = await signedArgs(f, f.bob); // bob has no REGISTRAR_ROLE
      await expect(f.registry.connect(f.alice).register(...args)).to.be.revertedWithCustomError(
        f.registry,
        "InvalidAttestation"
      );
    });

    it("rejects when the carried params differ from the signed ones", async function () {
      const f = await loadFixture(deploy);
      const args = await signedArgs(f, f.oracle);
      args[3] = ethers.id("tampered-fingerprint-root");
      await expect(f.registry.connect(f.alice).register(...args)).to.be.revertedWithCustomError(
        f.registry,
        "InvalidAttestation"
      );
    });

    it("replay of a used attestation fails on asset uniqueness", async function () {
      const f = await loadFixture(deploy);
      const args = await signedArgs(f, f.oracle);
      await f.registry.connect(f.alice).register(...args);
      await expect(f.registry.connect(f.bob).register(...args)).to.be.revertedWithCustomError(
        f.registry,
        "AssetAlreadyExists"
      );
    });
  });

  // ADR-063 D5: the registry is itself an ERC-721; tokenId = uint256(assetId).
  describe("ERC-721 token", function () {
    async function minted() {
      const f = await loadFixture(deploy);
      await f.registerAsOracle(f.alice.address);
      const assetId = f.assetIdFor(f.contentHash, f.alice.address);
      return { ...f, assetId, tokenId: BigInt(assetId) };
    }

    it("has the Prova name and symbol", async function () {
      const { registry } = await loadFixture(deploy);
      expect(await registry.name()).to.equal("Prova Asset");
      expect(await registry.symbol()).to.equal("PROVA");
    });

    it("register mints the token to the owner", async function () {
      const { registry, oracle, alice, contentHash, assetIdFor, registerAsOracle } = await loadFixture(deploy);
      const tokenId = BigInt(assetIdFor(contentHash, alice.address));
      await expect(registerAsOracle(alice.address))
        .to.emit(registry, "Transfer")
        .withArgs(ethers.ZeroAddress, alice.address, tokenId);
      expect(await registry.ownerOf(tokenId)).to.equal(alice.address);
      expect(await registry.balanceOf(alice.address)).to.equal(1n);
      expect(await registry.balanceOf(oracle.address)).to.equal(0n);
    });

    it("transferFrom moves ownership and verifyOwnership follows", async function () {
      const { registry, alice, bob, contentHash, assetId, tokenId } = await minted();
      await expect(registry.connect(alice).transferFrom(alice.address, bob.address, tokenId))
        .to.emit(registry, "AssetTransferred")
        .withArgs(assetId, alice.address, bob.address);
      expect(await registry.ownerOf(tokenId)).to.equal(bob.address);
      expect((await registry.getAsset(assetId)).owner).to.equal(bob.address);
      const [owner] = await registry.verifyOwnership(assetId, contentHash);
      expect(owner).to.equal(bob.address);
    });

    it("safeTransferFrom works to an EOA", async function () {
      const { registry, alice, bob, tokenId } = await minted();
      await registry.connect(alice)["safeTransferFrom(address,address,uint256)"](alice.address, bob.address, tokenId);
      expect(await registry.ownerOf(tokenId)).to.equal(bob.address);
    });

    it("an approved operator can transfer, a stranger cannot", async function () {
      const { registry, admin, alice, bob, tokenId } = await minted();
      await expect(registry.connect(bob).transferFrom(alice.address, bob.address, tokenId))
        .to.be.revertedWithCustomError(registry, "ERC721InsufficientApproval");
      await registry.connect(alice).approve(bob.address, tokenId);
      await registry.connect(bob).transferFrom(alice.address, admin.address, tokenId);
      expect(await registry.ownerOf(tokenId)).to.equal(admin.address);
    });

    it("rejects the zero recipient and unknown tokens", async function () {
      const { registry, alice, tokenId } = await minted();
      await expect(registry.connect(alice).transferFrom(alice.address, ethers.ZeroAddress, tokenId))
        .to.be.revertedWithCustomError(registry, "ERC721InvalidReceiver");
      await expect(registry.ownerOf(BigInt(ethers.id("nope"))))
        .to.be.revertedWithCustomError(registry, "ERC721NonexistentToken");
    });

    it("freezes the token while disputed, thaws on ACTIVE, stays frozen when REVOKED", async function () {
      const { registry, oracle, alice, bob, assetId, tokenId } = await minted();
      await registry.connect(oracle).flagDispute(assetId);
      await expect(registry.connect(alice).transferFrom(alice.address, bob.address, tokenId))
        .to.be.revertedWithCustomError(registry, "InvalidStatus");
      await registry.connect(oracle).resolveDispute(assetId, Status.ACTIVE);
      await registry.connect(alice).transferFrom(alice.address, bob.address, tokenId);
      expect(await registry.ownerOf(tokenId)).to.equal(bob.address);

      await registry.connect(oracle).flagDispute(assetId);
      await registry.connect(oracle).resolveDispute(assetId, Status.REVOKED);
      await expect(registry.connect(bob).transferFrom(bob.address, alice.address, tokenId))
        .to.be.revertedWithCustomError(registry, "InvalidStatus");
    });

    it("supports ERC-721 and AccessControl interfaces", async function () {
      const { registry } = await loadFixture(deploy);
      expect(await registry.supportsInterface("0x80ac58cd")).to.be.true; // ERC-721
      expect(await registry.supportsInterface("0x7965db0b")).to.be.true; // AccessControl
      expect(await registry.supportsInterface("0xffffffff")).to.be.false;
    });

    it("has no custom transfer(bytes32,address) left", async function () {
      const { registry } = await loadFixture(deploy);
      expect(registry.interface.getFunction("transfer(bytes32,address)")).to.equal(null);
    });
  });

  describe("dispute lifecycle", function () {
    async function activeAsset() {
      const f = await loadFixture(deploy);
      await f.registerAsOracle(f.alice.address);
      return { ...f, assetId: f.assetIdFor(f.contentHash, f.alice.address) };
    }

    it("flagDispute: registrar only, ACTIVE only", async function () {
      const { registry, oracle, alice, assetId } = await activeAsset();
      await expect(registry.connect(alice).flagDispute(assetId)).to.be.revertedWithCustomError(
        registry,
        "AccessControlUnauthorizedAccount"
      );
      await expect(
        registry.connect(oracle).flagDispute(ethers.id("nope"))
      ).to.be.revertedWithCustomError(registry, "AssetNotFound");

      await expect(registry.connect(oracle).flagDispute(assetId))
        .to.emit(registry, "AssetStatusChanged")
        .withArgs(assetId, Status.DISPUTED);
      await expect(registry.connect(oracle).flagDispute(assetId)).to.be.revertedWithCustomError(
        registry,
        "InvalidStatus"
      );
    });

    it("resolveDispute: DISPUTED -> ACTIVE or REVOKED only", async function () {
      const { registry, oracle, alice, assetId } = await activeAsset();

      // not disputed yet
      await expect(
        registry.connect(oracle).resolveDispute(assetId, Status.REVOKED)
      ).to.be.revertedWithCustomError(registry, "InvalidStatus");

      await registry.connect(oracle).flagDispute(assetId);

      await expect(registry.connect(alice).resolveDispute(assetId, Status.ACTIVE))
        .to.be.revertedWithCustomError(registry, "AccessControlUnauthorizedAccount");
      await expect(
        registry.connect(oracle).resolveDispute(ethers.id("nope"), Status.ACTIVE)
      ).to.be.revertedWithCustomError(registry, "AssetNotFound");
      await expect(
        registry.connect(oracle).resolveDispute(assetId, Status.DISPUTED)
      ).to.be.revertedWithCustomError(registry, "InvalidStatus");

      await expect(registry.connect(oracle).resolveDispute(assetId, Status.ACTIVE))
        .to.emit(registry, "AssetStatusChanged")
        .withArgs(assetId, Status.ACTIVE);

      await registry.connect(oracle).flagDispute(assetId);
      await expect(registry.connect(oracle).resolveDispute(assetId, Status.REVOKED))
        .to.emit(registry, "AssetStatusChanged")
        .withArgs(assetId, Status.REVOKED);
      expect((await registry.getAsset(assetId)).status).to.equal(Status.REVOKED);
    });
  });

  describe("verifyOwnership", function () {
    it("proves ACTIVE and DISPUTED assets, prefers the commit timestamp", async function () {
      const { registry, oracle, alice, contentHash, salt, assetIdFor, registerAsOracle } =
        await loadFixture(deploy);
      const commitHash = ethers.keccak256(
        ethers.solidityPacked(["bytes32", "address", "bytes32"], [contentHash, alice.address, salt])
      );
      const commitTx = await registry.connect(alice).commit(commitHash);
      const committedAt = (await commitTx.getBlock()).timestamp;
      await registerAsOracle(alice.address);
      const assetId = assetIdFor(contentHash, alice.address);

      let [owner, since] = await registry.verifyOwnership(assetId, contentHash);
      expect(owner).to.equal(alice.address);
      expect(since).to.equal(committedAt);

      await registry.connect(oracle).flagDispute(assetId);
      [owner] = await registry.verifyOwnership(assetId, contentHash);
      expect(owner).to.equal(alice.address); // ownership persists during dispute
    });

    it("falls back to registeredAt when no commit exists", async function () {
      const { registry, alice, contentHash, assetIdFor, registerAsOracle } =
        await loadFixture(deploy);
      await registerAsOracle(alice.address);
      const assetId = assetIdFor(contentHash, alice.address);
      const [, since] = await registry.verifyOwnership(assetId, contentHash);
      expect(since).to.equal((await registry.getAsset(assetId)).registeredAt);
    });

    it("returns zeroes for unknown, mismatched, or revoked assets", async function () {
      const { registry, oracle, alice, contentHash, assetIdFor, registerAsOracle } =
        await loadFixture(deploy);
      await registerAsOracle(alice.address);
      const assetId = assetIdFor(contentHash, alice.address);

      let [owner, since] = await registry.verifyOwnership(ethers.id("nope"), contentHash);
      expect(owner).to.equal(ethers.ZeroAddress);
      expect(since).to.equal(0n);

      [owner] = await registry.verifyOwnership(assetId, ethers.id("other-content"));
      expect(owner).to.equal(ethers.ZeroAddress);

      await registry.connect(oracle).flagDispute(assetId);
      await registry.connect(oracle).resolveDispute(assetId, Status.REVOKED);
      [owner] = await registry.verifyOwnership(assetId, contentHash);
      expect(owner).to.equal(ethers.ZeroAddress);
    });
  });
});
