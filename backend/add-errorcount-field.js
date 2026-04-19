require('dotenv').config();
const mongoose = require('mongoose');

async function addErrorCountField() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    const db = mongoose.connection.db;
    const collection = db.collection('blockchainssyncs');

    // Add errorCount field to all documents that don't have it
    const result = await collection.updateMany(
      { errorCount: { $exists: false } },
      { $set: { errorCount: 0 } }
    );

    console.log(`✅ Updated ${result.modifiedCount} documents with errorCount field`);

    // Show current state
    const allDocs = await collection.find({}).toArray();
    console.log('\n📊 Current Sync States:');
    console.log('='.repeat(80));
    
    for (const doc of allDocs) {
      console.log(`\n${doc.contractType}:`);
      console.log(`  Status: ${doc.status}`);
      console.log(`  Error Count: ${doc.errorCount || 0}`);
      console.log(`  Last Block: ${doc.lastSyncedBlock}`);
      if (doc.lastError) {
        console.log(`  Last Error: ${doc.lastError.substring(0, 100)}...`);
      }
    }

    await mongoose.disconnect();
    console.log('\n✅ Migration complete');
  } catch (error) {
    console.error('❌ Error:', error);
    process.exit(1);
  }
}

addErrorCountField();
