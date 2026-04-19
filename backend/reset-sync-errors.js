require('dotenv').config();
const mongoose = require('mongoose');

const BlockchainSyncSchema = new mongoose.Schema({
  contractName: { type: String, required: true, unique: true },
  lastProcessedBlock: { type: Number, required: true },
  status: { type: String, enum: ['syncing', 'synced', 'error', 'active'], default: 'syncing' },
  lastSyncedAt: { type: Date },
  errorMessage: { type: String },
  errorCount: { type: Number, default: 0 },
}, { timestamps: true });

async function resetSyncErrors() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected!');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema, 'blockchainsyncs');

    // Find all error states
    const errorStates = await BlockchainSync.find({ status: 'error' });
    console.log(`\nFound ${errorStates.length} contracts in error state:`);
    errorStates.forEach(state => {
      console.log(`  - ${state.contractName}: block ${state.lastProcessedBlock}, error: ${state.errorMessage}`);
    });

    if (errorStates.length === 0) {
      console.log('\n✅ No contracts in error state!');
      
      // Show all states
      const allStates = await BlockchainSync.find({});
      console.log('\nCurrent sync states:');
      allStates.forEach(state => {
        console.log(`  - ${state.contractName}: block ${state.lastProcessedBlock}, status: ${state.status}`);
      });
    } else {
      // Reset all to syncing status
      const result = await BlockchainSync.updateMany(
        { status: 'error' },
        { 
          $set: { 
            status: 'syncing',
            errorMessage: null,
            errorCount: 0,
            lastSyncedAt: new Date()
          }
        }
      );

      console.log(`\n✅ Reset ${result.modifiedCount} contracts to syncing status`);

      // Show updated states
      const updatedStates = await BlockchainSync.find({});
      console.log('\nUpdated sync states:');
      updatedStates.forEach(state => {
        console.log(`  - ${state.contractName}: block ${state.lastProcessedBlock}, status: ${state.status}`);
      });
    }

    await mongoose.disconnect();
    console.log('\n✅ Done! Blockchain sync should resume on next cycle.');
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

resetSyncErrors();
