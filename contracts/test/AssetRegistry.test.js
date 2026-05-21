const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("AssetRegistry", function () {
  it("registers and transfers an asset", async function () {
    const [owner, other] = await ethers.getSigners();
    const Registry = await ethers.getContractFactory("AssetRegistry");
    const registry = await Registry.deploy();
    await registry.waitForDeployment();

    const id = ethers.id("asset-1");
    const cid = "bafy...";
    const fp = ethers.id("fingerprint");

    await expect(registry.register(id, cid, fp))
      .to.emit(registry, "AssetRegistered")
      .withArgs(id, owner.address, cid);

    await expect(registry.transfer(id, other.address))
      .to.emit(registry, "AssetTransferred")
      .withArgs(id, owner.address, other.address);
  });
});
