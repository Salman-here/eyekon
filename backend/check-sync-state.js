const mongoose = require('mongoose');
require('dotenv').config();

mongoose.connect(process.env.MONGODB_URI)
  .then(async () => {
    const BlockchainSyncState = mongoose.model('BlockchainSyncState', new mongoose.Schema({}, { strict: false }), 'blockchainsyncstates');
    
    const states = await BlockchainSyncState.find().lean();
    
    console.log('Blockchain Sync States:\n');
    
    if (states.length === 0) {
      console.log('No sync states found. Blockchain sync may not have been initialized.');
    } else {
      states.forEach(state => {
        console.log(`Contract: ${state.contractName}`);
        console.log(`  Address: ${state.contractAddress}`);
        console.log(`  Last Block: ${state.lastProcessedBlock}`);
        console.log(`  Status: ${state.syncStatus}`);
        console.log(`  Updated: ${state.updatedAt}`);
        console.log('');
      });
    }
    
    process.exit(0);
  })
  .catch(err => {
    console.error('Error:', err.message);
    process.exit(1);
  });
