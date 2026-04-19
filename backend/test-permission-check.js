const mongoose = require('mongoose');
require('dotenv').config();

const orgId = process.argv[2];
const userId = process.argv[3];

if (!orgId || !userId) {
  console.error('Usage: node test-permission-check.js <orgId> <userId>');
  process.exit(1);
}

async function testPermission() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const Member = mongoose.model('OrganizationMember', new mongoose.Schema({
      organizationId: mongoose.Schema.Types.ObjectId,
      userId: mongoose.Schema.Types.ObjectId,
      role: String,
    }), 'organizationmembers');

    const Organization = mongoose.model('Organization', new mongoose.Schema({
      blockchainOrgId: Number,
      blockchainSyncStatus: String,
    }), 'organizations');

    // Check organization
    const org = await Organization.findById(orgId);
    console.log('\n✅ Organization:');
    console.log(`  ID: ${org._id}`);
    console.log(`  Blockchain Org ID: ${org.blockchainOrgId}`);
    console.log(`  Blockchain Sync Status: ${org.blockchainSyncStatus}`);

    // Check member
    const member = await Member.findOne({
      organizationId: new mongoose.Types.ObjectId(orgId),
      userId: new mongoose.Types.ObjectId(userId),
    });

    if (member) {
      console.log('\n✅ Member found:');
      console.log(`  User ID: ${member.userId}`);
      console.log(`  Role: ${member.role}`);
      console.log(`  Allowed roles: ['owner', 'admin']`);
      console.log(`  Has permission: ${['owner', 'admin'].includes(member.role)}`);
    } else {
      console.log('\n❌ Member not found');
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

testPermission();
