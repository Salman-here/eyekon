const mongoose = require('mongoose');
require('dotenv').config();

const orgName = 'credential ORG';

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  
  const org = await Organization.findOne({ name: orgName });
  
  if (!org) {
    console.log('Organization not found:', orgName);
    process.exit(1);
  }
  
  console.log('Organization:', org.name);
  console.log('Current Blockchain Sync Status:', org.blockchainSyncStatus);
  console.log('');
  
  // Temporarily set to 'pending' to use database membership
  org.blockchainSyncStatus = 'pending';
  await org.save();
  
  console.log('✅ Updated blockchain sync status to "pending"');
  console.log('');
  console.log('This will make the backend use database membership instead of blockchain.');
  console.log('You should now be able to issue credentials.');
  console.log('');
  console.log('After issuing credentials, you can set it back to "synced" if needed.');
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
