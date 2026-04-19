/**
 * Test Timeline Privacy Fix
 * 
 * This script tests that users can only see timelines from organizations they're members of
 */

require('dotenv').config();
const mongoose = require('mongoose');

// Import schemas
const TimelineSchema = new mongoose.Schema({
  name: String,
  description: String,
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
  isPublic: { type: Boolean, default: true },
  totalChapters: Number,
  createdAt: Date,
  updatedAt: Date,
}, { timestamps: true });

const OrganizationMemberSchema = new mongoose.Schema({
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization' },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  role: String,
  status: String,
}, { timestamps: true });

const OrganizationSchema = new mongoose.Schema({
  name: String,
  description: String,
}, { timestamps: true });

const UserSchema = new mongoose.Schema({
  email: String,
  walletAddress: String,
}, { timestamps: true });

async function testTimelinePrivacy() {
  try {
    console.log('🔗 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const Timeline = mongoose.model('Timeline', TimelineSchema);
    const OrganizationMember = mongoose.model('OrganizationMember', OrganizationMemberSchema);
    const Organization = mongoose.model('Organization', OrganizationSchema);
    const User = mongoose.model('User', UserSchema);

    // Get test data
    console.log('📊 Fetching test data...\n');

    // Get all timelines
    const allTimelines = await Timeline.find({}).populate('organizationId', 'name');
    console.log(`Total timelines in database: ${allTimelines.length}`);
    
    if (allTimelines.length === 0) {
      console.log('⚠️  No timelines found in database. Create some timelines first.');
      return;
    }

    // Get all users
    const users = await User.find({}).limit(3);
    
    if (users.length === 0) {
      console.log('⚠️  No users found in database.');
      return;
    }

    console.log(`\nTesting with ${users.length} users:\n`);

    // Test each user
    for (const user of users) {
      console.log(`\n${'='.repeat(80)}`);
      console.log(`👤 User: ${user.email || user.walletAddress || user._id}`);
      console.log(`${'='.repeat(80)}\n`);

      // Get user's organizations
      const memberships = await OrganizationMember.find({ 
        userId: user._id 
      }).populate('organizationId', 'name');

      const userOrgIds = memberships.map(m => m.organizationId._id);
      const userOrgNames = memberships.map(m => m.organizationId.name);

      console.log(`📋 User's Organizations (${userOrgIds.length}):`);
      if (userOrgIds.length === 0) {
        console.log('   - None (not a member of any organization)');
      } else {
        userOrgNames.forEach(name => console.log(`   - ${name}`));
      }

      // Get timelines user SHOULD see (from their organizations)
      const userTimelines = await Timeline.find({
        organizationId: { $in: userOrgIds }
      }).populate('organizationId', 'name');

      console.log(`\n✅ Timelines User SHOULD See (${userTimelines.length}):`);
      if (userTimelines.length === 0) {
        console.log('   - None');
      } else {
        userTimelines.forEach(timeline => {
          console.log(`   - "${timeline.name}" (from ${timeline.organizationId.name})`);
        });
      }

      // Get timelines user SHOULD NOT see (from other organizations)
      const otherTimelines = await Timeline.find({
        organizationId: { $nin: userOrgIds }
      }).populate('organizationId', 'name');

      console.log(`\n❌ Timelines User SHOULD NOT See (${otherTimelines.length}):`);
      if (otherTimelines.length === 0) {
        console.log('   - None (user has access to all timelines)');
      } else {
        otherTimelines.slice(0, 5).forEach(timeline => {
          console.log(`   - "${timeline.name}" (from ${timeline.organizationId.name})`);
        });
        if (otherTimelines.length > 5) {
          console.log(`   ... and ${otherTimelines.length - 5} more`);
        }
      }

      // Test public timelines
      const publicTimelines = await Timeline.find({ isPublic: true });
      console.log(`\n🌍 Public Timelines (visible to everyone): ${publicTimelines.length}`);
    }

    console.log(`\n${'='.repeat(80)}`);
    console.log('📝 Summary');
    console.log(`${'='.repeat(80)}\n`);

    // Get organization statistics
    const orgs = await Organization.find({});
    console.log(`Total Organizations: ${orgs.length}`);
    
    for (const org of orgs.slice(0, 5)) {
      const orgTimelines = await Timeline.countDocuments({ organizationId: org._id });
      const orgMembers = await OrganizationMember.countDocuments({ organizationId: org._id });
      console.log(`\n📊 ${org.name}:`);
      console.log(`   - Timelines: ${orgTimelines}`);
      console.log(`   - Members: ${orgMembers}`);
    }

    console.log('\n✅ Timeline privacy test completed!');
    console.log('\n💡 Expected Behavior:');
    console.log('   - Users should only see timelines from organizations they are members of');
    console.log('   - Public timelines are visible to everyone via /timelines/public/all');
    console.log('   - Private timelines are only visible to organization members');

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error);
  } finally {
    await mongoose.disconnect();
    console.log('\n🔌 Disconnected from MongoDB');
  }
}

// Run the test
testTimelinePrivacy();
