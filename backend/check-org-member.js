const mongoose = require('mongoose');
require('dotenv').config();

const orgId = process.argv[2];
const userId = process.argv[3];

if (!orgId || !userId) {
  console.error('Usage: node check-org-member.js <orgId> <userId>');
  process.exit(1);
}

async function checkMember() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const Member = mongoose.model('OrganizationMember', new mongoose.Schema({
      organizationId: mongoose.Schema.Types.ObjectId,
      userId: mongoose.Schema.Types.ObjectId,
      role: String,
      addedBy: mongoose.Schema.Types.ObjectId,
      addedAt: Date,
    }), 'organizationmembers');

    const member = await Member.findOne({
      organizationId: new mongoose.Types.ObjectId(orgId),
      userId: new mongoose.Types.ObjectId(userId),
    });

    if (member) {
      console.log('✅ Member found:');
      console.log(JSON.stringify(member, null, 2));
    } else {
      console.log('❌ Member not found');
      
      // Check all members for this org
      const allMembers = await Member.find({
        organizationId: new mongoose.Types.ObjectId(orgId),
      });
      
      console.log(`\nAll members for org ${orgId}:`);
      console.log(JSON.stringify(allMembers, null, 2));
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkMember();
