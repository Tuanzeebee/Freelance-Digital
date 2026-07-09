const { ethers } = require("hardhat");

async function main() {
  const [deployer] = await ethers.getSigners();
  // Admin (DEFAULT_ADMIN_ROLE + REGISTRAR_ROLE) defaults to the deployer;
  // override with ADMIN_ADDRESS for prod where the oracle key differs.
  const admin = process.env.ADMIN_ADDRESS || deployer.address;
  const Registry = await ethers.getContractFactory("AssetRegistry");
  const registry = await Registry.deploy(admin);
  await registry.waitForDeployment();
  console.log("AssetRegistry deployed at:", await registry.getAddress());
  console.log("admin/registrar:", admin);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
