/**
 * Check User and Organization Ownership
 * 
 * This script checks which user owns "Top Interests" organization
 * and shows all users in the system.
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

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

async function checkOwnership() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const Organization = mongoose.model('Organization', OrganizationSchema);
    const User = mongoose.model('User', UserSchema);
    const OrganizationMember = mongoose.model('OrganizationMember', OrganizationMemberSchema);

    // Find "Top Interests" organization
    const org = await Organization.findOne({ name: 'Top Interests' });
    
    if (!org) {
      console.log('Organization "Top Interests" not found');
      return;
    }

    console.log('=== Top Interests Organization ===');
    console.log(`Organization ID: ${org._id}`);
    console.log(`Owner User ID: ${org.ownerUserId}\n`);

    // Find the owner user
    const owner = await User.findById(org.ownerUserId);
    if (owner) {
      console.log('=== Owner Details ===');
      console.log(`Name: ${owner.name}`);
      console.log(`Email: ${owner.email}`);
      console.log(`Wallet: ${owner.primaryWalletAddress || owner.walletAddresses?.[0] || 'None'}\n`);
    }

    // Find all members
    const members = await OrganizationMember.find({ organizationId: org._id });
    console.log(`=== Members (${members.length}) ===`);
    for (const member of members) {
      const user = await User.findById(member.userId);
      if (user) {
        console.log(`- ${user.name} (${user.email}) - Role: ${member.role}`);
        console.log(`  User ID: ${member.userId}`);
        console.log(`  Wallet: ${user.primaryWalletAddress || user.walletAddresses?.[0] || 'None'}`);
      }
    }

    console.log('\n=== All Users in System ===');
    const allUsers = await User.find({}).limit(10);
    for (const user of allUsers) {
      console.log(`- ${user.name} (${user.email})`);
      console.log(`  ID: ${user._id}`);
      console.log(`  Wallet: ${user.primaryWalletAddress || user.walletAddresses?.[0] || 'None'}`);
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

checkOwnership();
