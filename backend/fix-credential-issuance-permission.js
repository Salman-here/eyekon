const mongoose = require('mongoose');
require('dotenv').config();

const userEmail = 'sal@gmail.com'; // Your email
const orgName = 'Real product'; // Your organization name

mongoose.connect(process.env.MONGODB_URI).then(async () => {
  const User = mongoose.model('User', new mongoose.Schema({}, { strict: false, collection: 'users' }));
  const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
  const Member = mongoose.model('Member', new mongoose.Schema({}, { strict: false, collection: 'members' }));
  
  // Find user
  const user = await User.findOne({ email: userEmail });
  if (!user) {
    console.log('❌ User not found:', userEmail);
    process.exit(1);
  }
  
  console.log('✅ Found user:', user.email);
  console.log('   User ID:', user._id);
  console.log('   Wallet:', user.walletAddress || 'No wallet');
  console.log('');
  
  // Find organization
  const org = await Organization.findOne({ name: orgName });
  if (!org) {
    console.log('❌ Organization not found:', orgName);
    process.exit(1);
  }
  
  console.log('✅ Found organization:', org.name);
  console.log('   Org ID:', org._id);
  console.log('   Blockchain Sync Status:', org.blockchainSyncStatus);
  console.log('   Blockchain Org ID:', org.blockchainOrgId || 'Not synced');
  console.log('   Verified:', org.isVerified);
  console.log('');
  
  // Check if user is a member
  let member = await Member.findOne({
    organizationId: org._id,
    userId: user._id
  });
  
  if (member) {
    console.log('✅ User is already a member');
    console.log('   Role:', member.role);
    console.log('   Permissions:', member.permissions);
    
    // Check if role is owner or admin
    if (member.role === 'owner' || member.role === 'admin') {
      console.log('   ✅ User has permission to issue credentials');
      
      // Check if wallet is linked
      if (!user.walletAddress) {
        console.log('');
        console.log('⚠️  WARNING: User has no wallet address!');
        console.log('   If organization is synced to blockchain, user needs a wallet.');
        console.log('   Please connect wallet in the app.');
      } else if (org.blockchainSyncStatus === 'synced') {
        console.log('');
        console.log('⚠️  Organization is synced to blockchain.');
        console.log('   User must also be registered on blockchain to issue credentials.');
        console.log('   The blockchain role takes precedence over database role.');
        console.log('');
        console.log('💡 SOLUTION: User needs to be added as admin/owner on blockchain.');
        console.log('   This should happen automatically when they join the org with wallet connected.');
      }
    } else {
      console.log('   ❌ User role is "' + member.role + '" - needs to be "owner" or "admin"');
      console.log('');
      console.log('🔧 Updating user role to "admin"...');
      
      member.role = 'admin';
      member.permissions = ['manage_members', 'issue_credentials', 'manage_identities'];
      await member.save();
      
      console.log('✅ User role updated to admin');
    }
  } else {
    console.log('❌ User is NOT a member of this organization');
    console.log('');
    console.log('🔧 Adding user as admin member...');
    
    member = new Member({
      organizationId: org._id,
      userId: user._id,
      role: 'admin',
      permissions: ['manage_members', 'issue_credentials', 'manage_identities'],
      joinedAt: new Date()
    });
    
    await member.save();
    console.log('✅ User added as admin member');
  }
  
  console.log('');
  console.log('═══════════════════════════════════════════════════════');
  console.log('SUMMARY:');
  console.log('═══════════════════════════════════════════════════════');
  console.log('User:', user.email);
  console.log('Organization:', org.name);
  console.log('Database Role:', member.role);
  console.log('');
  
  if (org.blockchainSyncStatus === 'synced') {
    console.log('⚠️  IMPORTANT:');
    console.log('   Organization is synced to blockchain.');
    console.log('   User must ALSO be registered on blockchain with admin/owner role.');
    console.log('');
    console.log('   If credential issuance still fails:');
    console.log('   1. Make sure wallet is connected: ' + (user.walletAddress || 'NOT CONNECTED'));
    console.log('   2. User needs to be added to org ON BLOCKCHAIN');
    console.log('   3. Check backend logs for blockchain role check');
  } else {
    console.log('✅ Organization not synced to blockchain yet.');
    console.log('   Database membership will be used for permission checks.');
    console.log('   Credential issuance should work now!');
  }
  
  process.exit(0);
}).catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
