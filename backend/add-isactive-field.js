require('dotenv').config();
const mongoose = require('mongoose');

async function addIsActiveField() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    // Count users without isActive field
    const usersWithoutField = await usersCollection.countDocuments({
      isActive: { $exists: false }
    });

    console.log(`Found ${usersWithoutField} users without isActive field`);

    if (usersWithoutField > 0) {
      // Add isActive: true to all users that don't have it
      const result = await usersCollection.updateMany(
        { isActive: { $exists: false } },
        { $set: { isActive: true } }
      );

      console.log(`Updated ${result.modifiedCount} users with isActive: true`);
    } else {
      console.log('All users already have isActive field');
    }

    // Verify the update
    const totalUsers = await usersCollection.countDocuments();
    const activeUsers = await usersCollection.countDocuments({ isActive: true });
    const suspendedUsers = await usersCollection.countDocuments({ isActive: false });

    console.log('\nUser Status Summary:');
    console.log(`Total users: ${totalUsers}`);
    console.log(`Active users: ${activeUsers}`);
    console.log(`Suspended users: ${suspendedUsers}`);

    await mongoose.disconnect();
    console.log('\nMigration completed successfully!');
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

addIsActiveField();
