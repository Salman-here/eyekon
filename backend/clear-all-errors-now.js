const mongoose = require('mongoose');

async function clearErrors() {
  try {
    const uri = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';
    await mongoose.connect(uri, { readPreference: 'primary' });
    console.log('Connected\n');

    const db = mongoose.connection.db;
    const collection = db.collection('blockchainsync');
    
    // Update ALL records to clear errors and set to active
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
    
    console.log(`Updated ${result.modifiedCount} records`);
    console.log('All contracts set to ACTIVE with no errors\n');
    
    // Verify
    const docs = await collection.find({}).toArray();
    for (const doc of docs) {
      console.log(`${doc.contractType}: ${doc.status}, block ${doc.lastSyncedBlock}`);
    }
    
    await mongoose.disconnect();
    console.log('\n✅ Done! All contracts will sync on next cycle (45s)');
  } catch (error) {
    console.error('Error:', error.message);
  }
}

clearErrors();
