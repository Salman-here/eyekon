const mongoose = require('mongoose');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';

async function checkDuplicates() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB\n');

    const BlockchainSync = mongoose.model('BlockchainSync', new mongoose.Schema({
      contractAddress: String,
      contractType: String,
      lastSyncedBlock: Number,
      status: String,
      totalEventsSynced: Number,
    }), 'blockchainsync');

    const addresses = [
      '0x4b4948c485c7C3D1C24E7feA8e937909b36288f5', // AccessControl
      '0x54a8bAFf5d89F2672E2deB90e4d28E67fB8B83d5', // IdentityNFT
      '0x7d0e97CA4c1313f6185BF670A2A2AD731AD02eAE', // CredentialRegistry
      '0x36432D561763D9f0A7bd7D4fBEA856e6E333D287', // Timeline
      '0x940FF0dbA07941551Dc7ae12E299495072569Bb9', // PaymentSplitter
    ];

    for (const address of addresses) {
      console.log(`\nChecking ${address}:`);
      const records = await BlockchainSync.find({ contractAddress: address });
      console.log(`Found ${records.length} record(s)`);
      
      records.forEach((record, index) => {
        console.log(`  Record ${index + 1}:`);
        console.log(`    _id: ${record._id}`);
        console.log(`    contractType: ${record.contractType}`);
        console.log(`    lastSyncedBlock: ${record.lastSyncedBlock}`);
        console.log(`    status: ${record.status}`);
      });
    }

    console.log('\n\nAll records in collection:');
    const all = await BlockchainSync.find({}).sort({ createdAt: 1 });
    console.log(`Total: ${all.length} records\n`);
    
    all.forEach((record, index) => {
      console.log(`${index + 1}. ${record.contractType} (${record.contractAddress})`);
      console.log(`   Block: ${record.lastSyncedBlock}, Status: ${record.status}, ID: ${record._id}`);
    });

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkDuplicates();
