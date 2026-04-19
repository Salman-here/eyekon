const mongoose = require('mongoose');
require('dotenv').config();

const orgName = 'Real product';

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  
  const org = await Organization.findOne({ name: orgName });
  
  if (!org) {
    console.log('Organization not found:', orgName);
    process.exit(1);
  }
  
  console.log('Organization:', org.name);
  console.log('ID:', org._id);
  console.log('');
  console.log('Blockchain Status:');
  console.log('  blockchainSyncStatus:', org.blockchainSyncStatus || 'undefined');
  console.log('  blockchainOrgId:', org.blockchainOrgId || 'undefined');
  console.log('  blockchainRegisteredAt:', org.blockchainRegisteredAt || 'undefined');
  console.log('');
  console.log('Verification Status:');
  console.log('  isVerified:', org.isVerified);
  console.log('  kybStatus:', org.kybStatus);
  console.log('  kybVerifiedAt:', org.kybVerifiedAt || 'undefined');
  console.log('');
  
  // Check what the modal should show
  const isOrgRegistered = org.blockchainSyncStatus === 'synced' && org.blockchainOrgId;
  const isOrgPending = org.blockchainSyncStatus === 'pending';
  const isOrgNotRegistered = !org.blockchainSyncStatus || 
                             org.blockchainSyncStatus === 'not_registered' ||
                             org.blockchainSyncStatus === 'failed';
  
  console.log('Modal Status Check:');
  console.log('  isOrgRegistered:', isOrgRegistered);
  console.log('  isOrgPending:', isOrgPending);
  console.log('  isOrgNotRegistered:', isOrgNotRegistered);
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
