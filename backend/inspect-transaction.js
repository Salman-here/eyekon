const { ethers } = require('ethers');
require('dotenv').config();

const txHash = process.argv[2] || '0x46f0db2a4e554a6569460d11cdb9a2ed189540ea416556e523a39ee65ea73cf0';

(async () => {
  try {
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    
    console.log('Fetching transaction...\n');
    const tx = await provider.getTransaction(txHash);
    
    if (!tx) {
      console.log('Transaction not found');
      process.exit(1);
    }
    
    console.log('Transaction Details:');
    console.log('- From:', tx.from);
    console.log('- To:', tx.to);
    console.log('- Value:', ethers.formatEther(tx.value), 'MATIC');
    console.log('- Gas Limit:', tx.gasLimit.toString());
    console.log('- Gas Price:', ethers.formatUnits(tx.gasPrice, 'gwei'), 'gwei');
    console.log('- Nonce:', tx.nonce);
    console.log('- Block:', tx.blockNumber);
    
    console.log('\nFetching receipt...');
    const receipt = await provider.getTransactionReceipt(txHash);
    
    if (!receipt) {
      console.log('Receipt not found');
      process.exit(1);
    }
    
    console.log('\nReceipt:');
    console.log('- Status:', receipt.status === 1 ? 'Success ✓' : 'Failed ✗');
    console.log('- Block:', receipt.blockNumber);
    console.log('- Gas Used:', receipt.gasUsed.toString());
    console.log('- Logs:', receipt.logs.length);
    
    console.log('\nLogs:');
    receipt.logs.forEach((log, i) => {
      console.log(`\nLog ${i}:`);
      console.log('  Address:', log.address);
      console.log('  Topics:', log.topics.length);
      log.topics.forEach((topic, j) => {
        console.log(`    [${j}]:`, topic);
      });
      console.log('  Data:', log.data.substring(0, 66) + '...');
    });
    
    // Try to decode with IdentityNFT ABI
    const IdentityNFT_ABI = require('../contracts/artifacts/contracts/IdentityNFT.sol/IdentityNFT.json').abi;
    const iface = new ethers.Interface(IdentityNFT_ABI);
    
    console.log('\n\nDecoding events:');
    receipt.logs.forEach((log, i) => {
      try {
        const parsed = iface.parseLog(log);
        if (parsed) {
          console.log(`\nEvent ${i}: ${parsed.name}`);
          console.log('Args:', JSON.stringify(parsed.args, (key, value) =>
            typeof value === 'bigint' ? value.toString() : value
          , 2));
        }
      } catch (e) {
        console.log(`\nLog ${i}: Could not decode (might be from different contract)`);
      }
    });
    
    process.exit(0);
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
})();
