/**
 * Check Heroku Blockchain Sync Status
 * Run this to diagnose why sync is not working on Heroku
 */

const mongoose = require('mongoose');
require('dotenv').config();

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

async function checkSyncStatus() {
  try {
    console.log('🔍 Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema, 'blockchainsync');

    console.log('📊 Blockchain Sync Status:\n');
    console.log('='.repeat(80));

    const syncStates = await BlockchainSync.find({}).sort({ contractType: 1 });

    if (syncStates.length === 0) {
      console.log('❌ No sync states found! Sync has never been initialized.');
      console.log('\n💡 Solution: Restart the Heroku dyno to initialize sync:');
      console.log('   heroku restart -a eyekon-8fb9efca4072');
      return;
    }

    let hasErrors = false;
    let allActive = true;

    for (const sync of syncStates) {
      console.log(`\n📝 ${sync.contractType}`);
      console.log(`   Address: ${sync.contractAddress}`);
      console.log(`   Status: ${sync.status === 'error' ? '❌' : sync.status === 'active' ? '✅' : '⚠️'} ${sync.status.toUpperCase()}`);
      console.log(`   Last Synced Block: ${sync.lastSyncedBlock}`);
      console.log(`   Total Events Synced: ${sync.totalEventsSynced || 0}`);
      
      if (sync.lastSyncedAt) {
        const minutesAgo = Math.floor((Date.now() - new Date(sync.lastSyncedAt).getTime()) / 60000);
        console.log(`   Last Synced: ${minutesAgo} minutes ago`);
      } else {
        console.log(`   Last Synced: Never`);
      }

      if (sync.status === 'error') {
        hasErrors = true;
        allActive = false;
        console.log(`   ❌ Error: ${sync.lastError}`);
        console.log(`   Error Count: ${sync.errorCount || 0}`);
        
        if (sync.lastErrorAt) {
          const minutesAgo = Math.floor((Date.now() - new Date(sync.lastErrorAt).getTime()) / 60000);
          console.log(`   Last Error: ${minutesAgo} minutes ago`);
          
          // Calculate when it will retry based on exponential backoff
          const errorCount = sync.errorCount || 0;
          let retryMinutes;
          if (errorCount === 0) retryMinutes = 1;
          else if (errorCount === 1) retryMinutes = 2;
          else if (errorCount === 2) retryMinutes = 5;
          else retryMinutes = 10;
          
          if (minutesAgo >= 30) {
            console.log(`   ⏰ Will retry: On next sync cycle (30min cooldown passed)`);
          } else if (minutesAgo >= retryMinutes) {
            console.log(`   ⏰ Will retry: On next sync cycle`);
          } else {
            console.log(`   ⏰ Will retry: In ${retryMinutes - minutesAgo} minutes`);
          }
        }
      } else if (sync.status !== 'active') {
        allActive = false;
      }
    }

    console.log('\n' + '='.repeat(80));
    console.log('\n📋 Summary:\n');

    if (allActive && !hasErrors) {
      console.log('✅ All contracts are ACTIVE and syncing normally');
      console.log('✅ Sync should be working on Heroku');
      console.log('\n💡 If you\'re not seeing events, check:');
      console.log('   1. Are there new blockchain events to sync?');
      console.log('   2. Check Heroku logs: heroku logs --tail -a eyekon-8fb9efca4072');
      console.log('   3. Look for "Sync cycle complete" messages');
    } else if (hasErrors) {
      console.log('❌ Some contracts are in ERROR state');
      console.log('\n💡 Solutions:');
      console.log('   1. Wait for auto-recovery (uses exponential backoff)');
      console.log('   2. Or manually reset sync state:');
      console.log('      heroku run node reset-to-current-block.js -a eyekon-8fb9efca4072');
      console.log('   3. Then restart: heroku restart -a eyekon-8fb9efca4072');
      console.log('\n🔍 Common error causes:');
      console.log('   - Rate limiting from Alchemy (429 errors)');
      console.log('   - Network connectivity issues');
      console.log('   - Invalid RPC URL or contract addresses');
    } else {
      console.log('⚠️  Some contracts are not in ACTIVE state');
      console.log('\n💡 Restart Heroku to activate sync:');
      console.log('   heroku restart -a eyekon-8fb9efca4072');
    }

    // Check environment variables
    console.log('\n🔧 Environment Check:\n');
    console.log(`   MONGODB_URI: ${process.env.MONGODB_URI ? '✅ Set' : '❌ Missing'}`);
    console.log(`   POLYGON_RPC_URL: ${process.env.POLYGON_RPC_URL ? '✅ Set' : '❌ Missing'}`);
    console.log(`   ENABLE_BLOCKCHAIN_SYNC: ${process.env.ENABLE_BLOCKCHAIN_SYNC || 'true (default)'}`);
    
    if (process.env.ENABLE_BLOCKCHAIN_SYNC === 'false') {
      console.log('\n❌ WARNING: ENABLE_BLOCKCHAIN_SYNC is set to false!');
      console.log('   Sync is DISABLED. Remove this variable or set to true.');
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
  } finally {
    await mongoose.disconnect();
    console.log('\n✅ Disconnected from MongoDB');
  }
}

checkSyncStatus();
