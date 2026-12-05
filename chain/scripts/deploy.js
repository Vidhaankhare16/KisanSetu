// Deploys the KisanSetu trust layer to the running Hardhat node and writes
// addresses + ABIs to ../.data/chain.json, which the web app reads at runtime.
//   npx hardhat node            (terminal 1)
//   npm run deploy              (terminal 2)
const fs = require("fs");
const path = require("path");
const { ethers, artifacts, network } = require("hardhat");

const ROLE = { FPO: 4n, WAREHOUSE: 8n, LOGISTICS: 16n, PROCESSOR: 32n, PACKAGER: 64n, ORACLE: 128n };

async function main() {
  const [admin, fpo, warehouse, logistics, processor, packager, oracle, govOfficer] = await ethers.getSigners();

  const ledger = await (await ethers.getContractFactory("OilseedValueChain")).deploy();
  await ledger.waitForDeployment();
  await (await ledger.grantRole(fpo.address, ROLE.FPO)).wait();
  await (await ledger.grantRole(warehouse.address, ROLE.WAREHOUSE)).wait();
  await (await ledger.grantRole(logistics.address, ROLE.LOGISTICS)).wait();
  await (await ledger.grantRole(processor.address, ROLE.PROCESSOR)).wait();
  await (await ledger.grantRole(packager.address, ROLE.PACKAGER)).wait();
  await (await ledger.grantRole(oracle.address, ROLE.ORACLE)).wait();

  const credit = await (await ethers.getContractFactory("FarmerCreditNFT")).deploy();
  await credit.waitForDeployment();
  await (await credit.addMinter(fpo.address)).wait();
  await (await credit.addUpdater(fpo.address)).wait();

  const registry = await (await ethers.getContractFactory("EntitlementRegistry")).deploy();
  await registry.waitForDeployment();
  await (await registry.setApprover(govOfficer.address, true)).wait();

  const abi = async (name) => (await artifacts.readArtifact(name)).abi;
  const out = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    rpcUrl: "http://127.0.0.1:8545",
    deployedAt: new Date().toISOString(),
    deployBlock: await ethers.provider.getBlockNumber(),
    // Hardhat's standard local accounts (index into the node's unlocked signers)
    accounts: { admin: 0, fpo: 1, warehouse: 2, logistics: 3, processor: 4, packager: 5, oracle: 6, govOfficer: 7 },
    addresses: {
      admin: admin.address, fpo: fpo.address, warehouse: warehouse.address, logistics: logistics.address,
      processor: processor.address, packager: packager.address, oracle: oracle.address, govOfficer: govOfficer.address,
    },
    contracts: {
      OilseedValueChain: { address: await ledger.getAddress(), abi: await abi("OilseedValueChain") },
      FarmerCreditNFT: { address: await credit.getAddress(), abi: await abi("FarmerCreditNFT") },
      EntitlementRegistry: { address: await registry.getAddress(), abi: await abi("EntitlementRegistry") },
    },
  };
  const dir = path.join(__dirname, "..", "..", ".data");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "chain.json"), JSON.stringify(out, null, 2));
  console.log("OilseedValueChain  ", out.contracts.OilseedValueChain.address);
  console.log("FarmerCreditNFT    ", out.contracts.FarmerCreditNFT.address);
  console.log("EntitlementRegistry", out.contracts.EntitlementRegistry.address);
  console.log("wrote", path.join(dir, "chain.json"));
}

main().catch((e) => { console.error(e); process.exit(1); });
