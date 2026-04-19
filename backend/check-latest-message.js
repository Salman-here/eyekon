/**
 * Check Latest Contact Message
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

const ContactMessageSchema = new mongoose.Schema({
  organizationId: mongoose.Schema.Types.ObjectId,
  senderName: String,
  senderEmail: String,
  message: String,
  status: String,
  isDeleted: Boolean,
  createdAt: Date,
}, { collection: 'contactmessages' });

const OrganizationSchema = new mongoose.Schema({
  name: String,
  ownerUserId: mongoose.Schema.Types.ObjectId,
}, { collection: 'organizations' });

const OrganizationMemberSchema = new mongoose.Schema({
  organizationId: mongoose.Schema.Types.ObjectId,
  userId: mongoose.Schema.Types.ObjectId,
  role: String,
}, { collection: 'organizationmembers' });

const UserSchema = new mongoose.Schema({
  name: String,
  email: String,
}, { collection: 'users' });

async function checkLatestMessage() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const ContactMessage = mongoose.model('ContactMessage', ContactMessageSchema);
    const Organization = mongoose.model('Organization', OrganizationSchema);
    const OrganizationMember = mongoose.model('OrganizationMember', OrganizationMemberSchema);
    const User = mongoose.model('User', UserSchema);

    // Find the latest message
    const latestMessage = await ContactMessage.findOne({ isDeleted: { $ne: true } })
      .sort({ createdAt: -1 })
      .limit(1);

    if (!latestMessage) {
      console.log('No messages found');
      return;
    }

    console.log('=== Latest Contact Message ===');
    console.log(`Sender: ${latestMessage.senderName} (${latestMessage.senderEmail})`);
    console.log(`Message: ${latestMessage.message}`);
    console.log(`Status: ${latestMessage.status}`);
    console.log(`Created: ${latestMessage.createdAt}`);
    console.log(`Organization ID: ${latestMessage.organizationId}\n`);

    // Find the organization
    const org = await Organization.findById(latestMessage.organizationId);
    if (org) {
      console.log('=== Organization ===');
      console.log(`Name: ${org.name}`);
      console.log(`Owner User ID: ${org.ownerUserId}\n`);

      // Find the owner
      const owner = await User.findById(org.ownerUserId);
      if (owner) {
        console.log('=== Owner ===');
        console.log(`Name: ${owner.name}`);
        console.log(`Email: ${owner.email}\n`);
      }

      // Find members
      const members = await OrganizationMember.find({ organizationId: org._id });
      console.log(`=== Members (${members.length}) ===`);
      for (const member of members) {
        const user = await User.findById(member.userId);
        if (user) {
          console.log(`- ${user.name} (${user.email}) - Role: ${member.role}`);
          console.log(`  User ID: ${member.userId}`);
        }
      }
    }

    // Check if sal@gmail.com user is a member
    console.log('\n=== Checking sal@gmail.com Access ===');
    const salUser = await User.findOne({ email: 'sal@gmail.com' });
    if (salUser && org) {
      console.log(`sal@gmail.com User ID: ${salUser._id}`);
      
      const isMember = await OrganizationMember.findOne({
        organizationId: org._id,
        userId: salUser._id,
      });

      if (isMember) {
        console.log(`✓ sal@gmail.com IS a member (role: ${isMember.role})`);
      } else {
        console.log(`✗ sal@gmail.com is NOT a member`);
        console.log('This is why messages are not showing!');
      }
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

checkLatestMessage();
