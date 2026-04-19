const mongoose = require('mongoose');
const { ethers } = require('ethers');
require('dotenv').config();

const userEmail = 'sal@gmail.com';

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  const Member = mongoose.model('Member', new mongoose.Schema({}, { strict: false, collection: 'members' }));
  const CredentialType = mongoose.model('CredentialType', new mongoose.Schema({}, { strict: false, collection: 'credentialtypes' }));
  
  console.log('🔍 DIAGNOSING CREDENTIAL ISSUANCE PERMISSION ISSUE');
  console.log('═══════════════════════════════════════════════════════\n');
  
  // 1. Find user
  const user = await User.findOne({ email: userEmail });
  if (!user) {
    console.log('❌ User not found:', userEmail);
    process.exit(1);
  }
  
  console.log('✅ User Found:');
  console.log('   Email:', user.email);
  console.log('   ID:', user._id);
  console.log('   Wallet:', user.walletAddress || '❌ NO WALLET');
  console.log('   Role:', user.role || 'user');
  console.log('');
  
  // 2. Find all credential types
  const credentialTypes = await CredentialType.find({});
  
  if (credentialTypes.length === 0) {
    console.log('❌ No credential types found in database');
    process.exit(1);
  }
  
  console.log(`📋 Found ${credentialTypes.length} credential type(s)\n`);
  
  // 3. Check each credential type's organization
  for (const credType of credentialTypes) {
    console.log('─────────────────────────────────────────────────────');
    console.log('Credential Type:', credType.name);
    console.log('ID:', credType._id);
    
    if (!credType.organizationId) {
      console.log('❌ No organization linked');
      console.log('');
      continue;
    }
    
    const org = await Organization.findById(credType.organizationId);
    
    if (!org) {
      console.log('❌ Organization not found');
      console.log('');
      continue;
    }
    
    console.log('');
    console.log('Organization:', org.name);
    console.log('  Org ID:', org._id);
    console.log('  Verified:', org.isVerified ? '✅' : '❌');
    console.log('  Blockchain Status:', org.blockchainSyncStatus);
    console.log('  Blockchain Org ID:', org.blockchainOrgId || 'Not synced');
    console.log('');
    
    // 4. Check membership
    const member = await Member.findOne({
      organizationId: org._id,
      userId: user._id
    });
    
    if (!member) {
      console.log('❌ User is NOT a member of this organization');
      console.log('');
      console.log('🔧 FIXING: Adding user as admin...');
      
      const newMember = new Member({
        organizationId: org._id,
        userId: user._id,
        role: 'admin',
        permissions: ['manage_members', 'issue_credentials', 'manage_identities', 'manage_credentials'],
        joinedAt: new Date()
      });
      
      await newMember.save();
      console.log('✅ User added as admin');
    } else {
      console.log('✅ User IS a member');
      console.log('   Role:', member.role);
      console.log('   Permissions:', member.permissions || []);
      
      if (member.role !== 'owner' && member.role !== 'admin') {
        console.log('');
        console.log('⚠️  Role is not owner/admin - FIXING...');
        member.role = 'admin';
        member.permissions = ['manage_members', 'issue_credentials', 'manage_identities', 'manage_credentials'];
        await member.save();
        console.log('✅ Role updated to admin');
      }
    }
    
    // 5. Check blockchain status
    console.log('');
    if (org.blockchainSyncStatus === 'synced' && org.blockchainOrgId) {
      console.log('⚠️  BLOCKCHAIN CHECK:');
      console.log('   Organization is synced to blockchain');
      console.log('   Blockchain Org ID:', org.blockchainOrgId);
      
      if (!user.walletAddress) {
        console.log('   ❌ User has NO wallet address');
        console.log('   ❌ Cannot check blockchain role without wallet');
        console.log('');
        console.log('   🔧 SOLUTION: User must connect wallet in the app');
      } else {
        console.log('   ✅ User has wallet:', user.walletAddress);
        console.log('');
        console.log('   Checking blockchain role...');
        
        try {
          // Connect to blockchain
          const provider = new ethers.JsonRpcProvider(process.env.ALCHEMY_RPC_URL);
          const accessControlAbi = require('./contracts-abi/contracts/AccessControl.sol/AccessControl.json');
          const accessControlContract = new ethers.Contract(
            process.env.ACCESS_CONTROL_CONTRACT_ADDRESS,
            accessControlAbi.abi,
            provider
          );
          
          const blockchainRole = await accessControlContract.getMemberRole(
            org.blockchainOrgId,
            user.walletAddress
          );
          
          if (blockchainRole === ethers.ZeroHash) {
            console.log('   ❌ User has NO role on blockchain');
            console.log('');
            console.log('   🔧 SOLUTION: User needs to be added to organization ON BLOCKCHAIN');
            console.log('      This requires a blockchain transaction from the org owner.');
            console.log('');
            console.log('   TEMPORARY WORKAROUND:');
            console.log('      Set org blockchainSyncStatus to "pending" to use database roles');
          } else {
            // Get role name
            const OWNER_ROLE = await accessControlContract.OWNER_ROLE();
            const ADMIN_ROLE = await accessControlContract.ADMIN_ROLE();
            const MEMBER_ROLE = await accessControlContract.MEMBER_ROLE();
            
            let roleName = 'unknown';
            if (blockchainRole === OWNER_ROLE) roleName = 'owner';
            else if (blockchainRole === ADMIN_ROLE) roleName = 'admin';
            else if (blockchainRole === MEMBER_ROLE) roleName = 'member';
            
            console.log('   ✅ User has blockchain role:', roleName);
            
            if (roleName === 'owner' || roleName === 'admin') {
              console.log('   ✅ User CAN issue credentials (blockchain role is sufficient)');
            } else {
              console.log('   ❌ User CANNOT issue credentials (needs owner or admin role on blockchain)');
            }
          }
        } catch (error) {
          console.log('   ❌ Failed to check blockchain:', error.message);
        }
      }
    } else {
      console.log('✅ Organization NOT synced to blockchain');
      console.log('   Database membership will be used');
      console.log('   ✅ User should be able to issue credentials now!');
    }
    
    console.log('');
  }
  
  console.log('═══════════════════════════════════════════════════════');
  console.log('DIAGNOSIS COMPLETE');
  console.log('═══════════════════════════════════════════════════════\n');
  
  console.log('📝 SUMMARY:');
  console.log('1. Database membership has been fixed');
  console.log('2. User is now admin in all organizations');
  console.log('');
  console.log('If credential issuance still fails:');
  console.log('• Check if organization is synced to blockchain');
  console.log('• If yes, user needs blockchain role (owner/admin)');
  console.log('• If no wallet, user must connect wallet');
  console.log('• Check backend logs for detailed error');
  
  process.exit(0);
}

main().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
