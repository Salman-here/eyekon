/**
 * Check All Notifications
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

const NotificationSchema = new mongoose.Schema({
  userId: mongoose.Schema.Types.ObjectId,
  type: String,
  title: String,
  message: String,
  relatedEntityType: String,
  relatedEntityId: mongoose.Schema.Types.ObjectId,
  isRead: Boolean,
  createdAt: Date,
}, { collection: 'notifications' });

const UserSchema = new mongoose.Schema({
  name: String,
  email: String,
}, { collection: 'users' });

async function checkAllNotifications() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const Notification = mongoose.model('Notification', NotificationSchema);
    const User = mongoose.model('User', UserSchema);

    // Get all contact message notifications
    const notifications = await Notification.find({
      relatedEntityType: 'contact_message',
    }).sort({ createdAt: -1 });

    console.log(`=== Total Contact Message Notifications: ${notifications.length} ===\n`);

    for (const notif of notifications) {
      const user = await User.findById(notif.userId);
      console.log(`Notification ID: ${notif._id}`);
      console.log(`  User: ${user ? `${user.name} (${user.email})` : 'Unknown'}`);
      console.log(`  User ID: ${notif.userId}`);
      console.log(`  Title: ${notif.title}`);
      console.log(`  Message: ${notif.message}`);
      console.log(`  Read: ${notif.isRead}`);
      console.log(`  Created: ${notif.createdAt}`);
      console.log(`  Related Message ID: ${notif.relatedEntityId}`);
      console.log('');
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
  }
}

checkAllNotifications();
