const mongoose = require('mongoose');
require('dotenv').config();

const identityId = process.argv[2];

if (!identityId) {
  console.error('Usage: node check-identity.js <identityId>');
  process.exit(1);
}

async function checkIdentity() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false }), 'identities');

    const identity = await Identity.findById(identityId);

    if (identity) {
      console.log('✅ Identity found:');
      console.log(`  Name: ${identity.name}`);
      console.log(`  Visibility: ${identity.visibility}`);
      console.log(`  Organization ID: ${identity.organizationId}`);
      console.log(`  Blockchain Sync Status: ${identity.blockchainSyncStatus}`);
      console.log(`  Supply: ${identity.supply}`);
      console.log(`  Max Supply: ${identity.maxSupply}`);
    } else {
      console.log('❌ Identity not found');
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkIdentity();
