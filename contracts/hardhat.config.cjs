require("@nomicfoundation/hardhat-toolbox");

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      // OpenZeppelin v5.x uses mcopy; Avalanche C-Chain supports Cancun since Etna
      evmVersion: "cancun"
    }
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    artifacts: "./artifacts",
    cache: "./cache"
  },
  // Snowtrace verification goes through Routescan's etherscan-compatible API;
  // Fuji needs no real key ("snowtrace" placeholder is accepted).
  etherscan: {
    apiKey: { avalancheFujiTestnet: process.env.SNOWTRACE_API_KEY || "snowtrace" },
    customChains: [{
      network: "avalancheFujiTestnet",
      chainId: 43113,
      urls: {
        apiURL: "https://api.routescan.io/v2/network/testnet/evm/43113/etherscan",
        browserURL: "https://testnet.snowtrace.io"
      }
    }]
  },
  sourcify: { enabled: false },
  networks: {
    // HARDHAT_CHAIN_ID lets the tests prove ProvaEscrow refuses other chains.
    hardhat: { chainId: Number(process.env.HARDHAT_CHAIN_ID || 31337) },
    localhost: { url: process.env.LOCAL_RPC || "http://127.0.0.1:8545" },
    fuji: {
      url: process.env.AVALANCHE_FUJI_RPC || "https://api.avax-test.network/ext/bc/C/rpc",
      accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [],
      chainId: 43113,
      gas: 8000000,
      gasPrice: "auto"
    },
    sepolia: {
      url: process.env.SEPOLIA_RPC || "https://ethereum-sepolia-rpc.publicnode.com",
      accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [],
      chainId: 11155111
    },
    avalanche: {
      url: process.env.AVALANCHE_MAINNET_RPC || "https://api.avax.network/ext/bc/C/rpc",
      accounts: process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [],
      chainId: 43114,
      gas: 8000000,
      gasPrice: "auto"
    }
  }
};
