const mongoose = require('mongoose');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';

async function checkOrganizations() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');

    const Organization = mongoose.model('Organization', new mongoose.Schema({}, { strict: false, collection: 'organizations' }));
    
    const orgs = await Organization.find({}).sort({ createdAt: -1 }).limit(10);
    
    console.log('\n=== RECENT ORGANIZATIONS ===\n');
    for (const org of orgs) {
      console.log(`Name: ${org.name}`);
      console.log(`ID: ${org._id}`);
      console.log(`Owner: ${org.owner}`);
      console.log(`Blockchain Org ID: ${org.blockchainOrgId || 'NOT SET'}`);
      console.log(`Blockchain Sync Status: ${org.blockchainSyncStatus || 'NOT SET'}`);
      console.log(`Transaction Hash: ${org.blockchainTransactionHash || 'NOT SET'}`);
      console.log(`Created: ${org.createdAt}`);
      console.log('---');
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkOrganizations();
