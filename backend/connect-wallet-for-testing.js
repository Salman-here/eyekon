// Script to connect wallet address to user for testing
// Usage: node connect-wallet-for-testing.js <userId> <walletAddress>

const mongoose = require('mongoose');
require('dotenv').config();

const userId = process.argv[2];
const walletAddress = process.argv[3];

if (!userId || !walletAddress) {
  console.error('Usage: node connect-wallet-for-testing.js <userId> <walletAddress>');
  process.exit(1);
}

const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon-credential-hub';

mongoose.connect(mongoUri)
  .then(async () => {
    const User = mongoose.model('User', new mongoose.Schema({
      walletAddress: String,
      walletAddresses: [String]
    }), 'users');
    
    const user = await User.findByIdAndUpdate(
      userId,
      {
        walletAddress: walletAddress.toLowerCase(),
        $addToSet: { walletAddresses: walletAddress.toLowerCase() }
      },
      { new: true }
    );
    
    if (user) {
      console.log('✅ Wallet connected successfully');
      console.log(`   User ID: ${userId}`);
      console.log(`   Wallet: ${walletAddress}`);
    } else {
      console.error('❌ User not found');
      process.exit(1);
    }
    
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(err => {
    console.error('❌ Failed to connect wallet:', err.message);
    process.exit(1);
  });
