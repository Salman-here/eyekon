// Test permission check directly using the service
const mongoose = require('mongoose');
require('dotenv').config();

const orgId = process.argv[2];
const userId = process.argv[3];

if (!orgId || !userId) {
  console.error('Usage: node test-permission-direct.js <orgId> <userId>');
  process.exit(1);
}

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon-credential-hub';

mongoose.connect(mongoUri)
  .then(async () => {
    // Check organization
    const Organization = mongoose.model('Organization', new mongoose.Schema({
      name: String,
      blockchainOrgId: String,
      blockchainSyncStatus: String,
      ownerUserId: mongoose.Schema.Types.ObjectId
    }), 'organizations');
    
    const org = await Organization.findById(orgId);
    console.log('Organization:');
    console.log(`  ID: ${org._id}`);
    console.log(`  Name: ${org.name}`);
    console.log(`  Blockchain Org ID: ${org.blockchainOrgId || 'null'}`);
    console.log(`  Blockchain Sync Status: ${org.blockchainSyncStatus || 'not_registered'}`);
    console.log('');
    
    // Check member
    const Member = mongoose.model('Member', new mongoose.Schema({
      organizationId: mongoose.Schema.Types.ObjectId,
      userId: mongoose.Schema.Types.ObjectId,
      role: String
    }), 'organizationmembers');
    
    const member = await Member.findOne({
      organizationId: new mongoose.Types.ObjectId(orgId),
      userId: new mongoose.Types.ObjectId(userId)
    });
    
    if (member) {
      console.log('Member:');
      console.log(`  User ID: ${member.userId}`);
      console.log(`  Role: ${member.role}`);
      console.log('');
      
      const allowedRoles = ['owner', 'admin'];
      const hasPermission = allowedRoles.includes(member.role);
      
      console.log('Permission Check:');
      console.log(`  Allowed Roles: ${allowedRoles.join(', ')}`);
      console.log(`  User Role: ${member.role}`);
      console.log(`  Has Permission: ${hasPermission ? '✅ YES' : '❌ NO'}`);
      
      if (!org.blockchainOrgId || org.blockchainSyncStatus !== 'synced') {
        console.log(`  Method: Database fallback (org not synced)`);
      } else {
        console.log(`  Method: Blockchain (org synced)`);
      }
    } else {
      console.log('❌ Member not found');
    }
    
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(err => {
    console.error('❌ Failed:', err.message);
    process.exit(1);
  });
