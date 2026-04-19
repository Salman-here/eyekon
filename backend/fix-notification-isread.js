/**
 * Fix Notification isRead Field
 * Set undefined isRead values to false
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

async function fixNotificationIsRead() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const db = mongoose.connection.db;
    const collection = db.collection('notifications');

    console.log('Fixing isRead field for notifications...\n');

    // Update all notifications where isRead is null or undefined
    const result = await collection.updateMany(
      { 
        $or: [
          { isRead: null },
          { isRead: { $exists: false } }
        ]
      },
      { 
        $set: { isRead: false }
      }
    );

    console.log(`✓ Updated ${result.modifiedCount} notifications`);

    // Also fix readAt field
    const result2 = await collection.updateMany(
      { 
        $or: [
          { readAt: { $exists: false } }
        ]
      },
      { 
        $set: { readAt: null }
      }
    );

    console.log(`✓ Updated ${result2.modifiedCount} notifications with readAt field`);

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

fixNotificationIsRead();
