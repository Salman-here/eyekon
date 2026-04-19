/**
 * Check All Organization Messages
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

async function checkAllOrgMessages() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const ContactMessage = mongoose.model('ContactMessage', ContactMessageSchema);
    const Organization = mongoose.model('Organization', OrganizationSchema);

    // Get all messages grouped by organization
    const messages = await ContactMessage.find({ isDeleted: { $ne: true } })
      .sort({ createdAt: -1 });

    console.log(`=== Total Messages: ${messages.length} ===\n`);

    // Group by organization
    const messagesByOrg = {};
    for (const msg of messages) {
      const orgId = msg.organizationId.toString();
      if (!messagesByOrg[orgId]) {
        messagesByOrg[orgId] = [];
      }
      messagesByOrg[orgId].push(msg);
    }

    // Display by organization
    for (const [orgId, orgMessages] of Object.entries(messagesByOrg)) {
      const org = await Organization.findById(orgId);
      console.log(`=== ${org ? org.name : 'Unknown'} (${orgId}) ===`);
      console.log(`Messages: ${orgMessages.length}`);
      
      for (const msg of orgMessages) {
        console.log(`  - From: ${msg.senderName} (${msg.senderEmail})`);
        console.log(`    Status: ${msg.status}`);
        console.log(`    Created: ${msg.createdAt}`);
        console.log(`    Message: ${msg.message.substring(0, 50)}...`);
      }
      console.log('');
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
  }
}

checkAllOrgMessages();
