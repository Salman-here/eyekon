/**
 * Unlink a wallet from all user accounts
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

async function unlinkWallet() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    const walletAddress = '0xe6dfcdfec1c431d77c046d3d2a3cedce27407541';

    console.log(`Unlinking wallet: ${walletAddress}\n`);

    // First, remove string format wallets
    const result1 = await usersCollection.updateMany(
      { walletAddresses: walletAddress },
      { $pull: { walletAddresses: walletAddress } }
    );

    // Then, remove object format wallets
    const result2 = await usersCollection.updateMany(
      { 'walletAddresses.address': walletAddress },
      { $pull: { walletAddresses: { address: walletAddress } } }
    );

    const totalModified = result1.modifiedCount + result2.modifiedCount;

    console.log(`✅ Modified ${totalModified} user account(s)\n`);

    // Verify - search again
    const remainingUsers = await usersCollection.find({
      $or: [
        { walletAddresses: walletAddress },
        { 'walletAddresses.address': walletAddress }
      ]
    }).toArray();

    if (remainingUsers.length === 0) {
      console.log('✅ Wallet successfully unlinked from all accounts');
    } else {
      console.log(`⚠️  Wallet still found in ${remainingUsers.length} account(s)`);
      remainingUsers.forEach((user, index) => {
        console.log(`\n--- User ${index + 1} ---`);
        console.log(`User ID: ${user._id}`);
        console.log(`Email: ${user.email}`);
        console.log(`Wallets:`, JSON.stringify(user.walletAddresses, null, 2));
      });
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

unlinkWallet();
