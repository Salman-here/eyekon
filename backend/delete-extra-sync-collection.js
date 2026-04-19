const mongoose = require('mongoose');
require('dotenv').config();

async function deleteExtra() {
  try {
    console.log('🗑️  Deleting extra sync collection: blockchainssyncs\n');
    
    const uri = process.env.MONGODB_URI;
    await mongoose.connect(uri, { readPreference: 'primary' });
    console.log('✅ Connected to MongoDB\n');

    const db = mongoose.connection.db;
    
    // Check both collections
    console.log('📋 Checking collections:\n');
    
    try {
      const wrongColl = db.collection('blockchainssyncs');
      const wrongCount = await wrongColl.countDocuments();
      console.log(`   blockchainssyncs (WRONG): ${wrongCount} documents`);
      
      if (wrongCount > 0) {
        const docs = await wrongColl.find({}).toArray();
        for (const doc of docs) {
          console.log(`      - ${doc.contractType}: ${doc.status}, block ${doc.lastSyncedBlock}`);
        }
      }
    } catch (err) {
      console.log('   blockchainssyncs: does not exist');
    }
    
    console.log('');
    
    try {
      const correctColl = db.collection('blockchainsyncs');
      const correctCount = await correctColl.countDocuments();
      console.log(`   blockchainsyncs (CORRECT): ${correctCount} documents`);
      
      if (correctCount > 0) {
        const docs = await correctColl.find({}).toArray();
        for (const doc of docs) {
          console.log(`      - ${doc.contractType}: ${doc.status}, block ${doc.lastSyncedBlock}`);
        }
      }
    } catch (err) {
      console.log('   blockchainsyncs: does not exist');
    }
    
    console.log('\n' + '='.repeat(80));
    
    // Delete the wrong one
    try {
      await db.dropCollection('blockchainssyncs');
      console.log('\n✅ Deleted: blockchainssyncs (the extra one with double s)\n');
    } catch (err) {
      if (err.message.includes('ns not found')) {
        console.log('\n⏭️  blockchainssyncs does not exist (already deleted)\n');
      } else {
        console.log(`\n❌ Error: ${err.message}\n`);
      }
    }
    
    console.log('='.repeat(80));
    console.log('\n✅ Done! Only blockchainsyncs remains (the correct one)\n');
    
    await mongoose.disconnect();
    console.log('✅ Disconnected from MongoDB');

  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

deleteExtra();
