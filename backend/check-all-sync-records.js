const mongoose = require('mongoose');

async function checkAll() {
  try {
    const uri = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';
    await mongoose.connect(uri, { readPreference: 'primary' });
    console.log('Connected with PRIMARY read preference\n');

    const db = mongoose.connection.db;
    const collection = db.collection('blockchainsync');
    
    const docs = await collection.find({}).toArray();
    
    console.log(`Total documents: ${docs.length}\n`);
    
    // Group by contract type
    const byType = {};
    for (const doc of docs) {
      if (!byType[doc.contractType]) {
        byType[doc.contractType] = [];
      }
      byType[doc.contractType].push(doc);
    }
    
    for (const [type, records] of Object.entries(byType)) {
      console.log(`${type}: ${records.length} record(s)`);
      for (const rec of records) {
        console.log(`  ID: ${rec._id}`);
        console.log(`  Address: ${rec.contractAddress}`);
        console.log(`  Status: ${rec.status}`);
        console.log(`  Block: ${rec.lastSyncedBlock}`);
        console.log(`  Error: ${rec.lastError || 'none'}`);
        console.log('');
      }
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
  }
}

checkAll();
