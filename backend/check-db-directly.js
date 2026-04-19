const mongoose = require('mongoose');

async function checkDB() {
  try {
    // Connect to Heroku's database
    const uri = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';
    await mongoose.connect(uri);
    console.log('Connected to eyekon database\n');

    const db = mongoose.connection.db;
    const collection = db.collection('blockchainsync');
    
    const docs = await collection.find({}).toArray();
    
    console.log(`Found ${docs.length} documents:\n`);
    
    for (const doc of docs) {
      console.log(`${doc.contractType}:`);
      console.log(`  Status: ${doc.status}`);
      console.log(`  Block: ${doc.lastSyncedBlock}`);
      console.log(`  Error: ${doc.lastError || 'none'}`);
      console.log(`  ErrorCount: ${doc.errorCount || 0}`);
      console.log('');
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error.message);
  }
}

checkDB();
