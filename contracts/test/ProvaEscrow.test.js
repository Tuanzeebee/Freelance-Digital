const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { spawnSync } = require("node:child_process");
const path = require("node:path");

const HARDHAT_CLI = path.join(path.dirname(require.resolve("hardhat/package.json")), "internal", "cli", "cli.js");

// Project checklist (CLAUDE.md): overflow is covered by solc >=0.8 checked
// arithmetic plus the uint128 bound test; reentrancy and access control have
// their own sections below.
const DAY = 24 * 3600;
const RECLAIM_DELAY = 30 * DAY;
const AMOUNT = ethers.parseEther("1");
const FEE = ethers.parseEther("0.05");
const PAYOUT = ethers.parseEther("0.85");
const HOLDBACK = ethers.parseEther("0.1");
const FUNDED = 1n;
const CLOSED = 2n;

const cmd = (name) => ethers.id(`command:${name}`);

describe("ProvaEscrow", function () {
  async function deploy() {
    const [admin, quoteSigner, arbiter, feeRecipient, buyer, seller, stranger] = await ethers.getSigners();
    const Escrow = await ethers.getContractFactory("ProvaEscrow");
    const escrow = await Escrow.deploy(admin.address, quoteSigner.address, arbiter.address, feeRecipient.address, RECLAIM_DELAY);
    await escrow.waitForDeployment();

    const domain = {
      name: "ProvaEscrow",
      version: "1",
      chainId: (await ethers.provider.getNetwork()).chainId,
      verifyingContract: await escrow.getAddress(),
    };
    const types = {
      Quote: [
        { name: "orderRef", type: "bytes32" },
        { name: "buyer", type: "address" },
        { name: "seller", type: "address" },
        { name: "amount", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    };

    const quote = async (over = {}) => {
      const q = {
        orderRef: ethers.id("order-1"),
        buyer: buyer.address,
        seller: seller.address,
        amount: AMOUNT,
        deadline: BigInt(await time.latest()) + 600n,
        signer: quoteSigner,
        ...over,
      };
      const { signer, ...message } = q;
      q.sig = await signer.signTypedData(domain, types, message);
      return q;
    };
    const deposit = async (over = {}, from = buyer, value) => {
      const q = await quote(over);
      return { q, tx: escrow.connect(from).deposit(q.orderRef, q.seller, q.amount, q.deadline, q.sig, { value: value ?? q.amount }) };
    };
    const funded = async (over = {}) => {
      const { q, tx } = await deposit(over);
      await tx;
      return q;
    };
    const assertInvariant = async (ref) => {
      const d = await escrow.deals(ref);
      expect(d.released + d.refunded).to.be.lte(d.amount);
    };

    return { escrow, Escrow, admin, quoteSigner, arbiter, feeRecipient, buyer, seller, stranger, quote, deposit, funded, assertInvariant };
  }

  describe("deployment", function () {
    it("deploys on the local chain and grants the roles", async function () {
      const { escrow, admin, quoteSigner, arbiter, feeRecipient } = await loadFixture(deploy);
      expect(await escrow.hasRole(await escrow.DEFAULT_ADMIN_ROLE(), admin.address)).to.equal(true);
      expect(await escrow.hasRole(await escrow.QUOTE_SIGNER_ROLE(), quoteSigner.address)).to.equal(true);
      expect(await escrow.hasRole(await escrow.ARBITER_ROLE(), arbiter.address)).to.equal(true);
      expect(await escrow.feeRecipient()).to.equal(feeRecipient.address);
      expect(await escrow.RECLAIM_DELAY()).to.equal(RECLAIM_DELAY);
    });

    it("rejects zero addresses", async function () {
      const { Escrow, admin } = await loadFixture(deploy);
      const a = admin.address;
      const zero = ethers.ZeroAddress;
      for (const args of [[zero, a, a, a], [a, zero, a, a], [a, a, zero, a], [a, a, a, zero]]) {
        await expect(Escrow.deploy(...args, RECLAIM_DELAY)).to.be.revertedWithCustomError(Escrow, "ZeroAddress");
      }
    });

    // The in-process chain id is fixed at start, so each case runs the real
    // deploy script in a Hardhat process configured for that chain.
    const deployOn = (chainId) =>
      spawnSync(process.execPath, [HARDHAT_CLI, "run", "--no-compile", "scripts/deploy-escrow.js"], {
        cwd: path.join(__dirname, ".."),
        env: { ...process.env, HARDHAT_CHAIN_ID: String(chainId) },
        encoding: "utf8",
      });

    for (const chainId of [1, 43114]) {
      it(`refuses mainnet chain ${chainId}`, function () {
        this.timeout(60000);
        const run = deployOn(chainId);
        expect(run.status).to.not.equal(0);
        expect(run.stdout + run.stderr).to.include("UnsupportedChain");
      });
    }

    for (const chainId of [43113, 11155111]) {
      it(`deploys on testnet chain ${chainId}`, function () {
        this.timeout(60000);
        const run = deployOn(chainId);
        expect(run.status, run.stderr).to.equal(0);
        expect(run.stdout).to.match(/ProvaEscrow deployed at 0x[0-9a-fA-F]{40}/);
      });
    }
  });

  describe("deposit", function () {
    it("stores the deal and emits Deposited", async function () {
      const { escrow, buyer, seller, deposit } = await loadFixture(deploy);
      const { q, tx } = await deposit();
      await expect(tx).to.emit(escrow, "Deposited").withArgs(q.orderRef, buyer.address, seller.address, AMOUNT);
      const d = await escrow.deals(q.orderRef);
      expect(d.buyer).to.equal(buyer.address);
      expect(d.seller).to.equal(seller.address);
      expect(d.amount).to.equal(AMOUNT);
      expect(d.released).to.equal(0n);
      expect(d.refunded).to.equal(0n);
      expect(d.status).to.equal(FUNDED);
      expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(AMOUNT);
    });

    it("reverts with a quote from a non-signer", async function () {
      const { escrow, stranger, deposit } = await loadFixture(deploy);
      await expect((await deposit({ signer: stranger })).tx).to.be.revertedWithCustomError(escrow, "BadQuote");
    });

    it("reverts on a malformed signature", async function () {
      const { escrow, buyer, quote } = await loadFixture(deploy);
      const q = await quote();
      await expect(escrow.connect(buyer).deposit(q.orderRef, q.seller, q.amount, q.deadline, "0x1234", { value: q.amount }))
        .to.be.revertedWithCustomError(escrow, "BadQuote");
    });

    it("reverts when sent from another wallet", async function () {
      const { escrow, stranger, deposit } = await loadFixture(deploy);
      await expect((await deposit({}, stranger)).tx).to.be.revertedWithCustomError(escrow, "BadQuote");
    });

    it("reverts when the seller was changed", async function () {
      const { escrow, buyer, stranger, quote } = await loadFixture(deploy);
      const q = await quote();
      await expect(escrow.connect(buyer).deposit(q.orderRef, stranger.address, q.amount, q.deadline, q.sig, { value: q.amount }))
        .to.be.revertedWithCustomError(escrow, "BadQuote");
    });

    it("reverts after the deadline", async function () {
      const { escrow, buyer, quote } = await loadFixture(deploy);
      const q = await quote();
      await time.increaseTo(q.deadline + 1n);
      await expect(escrow.connect(buyer).deposit(q.orderRef, q.seller, q.amount, q.deadline, q.sig, { value: q.amount }))
        .to.be.revertedWithCustomError(escrow, "QuoteExpired");
    });

    it("reverts on a wrong msg.value", async function () {
      const { escrow, deposit } = await loadFixture(deploy);
      await expect((await deposit({}, undefined, AMOUNT - 1n)).tx).to.be.revertedWithCustomError(escrow, "WrongValue");
    });

    it("reverts on a zero amount and on an amount above uint128", async function () {
      const { escrow, deposit } = await loadFixture(deploy);
      await expect((await deposit({ amount: 0n })).tx).to.be.revertedWithCustomError(escrow, "WrongValue");
      await expect((await deposit({ amount: 2n ** 128n }, undefined, 0n)).tx).to.be.revertedWithCustomError(escrow, "WrongValue");
    });

    it("reverts on a reused orderRef", async function () {
      const { escrow, deposit, funded } = await loadFixture(deploy);
      await funded();
      await expect((await deposit()).tx).to.be.revertedWithCustomError(escrow, "DealExists");
    });

    it("reverts while paused", async function () {
      const { escrow, admin, deposit } = await loadFixture(deploy);
      await escrow.connect(admin).pause();
      await expect((await deposit()).tx).to.be.revertedWithCustomError(escrow, "EnforcedPause");
    });
  });

  describe("release", function () {
    it("pays seller and fee twice, then closes", async function () {
      const { escrow, arbiter, seller, feeRecipient, funded, assertInvariant } = await loadFixture(deploy);
      const q = await funded();
      await expect(escrow.connect(arbiter).release(q.orderRef, cmd("main"), PAYOUT, FEE))
        .to.changeEtherBalances([seller, feeRecipient, escrow], [PAYOUT, FEE, -(PAYOUT + FEE)]);
      expect((await escrow.deals(q.orderRef)).status).to.equal(FUNDED);
      await assertInvariant(q.orderRef);

      const hold = escrow.connect(arbiter).release(q.orderRef, cmd("hold"), HOLDBACK, 0);
      await expect(hold).to.emit(escrow, "Released").withArgs(q.orderRef, cmd("hold"), HOLDBACK, 0n);
      await expect(hold).to.changeEtherBalance(seller, HOLDBACK);
      const d = await escrow.deals(q.orderRef);
      expect(d.status).to.equal(CLOSED);
      expect(d.released).to.equal(AMOUNT);
      await assertInvariant(q.orderRef);
    });

    it("reverts beyond the remaining balance", async function () {
      const { escrow, arbiter, funded, assertInvariant } = await loadFixture(deploy);
      const q = await funded();
      await expect(escrow.connect(arbiter).release(q.orderRef, cmd("a"), AMOUNT, 1)).to.be.revertedWithCustomError(escrow, "ExceedsBalance");
      await escrow.connect(arbiter).release(q.orderRef, cmd("b"), PAYOUT, FEE);
      await expect(escrow.connect(arbiter).release(q.orderRef, cmd("c"), HOLDBACK + 1n, 0)).to.be.revertedWithCustomError(escrow, "ExceedsBalance");
      await assertInvariant(q.orderRef);
    });

    it("reverts on a zero total and on an unfunded deal", async function () {
      const { escrow, arbiter, funded } = await loadFixture(deploy);
      const q = await funded();
      await expect(escrow.connect(arbiter).release(q.orderRef, cmd("z"), 0, 0)).to.be.revertedWithCustomError(escrow, "ZeroAmount");
      await expect(escrow.connect(arbiter).release(ethers.id("nope"), cmd("n"), 1, 0)).to.be.revertedWithCustomError(escrow, "DealNotFunded");
    });

    it("reverts on a closed deal", async function () {
      const { escrow, arbiter, funded } = await loadFixture(deploy);
      const q = await funded();
      await escrow.connect(arbiter).release(q.orderRef, cmd("all"), AMOUNT, 0);
      await expect(escrow.connect(arbiter).release(q.orderRef, cmd("more"), 1, 0)).to.be.revertedWithCustomError(escrow, "DealNotFunded");
    });
  });

  describe("refund", function () {
    it("refunds part, then releases the rest and closes", async function () {
      const { escrow, arbiter, buyer, seller, funded, assertInvariant } = await loadFixture(deploy);
      const q = await funded();
      const refund = escrow.connect(arbiter).refund(q.orderRef, cmd("r"), HOLDBACK);
      await expect(refund).to.emit(escrow, "Refunded").withArgs(q.orderRef, cmd("r"), HOLDBACK);
      await expect(refund).to.changeEtherBalance(buyer, HOLDBACK);
      await expect(escrow.connect(arbiter).release(q.orderRef, cmd("s"), AMOUNT - HOLDBACK, 0))
        .to.changeEtherBalance(seller, AMOUNT - HOLDBACK);
      const d = await escrow.deals(q.orderRef);
      expect(d.status).to.equal(CLOSED);
      await assertInvariant(q.orderRef);
    });

    it("reverts beyond the remaining balance and on zero", async function () {
      const { escrow, arbiter, funded } = await loadFixture(deploy);
      const q = await funded();
      await expect(escrow.connect(arbiter).refund(q.orderRef, cmd("x"), AMOUNT + 1n)).to.be.revertedWithCustomError(escrow, "ExceedsBalance");
      await expect(escrow.connect(arbiter).refund(q.orderRef, cmd("y"), 0)).to.be.revertedWithCustomError(escrow, "ZeroAmount");
    });
  });

  describe("command ids", function () {
    it("are single use across release and refund", async function () {
      const { escrow, arbiter, funded } = await loadFixture(deploy);
      const q = await funded();
      await escrow.connect(arbiter).release(q.orderRef, cmd("once"), 1, 0);
      expect(await escrow.commandUsed(cmd("once"))).to.equal(true);
      await expect(escrow.connect(arbiter).release(q.orderRef, cmd("once"), 1, 0)).to.be.revertedWithCustomError(escrow, "CommandUsed");
      await expect(escrow.connect(arbiter).refund(q.orderRef, cmd("once"), 1)).to.be.revertedWithCustomError(escrow, "CommandUsed");
    });
  });

  describe("reclaim", function () {
    it("is blocked before the delay and pays everything after it", async function () {
      const { escrow, buyer, funded } = await loadFixture(deploy);
      const q = await funded();
      await expect(escrow.connect(buyer).reclaim(q.orderRef)).to.be.revertedWithCustomError(escrow, "TooEarly");
      await time.increase(RECLAIM_DELAY);
      const reclaim = escrow.connect(buyer).reclaim(q.orderRef);
      await expect(reclaim).to.emit(escrow, "Reclaimed").withArgs(q.orderRef, AMOUNT);
      await expect(reclaim).to.changeEtherBalance(buyer, AMOUNT);
      const d = await escrow.deals(q.orderRef);
      expect(d.status).to.equal(CLOSED);
      expect(d.refunded).to.equal(AMOUNT);
      await expect(escrow.connect(buyer).reclaim(q.orderRef)).to.be.revertedWithCustomError(escrow, "DealNotFunded");
    });

    it("is blocked after any release or refund", async function () {
      const { escrow, arbiter, buyer, funded } = await loadFixture(deploy);
      const a = await funded({ orderRef: ethers.id("a") });
      const b = await funded({ orderRef: ethers.id("b") });
      await escrow.connect(arbiter).release(a.orderRef, cmd("a"), 1, 0);
      await escrow.connect(arbiter).refund(b.orderRef, cmd("b"), 1);
      await time.increase(RECLAIM_DELAY);
      await expect(escrow.connect(buyer).reclaim(a.orderRef)).to.be.revertedWithCustomError(escrow, "AlreadySettled");
      await expect(escrow.connect(buyer).reclaim(b.orderRef)).to.be.revertedWithCustomError(escrow, "AlreadySettled");
    });

    it("is only for the buyer", async function () {
      const { escrow, stranger, seller, arbiter, funded } = await loadFixture(deploy);
      const q = await funded();
      await time.increase(RECLAIM_DELAY);
      for (const who of [stranger, seller, arbiter]) {
        await expect(escrow.connect(who).reclaim(q.orderRef)).to.be.revertedWithCustomError(escrow, "NotBuyer");
      }
    });
  });

  describe("pause", function () {
    it("blocks deposit but not release, refund or reclaim", async function () {
      const { escrow, admin, arbiter, buyer, funded, deposit } = await loadFixture(deploy);
      const a = await funded({ orderRef: ethers.id("a") });
      const b = await funded({ orderRef: ethers.id("b") });
      await escrow.connect(admin).pause();
      await expect((await deposit({ orderRef: ethers.id("c") })).tx).to.be.revertedWithCustomError(escrow, "EnforcedPause");
      await escrow.connect(arbiter).refund(a.orderRef, cmd("r"), 1);
      await escrow.connect(arbiter).release(a.orderRef, cmd("s"), 1, 0);
      await time.increase(RECLAIM_DELAY);
      await expect(escrow.connect(buyer).reclaim(b.orderRef)).to.changeEtherBalance(buyer, AMOUNT);
      await escrow.connect(admin).unpause();
      await (await deposit({ orderRef: ethers.id("d") })).tx;
    });
  });

  describe("access control", function () {
    it("only the arbiter can release or refund, and the admin cannot", async function () {
      const { escrow, admin, stranger, buyer, seller, funded } = await loadFixture(deploy);
      const q = await funded();
      for (const who of [admin, stranger, buyer, seller]) {
        await expect(escrow.connect(who).release(q.orderRef, cmd("x"), 1, 0)).to.be.revertedWithCustomError(escrow, "AccessControlUnauthorizedAccount");
        await expect(escrow.connect(who).refund(q.orderRef, cmd("x"), 1)).to.be.revertedWithCustomError(escrow, "AccessControlUnauthorizedAccount");
      }
    });

    it("only the admin can pause or change the fee recipient", async function () {
      const { escrow, admin, arbiter, stranger } = await loadFixture(deploy);
      await expect(escrow.connect(arbiter).pause()).to.be.revertedWithCustomError(escrow, "AccessControlUnauthorizedAccount");
      await expect(escrow.connect(arbiter).unpause()).to.be.revertedWithCustomError(escrow, "AccessControlUnauthorizedAccount");
      await expect(escrow.connect(arbiter).setFeeRecipient(stranger.address)).to.be.revertedWithCustomError(escrow, "AccessControlUnauthorizedAccount");
      await expect(escrow.connect(admin).setFeeRecipient(ethers.ZeroAddress)).to.be.revertedWithCustomError(escrow, "ZeroAddress");
      await expect(escrow.connect(admin).setFeeRecipient(stranger.address)).to.emit(escrow, "FeeRecipientChanged").withArgs(stranger.address);
      expect(await escrow.feeRecipient()).to.equal(stranger.address);
    });
  });

  describe("reentrancy", function () {
    async function withAttacker() {
      const f = await deploy();
      const Attacker = await ethers.getContractFactory("ReentrantSeller");
      const attacker = await Attacker.deploy(await f.escrow.getAddress());
      await attacker.waitForDeployment();
      await f.escrow.connect(f.admin).grantRole(await f.escrow.ARBITER_ROLE(), await attacker.getAddress());
      return { ...f, attacker, attackerAddress: await attacker.getAddress() };
    }

    it("a seller re-entering release cannot drain the deal", async function () {
      const { escrow, arbiter, attacker, attackerAddress, funded } = await loadFixture(withAttacker);
      const q = await funded({ seller: attackerAddress });
      await attacker.arm(q.orderRef, cmd("inner"), false);
      await expect(escrow.connect(arbiter).release(q.orderRef, cmd("outer"), 1, 0)).to.be.reverted;
      const d = await escrow.deals(q.orderRef);
      expect(d.released).to.equal(0n);
      expect(await escrow.commandUsed(cmd("outer"))).to.equal(false);
      expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(AMOUNT);
    });

    it("a buyer re-entering reclaim cannot be paid twice", async function () {
      const { escrow, attacker, attackerAddress, quote } = await loadFixture(withAttacker);
      const q = await quote({ buyer: attackerAddress });
      await attacker.depositAsBuyer(q.orderRef, q.seller, q.amount, q.deadline, q.sig, { value: q.amount });
      await attacker.arm(q.orderRef, cmd("unused"), true);
      await time.increase(RECLAIM_DELAY);
      await expect(attacker.reclaimAsBuyer(q.orderRef)).to.be.reverted;
      expect((await escrow.deals(q.orderRef)).status).to.equal(FUNDED);
      expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(AMOUNT);
    });
  });
});
