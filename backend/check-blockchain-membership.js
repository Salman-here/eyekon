const mongoose = require('mongoose');
const { ethers } = require('ethers');
require('dotenv').config();

const userEmail = 'sal@gmail.com';
const orgName = 'credential ORG';

// AccessControl ABI (just the functions we need)
const ACCESS_CONTROL_ABI = [
  'function getMemberRole(uint256 orgId, address member) view returns (bytes32)',
  'function OWNER_ROLE() view returns (bytes32)',
  'function ADMIN_ROLE() view returns (bytes32)',
  'function MEMBER_ROLE() view returns (bytes32)',
];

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
  console.log('Verified:', org.isVerified);
  console.log('');
  
  if (!org.blockchainOrgId || org.blockchainSyncStatus !== 'synced') {
    console.log('⚠️  Organization is not synced to blockchain yet');
    console.log('The database membership should work for now.');
    process.exit(0);
  }
  
  if (!user.walletAddress) {
    console.log('⚠️  User has no wallet address');
    console.log('Cannot check blockchain membership without a wallet.');
    process.exit(0);
  }
  
  // Check blockchain membership
  console.log('Checking blockchain membership...');
  
  const provider = new ethers.JsonRpcProvider(process.env.ALCHEMY_RPC_URL);
  const contract = new ethers.Contract(
    process.env.ACCESS_CONTROL_ADDRESS,
    ACCESS_CONTROL_ABI,
    provider
  );
  
  try {
    const role = await contract.getMemberRole(org.blockchainOrgId, user.walletAddress);
    const ownerRole = await contract.OWNER_ROLE();
    const adminRole = await contract.ADMIN_ROLE();
    const memberRole = await contract.MEMBER_ROLE();
    
    console.log('Blockchain Role:', role);
    console.log('');
    console.log('Role Comparison:');
    console.log('  OWNER_ROLE:', ownerRole);
    console.log('  ADMIN_ROLE:', adminRole);
    console.log('  MEMBER_ROLE:', memberRole);
    console.log('');
    
    if (role === ethers.ZeroHash) {
      console.log('❌ User is NOT a member on blockchain');
      console.log('');
      console.log('This is why you\'re getting the 403 error!');
      console.log('You need to be added as a member on the blockchain.');
    } else if (role === ownerRole) {
      console.log('✅ User is an OWNER on blockchain');
    } else if (role === adminRole) {
      console.log('✅ User is an ADMIN on blockchain');
    } else if (role === memberRole) {
      console.log('⚠️  User is a MEMBER on blockchain (not owner/admin)');
      console.log('You need owner or admin role to issue credentials.');
    } else {
      console.log('⚠️  User has unknown role:', role);
    }
  } catch (error) {
    console.error('Error checking blockchain:', error.message);
  }
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
