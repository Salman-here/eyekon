/**
 * Fix Organization Owner Membership
 * 
 * This script ensures that all organization owners are also registered as members.
 * Run this if you're seeing "You do not have permission to view messages" even though
 * you're the organization owner.
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

// Define schemas
const OrganizationSchema = new mongoose.Schema({
  name: String,
  ownerUserId: mongoose.Schema.Types.ObjectId,
}, { collection: 'organizations' });

const OrganizationMemberSchema = new mongoose.Schema({
  organizationId: mongoose.Schema.Types.ObjectId,
  userId: mongoose.Schema.Types.ObjectId,
  role: String,
  addedBy: mongoose.Schema.Types.ObjectId,
}, { collection: 'organizationmembers' });

async function fixOwnerMemberships() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const Organization = mongoose.model('Organization', OrganizationSchema);
    const OrganizationMember = mongoose.model('OrganizationMember', OrganizationMemberSchema);

    // Get all organizations
    const organizations = await Organization.find({});
    console.log(`Found ${organizations.length} organizations\n`);

    let fixed = 0;
    let alreadyOk = 0;

    for (const org of organizations) {
      // Check if owner is already a member
      const existingMember = await OrganizationMember.findOne({
        organizationId: org._id,
        userId: org.ownerUserId,
      });

      if (existingMember) {
        console.log(`✓ ${org.name} - Owner already a member (role: ${existingMember.role})`);
        alreadyOk++;
      } else {
        // Add owner as member
        const ownerMember = new OrganizationMember({
          organizationId: org._id,
          userId: org.ownerUserId,
          role: 'owner',
          addedBy: org.ownerUserId,
          createdAt: new Date(),
        });

        await ownerMember.save();
        console.log(`✓ ${org.name} - Added owner as member`);
        fixed++;
      }
    }

    console.log(`\n=== Summary ===`);
    console.log(`Total organizations: ${organizations.length}`);
    console.log(`Already OK: ${alreadyOk}`);
    console.log(`Fixed: ${fixed}`);

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

fixOwnerMemberships();
