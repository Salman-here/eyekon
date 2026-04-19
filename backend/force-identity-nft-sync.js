require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon-credential-hub';

async function forceSync() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const collection = mongoose.connection.db.collection('blockchainsyncs');
    
    // Get current IdentityNFT sync state
    const identityNFTSync = await collection.findOne({ contractType: 'IdentityNFT' });
    console.log('Current IdentityNFT sync state:');
    console.log(`  Last Synced Block: ${identityNFTSync.lastSyncedBlock}`);
    console.log(`  Status: ${identityNFTSync.status}\n`);

    // Update to force sync from a more recent block
    // The transaction is at block 33045614, so let's sync from 33045600
    const targetBlock = 33045600;
    
    console.log(`Updating IdentityNFT sync to start from block ${targetBlock}...\n`);
    
    const result = await collection.updateOne(
      { contractType: 'IdentityNFT' },
      {
        $set: {
          lastSyncedBlock: targetBlock,
          status: 'active',
          lastError: null,
          lastErrorAt: null,
          updatedAt: new Date()
        }
      }
    );

    console.log(`✅ Updated: ${result.modifiedCount} document(s)`);
    console.log('\n💡 The sync service will process blocks starting from', targetBlock, 'on the next cycle');
    console.log('   This should pick up the IdentityCreated event at block 33045614');

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

forceSync();
