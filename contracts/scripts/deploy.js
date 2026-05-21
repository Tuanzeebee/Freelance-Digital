const { ethers } = require("hardhat");

async function main() {
  const Registry = await ethers.getContractFactory("AssetRegistry");
  const registry = await Registry.deploy();
  await registry.waitForDeployment();
  console.log("AssetRegistry deployed at:", await registry.getAddress());
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
