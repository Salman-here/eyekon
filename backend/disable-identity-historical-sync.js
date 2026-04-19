/**
 * Disable Historical Sync for IdentityNFT
 * Set it to current block and keep it there
 */

require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');

async function disableHistoricalSync() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    console.log('🔗 Connecting to blockchain...');
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    console.log(`✅ Current block: ${currentBlock}\n`);

    const db = mongoose.connection.db;
    const syncCollection = db.collection('blockchainsyncs');

    // Find IdentityNFT contract
    const identityContract = await syncCollection.findOne({
      contractType: 'IdentityNFT'
    });

    if (!identityContract) {
      console.log('❌ IdentityNFT contract not found!\n');
      return;
    }

    console.log('📋 Current IdentityNFT state:');
    console.log(`   Last Synced Block: ${identityContract.lastSyncedBlock}`);
    console.log(`   Current Block: ${currentBlock}`);
    console.log(`   Blocks Behind: ${currentBlock - identityContract.lastSyncedBlock}\n`);

    console.log('🔧 Setting IdentityNFT to current block...\n');

    await syncCollection.updateOne(
      { _id: identityContract._id },
      {
        $set: {
          lastSyncedBlock: currentBlock,
          status: 'active',
          errorCount: 0,
          lastError: null,
          lastErrorAt: null,
          updatedAt: new Date()
        }
      }
    );

    console.log('✅ IdentityNFT synced to current block!\n');

    // Verify
    const updated = await syncCollection.findOne({
      contractType: 'IdentityNFT'
    });

    console.log('═══════════════════════════════════════════════════════');
    console.log('Updated IdentityNFT State:');
    console.log('═══════════════════════════════════════════════════════');
    console.log(`   Last Synced Block: ${updated.lastSyncedBlock}`);
    console.log(`   Current Block: ${currentBlock}`);
    console.log(`   Blocks Behind: ${currentBlock - updated.lastSyncedBlock}`);
    console.log(`   Status: ${updated.status}`);
    console.log('═══════════════════════════════════════════════════════\n');

    console.log('💡 IdentityNFT will now only sync NEW events going forward.');
    console.log('   Historical events from blocks 0-' + currentBlock + ' are skipped.\n');

  } catch (error) {
    console.error('❌ Error:', error);
    throw error;
  } finally {
    await mongoose.connection.close();
    console.log('🔌 Database connection closed');
  }
}

// Run the script
disableHistoricalSync()
  .then(() => {
    console.log('\n✅ Script completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Script failed:', error);
    process.exit(1);
  });
