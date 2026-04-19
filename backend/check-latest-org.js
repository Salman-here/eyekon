require('dotenv').config();
const mongoose = require('mongoose');

async function checkLatestOrg() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    const orgsCollection = mongoose.connection.db.collection('organizations');
    const txCollection = mongoose.connection.db.collection('transactions');
    
    // Get latest organization
    const latestOrg = await orgsCollection.findOne({}, { sort: { createdAt: -1 } });
    
    console.log('=== LATEST ORGANIZATION ===\n');
    console.log('ID:', latestOrg._id.toString());
    console.log('Name:', latestOrg.name);
    console.log('Blockchain Sync Status:', latestOrg.blockchainSyncStatus);
    console.log('Blockchain Org ID:', latestOrg.blockchainOrgId);
    console.log('Created:', latestOrg.createdAt);
    console.log();
    
    // Check for transaction
    const tx = await txCollection.findOne({
      organizationId: latestOrg._id,
      type: 'organization_registration'
    });
    
    if (tx) {
      console.log('=== TRANSACTION ===\n');
      console.log('Hash:', tx.transactionHash);
      console.log('Status:', tx.status);
      console.log('Block:', tx.blockNumber);
      console.log('Created:', tx.createdAt);
    } else {
      console.log('⚠️  No transaction found for this organization');
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkLatestOrg();
