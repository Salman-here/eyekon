require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon-credential-hub';

async function checkAllSyncCollections() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const collections = [
      'blockchainssyncs',
      'blockchainsyncs',
      'blockchain_syncs',
      'blockchainsync',
      'blockchainsyncstates'
    ];

    for (const collectionName of collections) {
      console.log(`\n=== Checking collection: ${collectionName} ===`);
      
      try {
        const collection = mongoose.connection.db.collection(collectionName);
        const count = await collection.countDocuments();
        console.log(`Documents: ${count}`);
        
        if (count > 0) {
          const docs = await collection.find({}).limit(10).toArray();
          console.log('\nSample documents:');
          docs.forEach((doc, idx) => {
            console.log(`\n${idx + 1}. ${doc.contractType || 'Unknown'}`);
            console.log(`   Address: ${doc.contractAddress}`);
            console.log(`   Status: ${doc.status}`);
            console.log(`   Last Block: ${doc.lastSyncedBlock}`);
            console.log(`   Events: ${doc.totalEventsSynced || 0}`);
            if (doc.lastError) {
              console.log(`   ❌ Error: ${doc.lastError}`);
            }
          });
        }
      } catch (err) {
        console.log(`   Error: ${err.message}`);
      }
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

checkAllSyncCollections();
