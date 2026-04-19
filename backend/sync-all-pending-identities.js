const mongoose = require('mongoose');
const { ethers } = require('ethers');
const path = require('path');
require('dotenv').config();

const IdentityNFT_ABI = require(path.join(__dirname, '../contracts/artifacts/contracts/IdentityNFT.sol/IdentityNFT.json')).abi;

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB\n');
    
    const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false }), 'identities');
    const Transaction = mongoose.model('Transaction', new mongoose.Schema({}, { strict: false }), 'transactions');
    
    // Setup provider
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const iface = new ethers.Interface(IdentityNFT_ABI);
    
    // Find all pending identities with confirmed transactions
    const pendingIdentities = await Identity.find({ blockchainSyncStatus: 'pending' });
    
    console.log(`Found ${pendingIdentities.length} pending identities\n`);
    
    let synced = 0;
    let failed = 0;
    
    for (const identity of pendingIdentities) {
      console.log(`Processing: ${identity.name} (${identity._id})`);
      
      // Find transaction
      const tx = await Transaction.findOne({ 
        identityId: identity._id,
        type: 'identity_creation',
        status: 'confirmed'
      });
      
      if (!tx) {
        console.log('  ✗ No confirmed transaction found\n');
        failed++;
        continue;
      }
      
      console.log(`  Transaction: ${tx.transactionHash}`);
      
      try {
        // Get receipt
        const receipt = await provider.getTransactionReceipt(tx.transactionHash);
        
        if (!receipt || receipt.status !== 1) {
          console.log('  ✗ Transaction failed or not found\n');
          failed++;
          continue;
        }
        
        // Find IdentityCreated event
        let blockchainIdentityId = null;
        
        for (const log of receipt.logs) {
          try {
            const parsed = iface.parseLog(log);
            if (parsed && parsed.name === 'IdentityCreated') {
              blockchainIdentityId = parsed.args[0].toString(); // First arg is identityId
              break;
            }
          } catch (e) {
            // Not this event
          }
        }
        
        if (!blockchainIdentityId) {
          console.log('  ✗ No IdentityCreated event found\n');
          failed++;
          continue;
        }
        
        console.log(`  ✓ Blockchain Identity ID: ${blockchainIdentityId}`);
        
        // Update identity
        identity.blockchainIdentityId = blockchainIdentityId;
        identity.blockchainSyncStatus = 'synced';
        identity.blockchainCreatedAt = new Date(receipt.blockNumber * 1000); // Approximate
        identity.blockchainSyncError = null;
        
        await identity.save();
        
        console.log('  ✓ Synced successfully\n');
        synced++;
        
      } catch (err) {
        console.log(`  ✗ Error: ${err.message}\n`);
        failed++;
      }
    }
    
    console.log('='.repeat(50));
    console.log(`Summary: ${synced} synced, ${failed} failed`);
    console.log('='.repeat(50));
    
    process.exit(0);
  } catch (err) {
    console.error('Fatal error:', err.message);
    console.error(err.stack);
    process.exit(1);
  }
})();
