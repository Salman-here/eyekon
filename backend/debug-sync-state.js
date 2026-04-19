const mongoose = require('mongoose');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';

async function checkSyncState() {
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

    const address = '0x4b4948c485c7C3D1C24E7feA8e937909b36288f5';
    
    console.log(`Searching for address: ${address}`);
    const exact = await BlockchainSync.findOne({ contractAddress: address });
    console.log('Exact match:', exact);
    
    console.log('\nSearching case-insensitive:');
    const caseInsensitive = await BlockchainSync.findOne({ 
      contractAddress: new RegExp(`^${address}$`, 'i') 
    });
    console.log('Case-insensitive match:', caseInsensitive);
    
    console.log('\nAll records:');
    const all = await BlockchainSync.find({});
    all.forEach(record => {
      console.log(`Address: ${record.contractAddress}, Block: ${record.lastSyncedBlock}`);
    });

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

checkSyncState();
