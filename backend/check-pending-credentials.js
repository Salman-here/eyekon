/**
 * Check pending credentials
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI;

const CredentialSchema = new mongoose.Schema({}, { strict: false, collection: 'credentials' });

async function checkPendingCredentials() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected\n');

    const Credential = mongoose.model('Credential', CredentialSchema);
    
    const pendingCredentials = await Credential.find({
      blockchainSyncStatus: 'pending'
    }).sort({ createdAt: -1 }).limit(10);
    
    console.log(`Found ${pendingCredentials.length} pending credentials\n`);

    for (const cred of pendingCredentials) {
      console.log(`Credential: ${cred._id}`);
      console.log(`  Status: ${cred.status}`);
      console.log(`  Blockchain Status: ${cred.blockchainSyncStatus}`);
      console.log(`  Transaction Hash: ${cred.transactionHash || 'N/A'}`);
      console.log(`  Credential Hash: ${cred.credentialHash || 'N/A'}`);
      console.log(`  Created: ${cred.createdAt}`);
      console.log(`  Block Number: ${cred.blockNumber || 'N/A'}`);
      console.log('');
    }

    await mongoose.disconnect();
    process.exit(0);

  } catch (error) {
    console.error('❌ Error:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

checkPendingCredentials();
