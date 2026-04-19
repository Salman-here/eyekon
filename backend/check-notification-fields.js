/**
 * Check Notification Fields
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

async function checkNotificationFields() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const db = mongoose.connection.db;
    const collection = db.collection('notifications');

    // Get all notifications
    const notifications = await collection.find({}).toArray();

    console.log(`=== Total Notifications: ${notifications.length} ===\n`);

    for (const notif of notifications) {
      console.log(`Notification ID: ${notif._id}`);
      console.log(`  Title: ${notif.title}`);
      console.log(`  isRead: ${notif.isRead} (type: ${typeof notif.isRead})`);
      console.log(`  readAt: ${notif.readAt}`);
      console.log(`  Has isRead field: ${notif.hasOwnProperty('isRead')}`);
      console.log(`  Has readAt field: ${notif.hasOwnProperty('readAt')}`);
      console.log('');
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
  }
}

checkNotificationFields();
