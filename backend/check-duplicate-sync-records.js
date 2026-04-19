/**
 * Check for Duplicate Blockchain Sync Records
 */

require('dotenv').config();
const mongoose = require('mongoose');

async function checkDuplicates() {
  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const db = mongoose.connection.db;
    const syncCollection = db.collection('blockchainsyncs');

    // Get all sync records
    const allRecords = await syncCollection.find({}).toArray();
    
    console.log(`📊 Total sync records: ${allRecords.length}\n`);

    // Group by contract address
    const byAddress = {};
    allRecords.forEach(record => {
      const addr = record.contractAddress.toLowerCase();
      if (!byAddress[addr]) {
        byAddress[addr] = [];
      }
      byAddress[addr].push(record);
    });

    console.log('═══════════════════════════════════════════════════════');
    console.log('Sync Records by Contract:');
    console.log('═══════════════════════════════════════════════════════\n');

    let hasDuplicates = false;

    for (const [address, records] of Object.entries(byAddress)) {
      console.log(`Contract: ${address}`);
      console.log(`   Records: ${records.length}`);
      
      if (records.length > 1) {
        hasDuplicates = true;
        console.log('   ⚠️  DUPLICATE DETECTED!\n');
        
        records.forEach((record, index) => {
          console.log(`   Record ${index + 1}:`);
          console.log(`      ID: ${record._id}`);
          console.log(`      Type: ${record.contractType}`);
          console.log(`      Last Block: ${record.lastSyncedBlock}`);
          console.log(`      Status: ${record.status}`);
          console.log(`      Created: ${record.createdAt}`);
          console.log('');
        });
      } else {
        const record = records[0];
        console.log(`   Type: ${record.contractType}`);
        console.log(`   Last Block: ${record.lastSyncedBlock}`);
        console.log(`   Status: ${record.status}\n`);
      }
    }

    if (hasDuplicates) {
      console.log('═══════════════════════════════════════════════════════');
      console.log('🔧 Cleaning up duplicates...');
      console.log('═══════════════════════════════════════════════════════\n');

      for (const [address, records] of Object.entries(byAddress)) {
        if (records.length > 1) {
          // Keep the record with the highest lastSyncedBlock
          records.sort((a, b) => b.lastSyncedBlock - a.lastSyncedBlock);
          const keepRecord = records[0];
          const deleteRecords = records.slice(1);

          console.log(`Contract: ${address}`);
          console.log(`   Keeping: ${keepRecord._id} (block ${keepRecord.lastSyncedBlock})`);
          
          for (const record of deleteRecords) {
            await syncCollection.deleteOne({ _id: record._id });
            console.log(`   Deleted: ${record._id} (block ${record.lastSyncedBlock})`);
          }
          console.log('');
        }
      }

      console.log('✅ Duplicates cleaned up!\n');
    } else {
      console.log('✅ No duplicates found!\n');
    }

    // Show final state
    const finalRecords = await syncCollection.find({}).toArray();
    console.log('═══════════════════════════════════════════════════════');
    console.log('Final Sync State:');
    console.log('═══════════════════════════════════════════════════════\n');

    for (const record of finalRecords) {
      console.log(`${record.contractType}:`);
      console.log(`   Block: ${record.lastSyncedBlock}`);
      console.log(`   Status: ${record.status}\n`);
    }

  } catch (error) {
    console.error('❌ Error:', error);
    throw error;
  } finally {
    await mongoose.connection.close();
    console.log('🔌 Database connection closed');
  }
}

// Run the check
checkDuplicates()
  .then(() => {
    console.log('\n✅ Check completed successfully!');
    process.exit(0);
  })
  .catch((error) => {
    console.error('\n❌ Check failed:', error);
    process.exit(1);
  });
