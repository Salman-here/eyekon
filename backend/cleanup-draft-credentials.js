/**
 * Cleanup script to remove orphaned draft credentials
 * Run with: node cleanup-draft-credentials.js
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI;

const credentialSchema = new mongoose.Schema({}, { strict: false, collection: 'credentials' });
const Credential = mongoose.model('Credential', credentialSchema);

async function cleanupDraftCredentials() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    // Find all draft credentials
    const draftCredentials = await Credential.find({ status: 'draft' });
    
    console.log(`Found ${draftCredentials.length} draft credentials\n`);

    if (draftCredentials.length === 0) {
      console.log('No draft credentials to clean up');
      return;
    }

    // Show details
    for (const cred of draftCredentials) {
      console.log('Draft Credential:');
      console.log(`  ID: ${cred._id}`);
      console.log(`  Recipient: ${cred.recipientAddress}`);
      console.log(`  Status: ${cred.status}`);
      console.log(`  Blockchain Status: ${cred.blockchainSyncStatus}`);
      console.log(`  Created: ${cred.createdAt}`);
      console.log(`  Prepared At: ${cred.preparedAt}`);
      console.log('');
    }

    // Ask for confirmation
    const readline = require('readline').createInterface({
      input: process.stdin,
      output: process.stdout
    });

    readline.question(`Delete all ${draftCredentials.length} draft credentials? (yes/no): `, async (answer) => {
      if (answer.toLowerCase() === 'yes') {
        const result = await Credential.deleteMany({ status: 'draft' });
        console.log(`\n✅ Deleted ${result.deletedCount} draft credentials`);
      } else {
        console.log('\n❌ Cleanup cancelled');
      }
      
      readline.close();
      await mongoose.disconnect();
      process.exit(0);
    });

  } catch (error) {
    console.error('Error:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

cleanupDraftCredentials();
