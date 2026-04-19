require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon-credential-hub';

async function checkIdentity() {
  try {
    await mongoose.connect(MONGODB_URI);
    
    const identityId = process.argv[2] || '697be29e26deb9ca7017ed23';
    
    const collection = mongoose.connection.db.collection('identities');
    const identity = await collection.findOne({ _id: new mongoose.Types.ObjectId(identityId) });
    
    console.log('\n=== Identity Details ===\n');
    console.log('ID:', identity._id.toString());
    console.log('Name:', identity.name);
    console.log('Blockchain Sync Status:', identity.blockchainSyncStatus);
    console.log('Blockchain Identity ID:', identity.blockchainIdentityId);
    console.log('Blockchain Created At:', identity.blockchainCreatedAt);
    console.log('IPFS Hash:', identity.ipfsHash);
    console.log('Supply:', identity.supply);
    console.log('Max Supply:', identity.maxSupply);
    console.log('Price:', identity.price);
    console.log('Is Free:', identity.isFree);
    
    if (identity.blockchainSyncError) {
      console.log('\n❌ Sync Error:', identity.blockchainSyncError);
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkIdentity();
