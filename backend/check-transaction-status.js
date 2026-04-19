const mongoose = require('mongoose');
require('dotenv').config();

const txHash = process.argv[2] || '0x46f0db2a4e554a6569460d11cdb9a2ed189540ea416556e523a39ee65ea73cf0';

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    const Transaction = mongoose.model('Transaction', new mongoose.Schema({}, { strict: false }), 'transactions');
    
    const tx = await Transaction.findOne({ transactionHash: txHash }).lean();
    
    if (!tx) {
      console.log('Transaction not found in database');
      process.exit(1);
    }
    
    console.log('Transaction Status:');
    console.log('- Hash:', tx.transactionHash);
    console.log('- Type:', tx.type);
    console.log('- Status:', tx.status);
    console.log('- Identity ID:', tx.identityId);
    console.log('- Block Number:', tx.blockNumber);
    console.log('- Created:', tx.createdAt);
    console.log('- Updated:', tx.updatedAt);
    
    if (tx.identityId) {
      const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false }), 'identities');
      const identity = await Identity.findById(tx.identityId).lean();
      
      if (identity) {
        console.log('\nIdentity Status:');
        console.log('- Name:', identity.name);
        console.log('- Blockchain Sync Status:', identity.blockchainSyncStatus);
        console.log('- Blockchain Identity ID:', identity.blockchainIdentityId);
        console.log('- Blockchain Created At:', identity.blockchainCreatedAt);
        console.log('- Blockchain Sync Error:', identity.blockchainSyncError);
      }
    }
    
    process.exit(0);
  })
  .catch(err => {
    console.error('Error:', err.message);
    process.exit(1);
  });
