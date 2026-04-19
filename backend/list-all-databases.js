const mongoose = require('mongoose');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';

async function listDatabases() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB\n');

    // List all databases
    const admin = mongoose.connection.db.admin();
    const { databases } = await admin.listDatabases();
    
    console.log('Available databases:');
    databases.forEach(db => {
      console.log(`  - ${db.name} (${(db.sizeOnDisk / 1024 / 1024).toFixed(2)} MB)`);
    });
    
    // Check current database
    console.log(`\nCurrent database: ${mongoose.connection.db.databaseName}`);
    
    // List collections in current database
    const collections = await mongoose.connection.db.listCollections().toArray();
    console.log(`\nCollections in ${mongoose.connection.db.databaseName}:`);
    collections.forEach(coll => {
      console.log(`  - ${coll.name}`);
    });

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

listDatabases();
