/**
 * Create Missing Notifications for Contact Messages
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

const NotificationSchema = new mongoose.Schema({
  userId: mongoose.Schema.Types.ObjectId,
  type: String,
  title: String,
  message: String,
  actionUrl: String,
  relatedEntityType: String,
  relatedEntityId: mongoose.Schema.Types.ObjectId,
  isRead: Boolean,
  metadata: mongoose.Schema.Types.Mixed,
  createdAt: Date,
  updatedAt: Date,
}, { collection: 'notifications' });

async function createMissingNotifications() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const ContactMessage = mongoose.model('ContactMessage', ContactMessageSchema);
    const Organization = mongoose.model('Organization', OrganizationSchema);
    const Notification = mongoose.model('Notification', NotificationSchema);

    // Get all contact messages
    const messages = await ContactMessage.find({ isDeleted: { $ne: true } })
      .sort({ createdAt: 1 });

    console.log(`Found ${messages.length} contact messages\n`);

    let created = 0;
    let skipped = 0;

    for (const msg of messages) {
      // Check if notification already exists
      const existingNotif = await Notification.findOne({
        relatedEntityType: 'contact_message',
        relatedEntityId: msg._id,
      });

      if (existingNotif) {
        console.log(`✓ Notification already exists for message from ${msg.senderName}`);
        skipped++;
        continue;
      }

      // Get organization
      const org = await Organization.findById(msg.organizationId);
      if (!org) {
        console.log(`✗ Organization not found for message from ${msg.senderName}`);
        continue;
      }

      // Create notification
      const notification = new Notification({
        userId: org.ownerUserId,
        type: 'info',
        title: 'New Contact Message',
        message: `${msg.senderName} (${msg.senderEmail}) sent you a message about ${org.name}`,
        actionUrl: `/org/${org._id}/messages/${msg._id}`,
        relatedEntityType: 'contact_message',
        relatedEntityId: msg._id,
        isRead: false,
        metadata: {
          organizationId: org._id.toString(),
          organizationName: org.name,
          senderName: msg.senderName,
          senderEmail: msg.senderEmail,
        },
        createdAt: msg.createdAt,
        updatedAt: msg.createdAt,
      });

      await notification.save();
      console.log(`✓ Created notification for message from ${msg.senderName} (${msg.senderEmail})`);
      created++;
    }

    console.log(`\n=== Summary ===`);
    console.log(`Created: ${created}`);
    console.log(`Skipped: ${skipped}`);
    console.log(`Total: ${messages.length}`);

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

createMissingNotifications();
