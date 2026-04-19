const mongoose = require('mongoose');

async function checkStatus() {
  try {
    await mongoose.connect('mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon');
    
    console.log('========================================');
    console.log('Identity and Blockchain Sync Status');
    console.log('========================================\n');
    
    // Check identity status
    const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false }), 'identities');
    const identity = await Identity.findById('6976ae3cf22fa473b0fd3c9f');
    
    if (identity) {
      console.log('Identity Status:');
      console.log('  ID:', identity._id.toString());
      console.log('  Name:', identity.name);
      console.log('  IPFS Hash:', identity.ipfsHash);
      console.log('  Blockchain Identity ID:', identity.blockchainIdentityId || 'NOT SET');
      console.log('  Blockchain Sync Status:', identity.blockchainSyncStatus);
      console.log('  Blockchain Created At:', identity.blockchainCreatedAt || 'NOT SET');
      console.log('');
    } else {
      console.log('❌ Identity not found\n');
    }
    
    // Check blockchain sync status
    const BlockchainSync = mongoose.model('BlockchainSync', new mongoose.Schema({}, { strict: false }), 'blockchainsyncs');
    const syncStatus = await BlockchainSync.find({});
    
    console.log('Blockchain Sync Status:');
    for (const sync of syncStatus) {
      console.log(`  ${sync.contractType}:`);
      console.log(`    Last Synced Block: ${sync.lastSyncedBlock}`);
      console.log(`    Status: ${sync.status}`);
      console.log(`    Total Events: ${sync.totalEventsSynced}`);
      console.log('');
    }
    
    // Calculate gap for IdentityNFT
    const identitySync = syncStatus.find(s => s.contractType === 'IdentityNFT');
    if (identitySync) {
      const targetBlock = 32875072;
      const currentBlock = identitySync.lastSyncedBlock;
      const gap = targetBlock - currentBlock;
      
      console.log('Identity Creation Event:');
      console.log('  Target Block:', targetBlock);
      console.log('  Current Sync Block:', currentBlock);
      console.log('  Gap:', gap, 'blocks');
      console.log('');
      
      if (gap > 0) {
        console.log('⏳ Event NOT processed yet - sync hasn\'t reached target block');
        console.log(`   Estimated time: ~${Math.ceil(gap / 1000)} minutes (at 1000 blocks/min)`);
      } else {
        console.log('✅ Sync has passed target block - event should have been processed');
      }
    }
    
    console.log('\n========================================');
    
  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    await mongoose.disconnect();
  }
}

checkStatus();
