const mongoose = require('mongoose');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';

async function resetStatus() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB\n');

    const BlockchainSync = mongoose.model('BlockchainSync', new mongoose.Schema({
      contractAddress: String,
      contractType: String,
      lastSyncedBlock: Number,
      status: String,
      totalEventsSynced: Number,
      lastError: String,
      lastErrorAt: Date,
    }), 'blockchainsync');

    console.log('Resetting all contracts to active status...\n');
    
    const result = await BlockchainSync.updateMany(
      {},
      {
        $set: { status: 'active' },
        $unset: { lastError: '', lastErrorAt: '' }
      }
    );

    console.log(`✅ Updated ${result.modifiedCount} records`);
    
    console.log('\nCurrent state:');
    const all = await BlockchainSync.find({});
    all.forEach(record => {
      console.log(`${record.contractType}: Block ${record.lastSyncedBlock}, Status: ${record.status}`);
    });

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

resetStatus();
