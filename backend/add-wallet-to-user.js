// Quick script to add wallet address to user for testing
const mongoose = require('mongoose');
require('dotenv').config();

const userId = process.argv[2];
const walletAddress = process.argv[3];

if (!userId || !walletAddress) {
  console.error('Usage: node add-wallet-to-user.js <userId> <walletAddress>');
  process.exit(1);
}

const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  console.error('MONGODB_URI not found in environment');
  process.exit(1);
}

mongoose.connect(mongoUri)
  .then(async () => {
    const User = mongoose.model('User', new mongoose.Schema({}, { strict: false }), 'users');
    
    const result = await User.updateOne(
      { _id: new mongoose.Types.ObjectId(userId) },
      { 
        $set: { 
          walletAddress: walletAddress.toLowerCase(),
          walletAddresses: [{
            address: walletAddress.toLowerCase(),
            isPrimary: true,
            connectedAt: new Date()
          }]
        } 
      }
    );
    
    console.log(`Updated ${result.modifiedCount} user(s)`);
    
    await mongoose.disconnect();
    process.exit(0);
  })
  .catch(err => {
    console.error('Error:', err.message);
    process.exit(1);
  });
