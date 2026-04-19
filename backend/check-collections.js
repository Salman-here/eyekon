const mongoose = require('mongoose');

async function checkCollections() {
  try {
    await mongoose.connect('mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon');
    
    const collections = await mongoose.connection.db.listCollections().toArray();
    
    console.log('Available collections:');
    collections.forEach(col => {
      console.log('  -', col.name);
    });
    
    // Check for blockchain sync related collections
    const blockchainCollections = collections.filter(c => c.name.toLowerCase().includes('blockchain') || c.name.toLowerCase().includes('sync'));
    
    if (blockchainCollections.length > 0) {
      console.log('\nBlockchain/Sync related collections:');
      for (const col of blockchainCollections) {
        console.log(`\n  ${col.name}:`);
        const Model = mongoose.model(col.name, new mongoose.Schema({}, { strict: false }), col.name);
        const count = await Model.countDocuments();
        console.log(`    Documents: ${count}`);
        
        if (count > 0 && count < 10) {
          const docs = await Model.find().limit(5);
          console.log('    Sample:', JSON.stringify(docs[0], null, 2));
        }
      }
    }
    
  } catch (error) {
    console.error('Error:', error.message);
  } finally {
    await mongoose.disconnect();
  }
}

checkCollections();
