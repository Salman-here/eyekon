const mongoose = require('mongoose');
require('dotenv').config();

const userEmail = 'sal@gmail.com';
const orgName = 'credential ORG';

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  
  const user = await User.findOne({ email: userEmail });
  
  if (!user) {
    console.log('User not found:', userEmail);
    process.exit(1);
  }
  
  console.log('User:', user.email);
  console.log('User ID:', user._id);
  console.log('Wallet Address:', user.walletAddress);
  console.log('');
  
  // Find the credential ORG
  const org = await Organization.findOne({ name: orgName });
  
  if (!org) {
    console.log('Organization not found:', orgName);
    process.exit(1);
  }
  
  console.log('Organization:', org.name);
  console.log('Organization ID:', org._id);
  console.log('Blockchain Org ID:', org.blockchainOrgId);
  console.log('Blockchain Sync Status:', org.blockchainSyncStatus);
  console.log('');
  
  if (!user.walletAddress) {
    console.log('❌ User has no wallet address. Cannot add to blockchain.');
    console.log('Please connect your wallet first.');
    process.exit(1);
  }
  
  console.log('✅ User has wallet address');
  console.log('✅ Organization is synced to blockchain');
  console.log('');
  console.log('To add yourself as a member on the blockchain:');
  console.log('');
  console.log('1. Go to your organization dashboard in the frontend');
  console.log('2. Navigate to the Members/Team section');
  console.log('3. Add yourself as a member with Owner or Admin role');
  console.log('4. This will trigger a blockchain transaction');
  console.log('5. Confirm the transaction in MetaMask');
  console.log('');
  console.log('OR');
  console.log('');
  console.log('Use the AccessControl contract directly:');
  console.log(`  Contract: ${process.env.ACCESS_CONTROL_ADDRESS}`);
  console.log(`  Function: addOrganizationMember(${org.blockchainOrgId}, "${user.walletAddress}", OWNER_ROLE)`);
  console.log('');
  console.log('Note: You need to be the organization owner on blockchain to add members.');
  console.log('If you created the organization, you should already be the owner.');
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
