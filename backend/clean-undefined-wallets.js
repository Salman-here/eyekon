/**
 * Clean up undefined wallet entries
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

async function cleanWallets() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    const salUserId = '697a2c5c35873607a81668e1';

    console.log('Cleaning undefined wallet entries...\n');

    // First, get the current wallet data
    const user = await usersCollection.findOne({ _id: new mongoose.Types.ObjectId(salUserId) });
    console.log('Current wallet data:', JSON.stringify(user.walletAddresses, null, 2));

    // Filter out string entries and keep only valid object entries
    const validWallets = user.walletAddresses.filter(w => {
      // Keep only objects with valid addresses
      return typeof w === 'object' && 
             w !== null && 
             w.address && 
             w.address !== 'undefined' && 
             w.address !== '';
    });

    console.log('\nValid wallets:', JSON.stringify(validWallets, null, 2));

    // Update the user with only valid wallets
    const result = await usersCollection.updateOne(
      { _id: new mongoose.Types.ObjectId(salUserId) },
      { $set: { walletAddresses: validWallets } }
    );

    console.log(`\nModified ${result.modifiedCount} user(s)\n`);

    // Verify
    const updatedUser = await usersCollection.findOne({ _id: new mongoose.Types.ObjectId(salUserId) });
    console.log('=== Current Wallets ===');
    console.log(`Total: ${updatedUser.walletAddresses?.length || 0}`);
    if (updatedUser.walletAddresses) {
      updatedUser.walletAddresses.forEach((w, i) => {
        console.log(`${i + 1}. ${w.address} (primary: ${w.isPrimary})`);
      });
    }

    console.log('\n✓ Cleanup complete!');

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

cleanWallets();
