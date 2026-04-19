/**
 * Find which user account owns a specific wallet
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

async function findWalletOwner() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    const walletAddress = '0xe6dfcdfec1c431d77c046d3';

    console.log(`Searching for wallet: ${walletAddress}\n`);

    // Search for users with this wallet (case-insensitive)
    const users = await usersCollection.find({
      $or: [
        { walletAddresses: { $regex: new RegExp(walletAddress, 'i') } },
        { 'walletAddresses.address': { $regex: new RegExp(walletAddress, 'i') } }
      ]
    }).toArray();

    if (users.length === 0) {
      console.log('❌ Wallet not found in any user account');
    } else {
      console.log(`✅ Found ${users.length} user(s) with this wallet:\n`);
      
      users.forEach((user, index) => {
        console.log(`--- User ${index + 1} ---`);
        console.log(`User ID: ${user._id}`);
        console.log(`Email: ${user.email || 'N/A'}`);
        console.log(`Username: ${user.username || 'N/A'}`);
        console.log(`Wallet Addresses:`, JSON.stringify(user.walletAddresses, null, 2));
        console.log('');
      });
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected from MongoDB');
  }
}

findWalletOwner();
