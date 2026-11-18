// Deploys ProvaEscrow (ADR-054). Testnet only: the constructor refuses any
// other chain. On a shared testnet every role address must be given; on a local
// chain the deployer fills in whatever is missing.
const hre = require("hardhat");

const LOCAL_NETWORKS = new Set(["hardhat", "localhost"]);

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  const role = (name) => {
    const value = process.env[name];
    if (value) return value;
    if (LOCAL_NETWORKS.has(hre.network.name)) return deployer.address;
    throw new Error(`${name} is required on ${hre.network.name}`);
  };
  const reclaimDelay = Number(process.env.ESCROW_RECLAIM_DELAY || 30 * 24 * 3600);

  const Escrow = await hre.ethers.getContractFactory("ProvaEscrow");
  const escrow = await Escrow.deploy(
    role("ESCROW_ADMIN"),
    role("ESCROW_QUOTE_SIGNER"),
    role("ESCROW_ARBITER"),
    role("ESCROW_FEE_RECIPIENT"),
    reclaimDelay,
  );
  await escrow.waitForDeployment();
  console.log(`ProvaEscrow deployed at ${await escrow.getAddress()}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
