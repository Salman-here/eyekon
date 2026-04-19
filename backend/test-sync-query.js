const mongoose = require('mongoose');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';

// Define schema exactly as in the application
const BlockchainSyncSchema = new mongoose.Schema({
  contractAddress: { type: String, required: true, unique: true, index: true },
  contractType: { 
    type: String, 
    required: true,
    enum: ['IdentityNFT', 'CredentialRegistry', 'AccessControl', 'Timeline', 'PaymentSplitter']
  },
  lastSyncedBlock: { type: Number, required: true, default: 0 },
  lastBlockHash: { type: String },
  status: { type: String, required: true, default: 'active', enum: ['active', 'paused', 'error'] },
  lastSyncedAt: { type: Date },
  lastError: { type: String },
  lastErrorAt: { type: Date },
  totalEventsSynced: { type: Number, required: true, default: 0 },
  metadata: { type: Object }
}, { timestamps: true });

async function testQuery() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB\n');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema, 'blockchainsync');

    const address = '0x4b4948c485c7C3D1C24E7feA8e937909b36288f5';
    
    console.log(`Testing query for: ${address}\n`);
    
    const result = await BlockchainSync.findOne({ contractAddress: address });
    
    console.log('Query result:');
    console.log('- contractAddress:', result?.contractAddress);
    console.log('- contractType:', result?.contractType);
    console.log('- lastSyncedBlock:', result?.lastSyncedBlock);
    console.log('- lastSyncedBlock type:', typeof result?.lastSyncedBlock);
    console.log('- status:', result?.status);
    console.log('- totalEventsSynced:', result?.totalEventsSynced);
    
    console.log('\nFull document:');
    console.log(JSON.stringify(result, null, 2));

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

testQuery();
