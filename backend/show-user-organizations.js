/**
 * Show User Organizations
 * 
 * Pass a user ID to see which organizations they own/are a member of
 * Usage: node show-user-organizations.js <userId>
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

// Get user ID from command line
const userId = process.argv[2];

if (!userId) {
  console.log('Usage: node show-user-organizations.js <userId>');
  console.log('\nExample user IDs from logs:');
  console.log('  697a2c5c35873607a81668e1 (recently logged in)');
  console.log('  697a2e1035873607a8166b17 (Top Interests owner)');
  process.exit(1);
}

// Define schemas
const OrganizationSchema = new mongoose.Schema({
  name: String,
  ownerUserId: mongoose.Schema.Types.ObjectId,
}, { collection: 'organizations' });

const UserSchema = new mongoose.Schema({
  name: String,
  email: String,
  walletAddresses: [String],
  primaryWalletAddress: String,
}, { collection: 'users' });

const OrganizationMemberSchema = new mongoose.Schema({
  organizationId: mongoose.Schema.Types.ObjectId,
  userId: mongoose.Schema.Types.ObjectId,
  role: String,
}, { collection: 'organizationmembers' });

async function showUserOrganizations() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const Organization = mongoose.model('Organization', OrganizationSchema);
    const User = mongoose.model('User', UserSchema);
    const OrganizationMember = mongoose.model('OrganizationMember', OrganizationMemberSchema);

    // Find the user
    const user = await User.findById(userId);
    
    if (!user) {
      console.log(`User ${userId} not found`);
      return;
    }

    console.log('=== User Details ===');
    console.log(`Name: ${user.name}`);
    console.log(`Email: ${user.email}`);
    console.log(`Wallet: ${user.primaryWalletAddress || user.walletAddresses?.[0] || 'None'}\n`);

    // Find organizations owned by this user
    const ownedOrgs = await Organization.find({ ownerUserId: new mongoose.Types.ObjectId(userId) });
    console.log(`=== Organizations Owned (${ownedOrgs.length}) ===`);
    for (const org of ownedOrgs) {
      console.log(`- ${org.name} (ID: ${org._id})`);
    }

    // Find organizations where user is a member
    const memberships = await OrganizationMember.find({ userId: new mongoose.Types.ObjectId(userId) });
    console.log(`\n=== Organizations Member Of (${memberships.length}) ===`);
    for (const membership of memberships) {
      const org = await Organization.findById(membership.organizationId);
      if (org) {
        console.log(`- ${org.name} (ID: ${org._id}) - Role: ${membership.role}`);
      }
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

showUserOrganizations();
