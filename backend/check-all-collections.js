const mongoose = require('mongoose');

async function checkAll() {
  try {
    const uri = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';
    await mongoose.connect(uri, { readPreference: 'primary' });
    console.log('Connected\n');

    const db = mongoose.connection.db;
    
    const syncCollections = [
      'blockchain_syncs',
      'blockchainssyncss',
      'blockchainsync',
      'blockchainsyncs',
      'blockchainsyncstates'
    ];
    
    for (const collName of syncCollections) {
      try {
        const coll = db.collection(collName);
        const count = await coll.countDocuments();
        console.log(`${collName}: ${count} documents`);
        
        if (count > 0) {
          const docs = await coll.find({}).limit(5).toArray();
          for (const doc of docs) {
            console.log(`  - ${doc.contractType}: ${doc.status}, block ${doc.lastSyncedBlock}`);
          }
        }
        console.log('');
      } catch (err) {
        console.log(`${collName}: doesn't exist\n`);
      }
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
  }
}

checkAll();
