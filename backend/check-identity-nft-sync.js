require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon-credential-hub';

async function checkIdentityNFTSync() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const collection = mongoose.connection.db.collection('blockchainsyncs');
    
    const identityNFTSync = await collection.findOne({ contractType: 'IdentityNFT' });
    
    console.log('=== IdentityNFT Sync State ===\n');
    console.log(JSON.stringify(identityNFTSync, null, 2));

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkIdentityNFTSync();
