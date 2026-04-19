const mongoose = require('mongoose');

async function fixCorrectCollection() {
  try {
    const uri = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';
    await mongoose.connect(uri, { readPreference: 'primary' });
    console.log('🔧 Fixing the CORRECT collection: blockchainsyncs\n');

    const db = mongoose.connection.db;
    const collection = db.collection('blockchainsyncs'); // PLURAL!
    
    // Update ALL records to active with no errors
    const result = await collection.updateMany(
      {},
      {
        $set: {
          status: 'active',
          errorCount: 0,
          lastError: null,
          lastErrorAt: null
        }
      }
    );
    
    console.log(`✅ Updated ${result.modifiedCount} records in blockchainsyncs\n`);
    
    // Verify
    const docs = await collection.find({}).toArray();
    console.log('Current state:');
    for (const doc of docs) {
      console.log(`  ${doc.contractType}: ${doc.status}, block ${doc.lastSyncedBlock}, errors: ${doc.errorCount || 0}`);
    }
    
    await mongoose.disconnect();
    console.log('\n✅ Done! Restart Heroku now:');
    console.log('   heroku restart -a eyekon');
  } catch (error) {
    console.error('Error:', error.message);
  }
}

fixCorrectCollection();
