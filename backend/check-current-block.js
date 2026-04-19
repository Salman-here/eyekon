const { ethers } = require('ethers');

async function checkCurrentBlock() {
  const RPC_URL = process.env.POLYGON_RPC_URL || process.env.RPC_URL;
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  
  const currentBlock = await provider.getBlockNumber();
  console.log(`Current blockchain block: ${currentBlock}`);
  console.log(`Sync is at block: 33244506`);
  console.log(`Blocks behind: ${currentBlock - 33244506}`);
  console.log(`\nAt 10 blocks/batch with 50ms delay:`);
  console.log(`Time to catch up: ~${Math.ceil((currentBlock - 33244506) / 10) * 0.05} seconds`);
}

checkCurrentBlock().catch(console.error);
