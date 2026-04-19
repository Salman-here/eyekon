const mongoose = require('mongoose');

const MONGODB_URI = 'mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon';

// Contract addresses from .env
const ACCESS_CONTROL_ADDRESS = '0x4b4948c485c7C3D1C24E7feA8e937909b36288f5';
const IDENTITY_NFT_ADDRESS = '0x54a8bAFf5d89F2672E2deB90e4d28E67fB8B83d5';
const CREDENTIAL_REGISTRY_ADDRESS = '0x7d0e97CA4c1313f6185BF670A2A2AD731AD02eAE';
const TIMELINE_ADDRESS = '0x36432D561763D9f0A7bd7D4fBEA856e6E333D287';
const PAYMENT_SPLITTER_ADDRESS = '0x940FF0dbA07941551Dc7ae12E299495072569Bb9';

async function initializeSync() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('Connected to MongoDB');

    const BlockchainSync = mongoose.model('BlockchainSync', new mongoose.Schema({
      contractAddress: String,
      contractType: String,
      lastSyncedBlock: Number,
      status: String,
      totalEventsSynced: Number,
      lastError: String,
      lastErrorAt: Date,
      lastBlockHash: String,
    }, { collection: 'blockchainsync' }));

    const contracts = [
      { address: ACCESS_CONTROL_ADDRESS, type: 'AccessControl' },
      { address: IDENTITY_NFT_ADDRESS, type: 'IdentityNFT' },
      { address: CREDENTIAL_REGISTRY_ADDRESS, type: 'CredentialRegistry' },
      { address: TIMELINE_ADDRESS, type: 'Timeline' },
      { address: PAYMENT_SPLITTER_ADDRESS, type: 'PaymentSplitter' },
    ];

    console.log('\n=== INITIALIZING BLOCKCHAIN SYNC STATE ===\n');

    for (const contract of contracts) {
      const existing = await BlockchainSync.findOne({ contractAddress: contract.address });
      
      if (existing) {
        console.log(`✓ ${contract.type} already initialized (last block: ${existing.lastSyncedBlock})`);
      } else {
        // Start from block 0 to catch all historical events
        await BlockchainSync.create({
          contractAddress: contract.address,
          contractType: contract.type,
          lastSyncedBlock: 0,
          status: 'active',
          totalEventsSynced: 0,
        });
        console.log(`✓ ${contract.type} initialized (starting from block 0)`);
      }
    }

    console.log('\n=== SYNC STATE INITIALIZED ===\n');

    // Show current state
    const syncStates = await BlockchainSync.find({});
    for (const state of syncStates) {
      console.log(`${state.contractType}: Block ${state.lastSyncedBlock}, Status: ${state.status}`);
    }

    await mongoose.disconnect();
    console.log('\nDone!');
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

initializeSync();
