const mongoose = require('mongoose');
const { ethers } = require('ethers');
require('dotenv').config();

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB\n');
    
    const BlockchainSyncState = mongoose.model('BlockchainSyncState', new mongoose.Schema({}, { strict: false }), 'blockchainsyncstates');
    
    // Get current block number
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    
    console.log(`Current blockchain block: ${currentBlock}\n`);
    
    // Get contract addresses from deployments
    const deployments = require('../contracts/deployments/amoy.json');
    
    const contracts = [
      { name: 'IdentityNFT', address: deployments.contracts.IdentityNFT },
      { name: 'AccessControl', address: deployments.contracts.AccessControl },
      { name: 'CredentialRegistry', address: deployments.contracts.CredentialRegistry },
      { name: 'Timeline', address: deployments.contracts.Timeline },
      { name: 'PaymentSplitter', address: deployments.contracts.PaymentSplitter },
    ];
    
    console.log('Initializing sync states for contracts:\n');
    
    for (const contract of contracts) {
      // Check if already exists
      const existing = await BlockchainSyncState.findOne({ 
        contractAddress: contract.address.toLowerCase() 
      });
      
      if (existing) {
        console.log(`✓ ${contract.name}: Already initialized (block ${existing.lastProcessedBlock})`);
        continue;
      }
      
      // Create new sync state starting from current block
      const syncState = new BlockchainSyncState({
        contractName: contract.name,
        contractAddress: contract.address.toLowerCase(),
        lastProcessedBlock: currentBlock,
        syncStatus: 'active',
        lastSyncedAt: new Date(),
      });
      
      await syncState.save();
      console.log(`✓ ${contract.name}: Initialized at block ${currentBlock}`);
    }
    
    console.log('\n✓ Blockchain sync initialization complete!');
    console.log('\nNote: The sync will start from the current block.');
    console.log('Old transactions will not be automatically synced.');
    console.log('Use sync-all-pending-identities.js to sync existing transactions.');
    
    process.exit(0);
  } catch (err) {
    console.error('Error:', err.message);
    console.error(err.stack);
    process.exit(1);
  }
})();
