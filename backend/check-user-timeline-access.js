/**
 * Check User Timeline Access
 * 
 * Usage: node check-user-timeline-access.js <email-or-userId>
 * 
 * This script shows what timelines a specific user should have access to
 */

require('dotenv').config();
const mongoose = require('mongoose');

const email = process.argv[2];

if (!email) {
  console.log('Usage: node check-user-timeline-access.js <email-or-userId>');
  console.log('Example: node check-user-timeline-access.js user@example.com');
  process.exit(1);
}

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

async function checkUserAccess() {
  try {
    console.log('🔗 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const Timeline = mongoose.model('Timeline', TimelineSchema);
    const OrganizationMember = mongoose.model('OrganizationMember', OrganizationMemberSchema);
    const Organization = mongoose.model('Organization', OrganizationSchema);
    const User = mongoose.model('User', UserSchema);

    // Find user
    console.log(`🔍 Looking for user: ${email}\n`);
    
    let user;
    if (mongoose.Types.ObjectId.isValid(email)) {
      user = await User.findById(email);
    } else {
      user = await User.findOne({ 
        $or: [
          { email: email },
          { walletAddress: email }
        ]
      });
    }

    if (!user) {
      console.log('❌ User not found');
      return;
    }

    console.log('✅ User found:');
    console.log(`   ID: ${user._id}`);
    console.log(`   Email: ${user.email || 'N/A'}`);
    console.log(`   Wallet: ${user.walletAddress || 'N/A'}`);
    console.log();

    // Get user's organizations
    console.log('📋 Checking organization memberships...\n');
    const memberships = await OrganizationMember.find({ 
      userId: user._id 
    }).populate('organizationId', 'name description');

    if (memberships.length === 0) {
      console.log('⚠️  User is not a member of any organization');
      console.log('   → User will see ZERO timelines in "My Timelines" tab');
      console.log('   → User can still view public timelines in Explore page');
      console.log();
    } else {
      console.log(`✅ User is member of ${memberships.length} organization(s):\n`);
      
      for (const membership of memberships) {
        console.log(`   📁 ${membership.organizationId.name}`);
        console.log(`      ID: ${membership.organizationId._id}`);
        console.log(`      Role: ${membership.role}`);
        console.log(`      Status: ${membership.status}`);
        console.log();
      }
    }

    // Get user's accessible timelines
    const userOrgIds = memberships.map(m => m.organizationId._id);
    
    console.log('🎯 Timelines user has access to:\n');
    
    if (userOrgIds.length === 0) {
      console.log('   None (user is not a member of any organization)');
    } else {
      const accessibleTimelines = await Timeline.find({
        organizationId: { $in: userOrgIds }
      }).populate('organizationId', 'name');

      if (accessibleTimelines.length === 0) {
        console.log('   None (no timelines created in user\'s organizations yet)');
      } else {
        console.log(`   Total: ${accessibleTimelines.length} timeline(s)\n`);
        
        // Group by organization
        const timelinesByOrg = {};
        for (const timeline of accessibleTimelines) {
          const orgName = timeline.organizationId.name;
          if (!timelinesByOrg[orgName]) {
            timelinesByOrg[orgName] = [];
          }
          timelinesByOrg[orgName].push(timeline);
        }

        for (const [orgName, timelines] of Object.entries(timelinesByOrg)) {
          console.log(`   📁 ${orgName} (${timelines.length} timeline(s)):`);
          for (const timeline of timelines) {
            const visibility = timeline.isPublic ? '🌍 Public' : '🔒 Private';
            console.log(`      - ${timeline.name} ${visibility}`);
            console.log(`        ID: ${timeline._id}`);
            console.log(`        Chapters: ${timeline.totalChapters}`);
            console.log(`        Created: ${timeline.createdAt?.toLocaleDateString() || 'N/A'}`);
          }
          console.log();
        }
      }
    }

    // Check timelines user CANNOT access
    console.log('🚫 Timelines user CANNOT access:\n');
    
    const inaccessibleTimelines = await Timeline.find({
      organizationId: { $nin: userOrgIds }
    }).populate('organizationId', 'name');

    if (inaccessibleTimelines.length === 0) {
      console.log('   None (user has access to all timelines)');
    } else {
      console.log(`   Total: ${inaccessibleTimelines.length} timeline(s)\n`);
      
      // Show first 10
      const samplesToShow = inaccessibleTimelines.slice(0, 10);
      for (const timeline of samplesToShow) {
        console.log(`   - ${timeline.name}`);
        console.log(`     From: ${timeline.organizationId.name}`);
        console.log(`     Reason: User is not a member of this organization`);
        console.log();
      }
      
      if (inaccessibleTimelines.length > 10) {
        console.log(`   ... and ${inaccessibleTimelines.length - 10} more`);
      }
    }

    // Public timelines
    console.log('\n🌍 Public timelines (visible to everyone):\n');
    const publicTimelines = await Timeline.find({ isPublic: true });
    console.log(`   Total: ${publicTimelines.length} public timeline(s)`);
    console.log('   → These are visible via /timelines/public/all endpoint');
    console.log('   → No authentication required');

    // Summary
    console.log('\n' + '='.repeat(80));
    console.log('📊 SUMMARY');
    console.log('='.repeat(80));
    console.log();
    console.log(`User: ${user.email || user.walletAddress || user._id}`);
    console.log(`Organizations: ${memberships.length}`);
    console.log(`Accessible Timelines: ${userOrgIds.length > 0 ? (await Timeline.countDocuments({ organizationId: { $in: userOrgIds } })) : 0}`);
    console.log(`Inaccessible Timelines: ${await Timeline.countDocuments({ organizationId: { $nin: userOrgIds } })}`);
    console.log(`Public Timelines: ${publicTimelines.length}`);
    console.log();
    console.log('✅ Privacy check complete!');
    console.log();
    console.log('💡 What this means:');
    console.log('   - User will see ONLY their accessible timelines in "My Timelines" tab');
    console.log('   - User will see ALL public timelines in Explore page');
    console.log('   - User CANNOT see timelines from organizations they\'re not a member of');

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error);
  } finally {
    await mongoose.disconnect();
    console.log('\n🔌 Disconnected from MongoDB');
  }
}

// Run the check
checkUserAccess();
