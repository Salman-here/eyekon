/**
 * Force Reset Sync - Aggressive Fix
 * Drops and recreates all sync states
 */

const mongoose = require('mongoose');
require('dotenv').config();

async function forceReset() {
  try {
    console.log('🔧 FORCE RESET - Aggressive Sync Fix');
    console.log('='.repeat(80));
    console.log('\n🔍 Connecting to MongoDB...');
    
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    // Drop the entire collection and recreate
    console.log('🗑️  Dropping blockchainsync collection...');
    await mongoose.connection.db.dropCollection('blockchainsync').catch(() => {
      console.log('   Collection does not exist, will create new');
    });
    
    console.log('✅ Collection dropped\n');

    // Get current block
    const { ethers } = require('ethers');
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    const startBlock = currentBlock - 100;
    
    console.log(`📊 Current block: ${currentBlock}`);
    console.log(`🎯 Starting from: ${startBlock}\n`);

    // Create schema
    const BlockchainSyncSchema = new mongoose.Schema({
      contractAddress: String,
      contractType: String,
      lastSyncedBlock: Number,
      status: String,
      lastError: String,
      lastErrorAt: Date,
      errorCount: Number,
      lastSyncedAt: Date,
      totalEventsSynced: Number,
    });

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema, 'blockchainsync');

    // Create fresh sync states
    const contracts = [
      {
        address: process.env.ACCESS_CONTROL_ADDRESS,
        type: 'AccessControl',
      },
      {
        address: process.env.IDENTITY_NFT_ADDRESS,
        type: 'IdentityNFT',
      },
      {
        address: process.env.CREDENTIAL_REGISTRY_ADDRESS,
        type: 'CredentialRegistry',
      },
      {
        address: process.env.TIMELINE_ADDRESS,
        type: 'Timeline',
      },
      {
        address: process.env.PAYMENT_SPLITTER_ADDRESS,
        type: 'PaymentSplitter',
      },
    ];

    console.log('📝 Creating fresh sync states...\n');

    for (const contract of contracts) {
      await BlockchainSync.create({
        contractAddress: contract.address,
        contractType: contract.type,
        lastSyncedBlock: startBlock,
        status: 'active',
        totalEventsSynced: 0,
        errorCount: 0,
      });

      console.log(`✅ ${contract.type}`);
      console.log(`   Address: ${contract.address}`);
      console.log(`   Status: ACTIVE`);
      console.log(`   Starting block: ${startBlock}\n`);
    }

    console.log('='.repeat(80));
    console.log('\n✅ Fresh sync states created');
    console.log('✅ All contracts set to ACTIVE');
    console.log('✅ No errors, no cache\n');

    console.log('🔄 Now restart Heroku:');
    console.log('   heroku restart -a eyekon\n');

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
  } finally {
    await mongoose.disconnect();
    console.log('✅ Disconnected from MongoDB');
  }
}

forceReset();
