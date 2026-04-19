/**
 * Link Wallet to Email Account
 * 
 * This script links the wallet account to the email account and transfers
 * all organizations from the wallet account to the email account.
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

const UserSchema = new mongoose.Schema({
  name: String,
  email: String,
  walletAddresses: [String],
  primaryWalletAddress: String,
}, { collection: 'users' });

const OrganizationSchema = new mongoose.Schema({
  name: String,
  ownerUserId: mongoose.Schema.Types.ObjectId,
  walletAddress: String,
}, { collection: 'organizations' });

const OrganizationMemberSchema = new mongoose.Schema({
  organizationId: mongoose.Schema.Types.ObjectId,
  userId: mongoose.Schema.Types.ObjectId,
  role: String,
  addedBy: mongoose.Schema.Types.ObjectId,
}, { collection: 'organizationmembers' });

async function linkWalletToEmail() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const User = mongoose.model('User', UserSchema);
    const Organization = mongoose.model('Organization', OrganizationSchema);
    const OrganizationMember = mongoose.model('OrganizationMember', OrganizationMemberSchema);

    const wallet = '0x0a2622d2f2d5bd7bac5ebe33117de1dc7b70c238';
    const emailUserId = '697a2c5c35873607a81668e1';
    const walletUserId = '697a2e1035873607a8166b17';

    // Step 1: Add wallet to email account
    console.log('Step 1: Adding wallet to email account...');
    const emailUser = await User.findById(emailUserId);
    if (!emailUser) {
      console.log('Email user not found!');
      return;
    }

    emailUser.walletAddresses = emailUser.walletAddresses || [];
    if (!emailUser.walletAddresses.includes(wallet.toLowerCase())) {
      emailUser.walletAddresses.push(wallet.toLowerCase());
    }
    emailUser.primaryWalletAddress = wallet.toLowerCase();
    await emailUser.save();
    console.log('✓ Wallet added to email account\n');

    // Step 2: Transfer organizations from wallet account to email account
    console.log('Step 2: Transferring organizations...');
    const orgs = await Organization.find({ ownerUserId: new mongoose.Types.ObjectId(walletUserId) });
    console.log(`Found ${orgs.length} organizations to transfer`);
    
    for (const org of orgs) {
      console.log(`  - Transferring: ${org.name}`);
      org.ownerUserId = new mongoose.Types.ObjectId(emailUserId);
      await org.save();
    }
    console.log('✓ Organizations transferred\n');

    // Step 3: Transfer organization memberships
    console.log('Step 3: Transferring memberships...');
    const memberships = await OrganizationMember.find({ userId: new mongoose.Types.ObjectId(walletUserId) });
    console.log(`Found ${memberships.length} memberships to transfer`);
    
    for (const membership of memberships) {
      // Check if email user already has membership
      const existing = await OrganizationMember.findOne({
        organizationId: membership.organizationId,
        userId: new mongoose.Types.ObjectId(emailUserId),
      });

      if (existing) {
        console.log(`  - Skipping (already exists): ${membership.organizationId}`);
        // Delete the old wallet membership
        await OrganizationMember.deleteOne({ _id: membership._id });
      } else {
        console.log(`  - Transferring membership: ${membership.organizationId}`);
        membership.userId = new mongoose.Types.ObjectId(emailUserId);
        await membership.save();
      }
    }
    console.log('✓ Memberships transferred\n');

    // Step 4: Optionally delete the wallet user account
    console.log('Step 4: Cleaning up wallet user account...');
    console.log('Note: NOT deleting wallet user account (keeping for reference)');
    console.log('You can manually delete it later if needed\n');

    console.log('=== Summary ===');
    console.log('✓ Wallet linked to email account');
    console.log(`✓ ${orgs.length} organizations transferred`);
    console.log(`✓ ${memberships.length} memberships transferred`);
    console.log('\nYou can now log in with sal@gmail.com and see all your organizations!');

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

linkWalletToEmail();
