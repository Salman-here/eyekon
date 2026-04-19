/**
 * Check Notifications
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

const NotificationSchema = new mongoose.Schema({
  userId: mongoose.Schema.Types.ObjectId,
  type: String,
  title: String,
  message: String,
  data: mongoose.Schema.Types.Mixed,
  read: Boolean,
  createdAt: Date,
}, { collection: 'notifications' });

const UserSchema = new mongoose.Schema({
  name: String,
  email: String,
}, { collection: 'users' });

async function checkNotifications() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const Notification = mongoose.model('Notification', NotificationSchema);
    const User = mongoose.model('User', UserSchema);

    // Find sal@gmail.com user
    const salUser = await User.findOne({ email: 'sal@gmail.com' });
    if (!salUser) {
      console.log('User sal@gmail.com not found');
      return;
    }

    console.log(`=== User: ${salUser.name} (${salUser.email}) ===`);
    console.log(`User ID: ${salUser._id}\n`);

    // Get all notifications for this user
    const notifications = await Notification.find({ userId: salUser._id })
      .sort({ createdAt: -1 });

    console.log(`=== Total Notifications: ${notifications.length} ===\n`);

    // Group by type
    const byType = {};
    for (const notif of notifications) {
      if (!byType[notif.type]) {
        byType[notif.type] = [];
      }
      byType[notif.type].push(notif);
    }

    // Display by type
    for (const [type, notifs] of Object.entries(byType)) {
      console.log(`\n=== ${type} (${notifs.length}) ===`);
      for (const notif of notifs) {
        console.log(`\n  Title: ${notif.title}`);
        console.log(`  Message: ${notif.message}`);
        console.log(`  Read: ${notif.read}`);
        console.log(`  Created: ${notif.createdAt}`);
        console.log(`  Data:`, JSON.stringify(notif.data, null, 4));
      }
    }

    // Count unread
    const unreadCount = notifications.filter(n => !n.read).length;
    console.log(`\n\n=== Summary ===`);
    console.log(`Total: ${notifications.length}`);
    console.log(`Unread: ${unreadCount}`);
    console.log(`Read: ${notifications.length - unreadCount}`);

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\n\nDisconnected from MongoDB');
  }
}

checkNotifications();
