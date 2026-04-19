/**
 * Inspect wallet data structure
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

async function inspectWallets() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const db = mongoose.connection.db;
    const usersCollection = db.collection('users');

    const salUserId = '697a2c5c35873607a81668e1';

    const user = await usersCollection.findOne({ _id: new mongoose.Types.ObjectId(salUserId) });
    
    console.log('=== Full Wallet Data ===');
    console.log(JSON.stringify(user.walletAddresses, null, 2));

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

inspectWallets();
