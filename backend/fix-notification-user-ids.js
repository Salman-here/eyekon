/**
 * Fix Notification User IDs
 * Update notifications from old wallet user to current email user
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

const NotificationSchema = new mongoose.Schema({
  userId: mongoose.Schema.Types.ObjectId,
  type: String,
  title: String,
  message: String,
}, { collection: 'notifications' });

async function fixNotificationUserIds() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const Notification = mongoose.model('Notification', NotificationSchema);

    const oldUserId = '697a2e1035873607a8166b17'; // Wallet-only user
    const newUserId = '697a2c5c35873607a81668e1'; // Email user (sal@gmail.com)

    console.log(`Updating notifications from user ${oldUserId} to ${newUserId}...\n`);

    // Find all notifications for the old user
    const notifications = await Notification.find({
      userId: new mongoose.Types.ObjectId(oldUserId),
    });

    console.log(`Found ${notifications.length} notifications to update\n`);

    // Update each notification
    let updated = 0;
    for (const notif of notifications) {
      console.log(`Updating: ${notif.title}`);
      console.log(`  Message: ${notif.message}`);
      
      await Notification.updateOne(
        { _id: notif._id },
        { $set: { userId: new mongoose.Types.ObjectId(newUserId) } }
      );
      
      updated++;
    }

    console.log(`\n✓ Updated ${updated} notifications`);

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

fixNotificationUserIds();
