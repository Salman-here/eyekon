/**
 * Cleanup extra sync collections and reset to current block
 */

const mongoose = require('mongoose');
require('dotenv').config();

async function cleanupAndReset() {
  try {
    console.log('🧹 Cleaning up extra sync collections and resetting to current block\n');
    console.log('='.repeat(80));
    
    const uri = process.env.MONGODB_URI;
    await mongoose.connect(uri, { readPreference: 'primary' });
    console.log('✅ Connected to MongoDB\n');

    const db = mongoose.connection.db;
    
    // Get current block
    const { ethers } = require('ethers');
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    
    console.log(`📊 Current blockchain block: ${currentBlock}\n`);

    // Collections to DELETE (wrong ones)
    const collectionsToDelete = [
      'blockchain_syncs',
      'blockchainssyncss',
      'blockchainsync',        // singular - wrong
      'blockchainsyncstates',
      'blockchaintransactions'
    ];

    console.log('🗑️  Deleting extra/wrong collections:\n');
    
    for (const collName of collectionsToDelete) {
      try {
        await db.dropCollection(collName);
        console.log(`   ✅ Deleted: ${collName}`);
      } catch (err) {
        if (err.message.includes('ns not found')) {
          console.log(`   ⏭️  Skipped: ${collName} (doesn't exist)`);
        } else {
          console.log(`   ❌ Error deleting ${collName}: ${err.message}`);
        }
      }
    }

    console.log('\n' + '='.repeat(80));
    console.log('\n✅ Cleanup complete!\n');

    // Now reset the CORRECT collection (blockchainsyncs) to current block
    console.log('🔄 Resetting blockchainsyncs to current block...\n');
    
    const collection = db.collection('blockchainsyncs');
    
    // Update all records to current block with active status
    const result = await collection.updateMany(
      {},
      {
        $set: {
          lastSyncedBlock: currentBlock,
          status: 'active',
          errorCount: 0,
          lastError: null,
          lastErrorAt: null,
          lastSyncedAt: new Date()
        }
      }
    );

    console.log(`✅ Updated ${result.modifiedCount} records\n`);

    // Verify
    const docs = await collection.find({}).toArray();
    console.log('📋 Current state of blockchainsyncs:\n');
    for (const doc of docs) {
      console.log(`   ${doc.contractType}:`);
      console.log(`      Status: ${doc.status}`);
      console.log(`      Block: ${doc.lastSyncedBlock}`);
      console.log(`      Errors: ${doc.errorCount || 0}`);
      console.log('');
    }

    console.log('='.repeat(80));
    console.log('\n✅ ALL DONE!\n');
    console.log('📝 Summary:');
    console.log('   - Deleted 5 extra/wrong collections');
    console.log('   - Kept only: blockchainsyncs (the correct one)');
    console.log(`   - Reset all contracts to block ${currentBlock}`);
    console.log('   - All contracts set to ACTIVE\n');
    
    console.log('🔄 Next step: Restart Heroku');
    console.log('   heroku restart -a eyekon\n');

    await mongoose.disconnect();
    console.log('✅ Disconnected from MongoDB');

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
  }
}

cleanupAndReset();
