/**
 * Comprehensive blockchain sync diagnostic and fix script
 * Run with: node diagnose-and-fix-sync.js
 */

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const mongoose = require('mongoose');
const { ethers } = require('ethers');

const MONGODB_URI = process.env.MONGODB_URI;
const RPC_URL = process.env.RPC_URL;

const BlockchainSyncSchema = new mongoose.Schema({
  contractAddress: String,
  contractType: String,
  lastSyncedBlock: Number,
  status: String,
  totalEventsSynced: Number,
  lastSyncedAt: Date,
  lastError: String,
  lastErrorAt: Date,
}, { timestamps: true });

const CredentialSchema = new mongoose.Schema({}, { strict: false, collection: 'credentials' });

async function diagnoseAndFix() {
  try {
    console.log('🔍 BLOCKCHAIN SYNC DIAGNOSTIC\n');
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');

    const BlockchainSync = mongoose.model('BlockchainSync', BlockchainSyncSchema, 'blockchainsyncs');
    const Credential = mongoose.model('Credential', CredentialSchema);

    // Step 1: Check sync states
    console.log('📊 STEP 1: Checking Sync States\n');
    const syncStates = await BlockchainSync.find({});
    
    for (const state of syncStates) {
      console.log(`Contract: ${state.contractType}`);
      console.log(`  Address: ${state.contractAddress}`);
      console.log(`  Status: ${state.status}`);
      console.log(`  Last Block: ${state.lastSyncedBlock}`);
      console.log(`  Last Sync: ${state.lastSyncedAt}`);
      console.log(`  Events: ${state.totalEventsSynced}`);
      if (state.lastError) {
        console.log(`  ⚠️  Error: ${state.lastError}`);
        console.log(`  Error At: ${state.lastErrorAt}`);
      }
      console.log('');
    }

    // Step 2: Check current blockchain height
    console.log('📊 STEP 2: Checking Blockchain Height\n');
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    const currentBlock = await provider.getBlockNumber();
    console.log(`Current blockchain height: ${currentBlock}\n`);

    // Step 3: Check for pending credentials
    console.log('📊 STEP 3: Checking Pending Credentials\n');
    const pendingCredentials = await Credential.find({
      blockchainSyncStatus: 'pending'
    });
    
    console.log(`Found ${pendingCredentials.length} pending credentials\n`);
    
    if (pendingCredentials.length > 0) {
      console.log('Pending credentials:');
      for (const cred of pendingCredentials) {
        console.log(`  - ID: ${cred._id}`);
        console.log(`    Hash: ${cred.credentialHash}`);
        console.log(`    TX: ${cred.transactionHash || 'N/A'}`);
        console.log(`    Block: ${cred.blockNumber || 'N/A'}`);
        console.log(`    Status: ${cred.status}`);
        console.log(`    Created: ${cred.createdAt}`);
        console.log('');
      }
    }

    // Step 4: Check if sync is behind
    console.log('📊 STEP 4: Checking Sync Lag\n');
    const credentialRegistryState = syncStates.find(s => s.contractType === 'CredentialRegistry');
    if (credentialRegistryState) {
      const lag = currentBlock - credentialRegistryState.lastSyncedBlock;
      console.log(`CredentialRegistry sync lag: ${lag} blocks`);
      
      if (lag > 1000) {
        console.log('⚠️  WARNING: Sync is significantly behind (>1000 blocks)');
      } else if (lag > 100) {
        console.log('⚠️  WARNING: Sync is behind (>100 blocks)');
      } else {
        console.log('✅ Sync is relatively up to date');
      }
      console.log('');
    }

    // Step 5: Check for errors in sync states
    console.log('📊 STEP 5: Checking for Sync Errors\n');
    const errorStates = syncStates.filter(s => s.status === 'error');
    if (errorStates.length > 0) {
      console.log(`⚠️  Found ${errorStates.length} contracts with errors:`);
      for (const state of errorStates) {
        console.log(`  - ${state.contractType}: ${state.lastError}`);
      }
      console.log('');
    } else {
      console.log('✅ No sync errors found\n');
    }

    // Step 6: Offer fixes
    console.log('🔧 STEP 6: Available Fixes\n');
    console.log('1. Reset sync to current block (skip historical events)');
    console.log('2. Reset error states to "syncing"');
    console.log('3. Force sync pending credentials');
    console.log('4. Exit without changes\n');

    const readline = require('readline').createInterface({
      input: process.stdin,
      output: process.stdout
    });

    readline.question('Choose an option (1-4): ', async (answer) => {
      try {
        if (answer === '1') {
          console.log('\n🔄 Resetting sync to current block...');
          for (const state of syncStates) {
            await BlockchainSync.findOneAndUpdate(
              { contractAddress: state.contractAddress },
              {
                $set: {
                  lastSyncedBlock: currentBlock,
                  status: 'syncing',
                  lastError: null,
                  lastErrorAt: null,
                  lastSyncedAt: new Date(),
                }
              }
            );
            console.log(`✅ Reset ${state.contractType} to block ${currentBlock}`);
          }
          console.log('\n✅ All contracts reset to current block');
          console.log('⚠️  Note: Historical events will not be synced');
          console.log('💡 Restart your backend to start syncing new events');
          
        } else if (answer === '2') {
          console.log('\n🔄 Resetting error states...');
          const result = await BlockchainSync.updateMany(
            { status: 'error' },
            {
              $set: {
                status: 'syncing',
                lastError: null,
                lastErrorAt: null,
              }
            }
          );
          console.log(`✅ Reset ${result.modifiedCount} contracts from error to syncing`);
          console.log('💡 Restart your backend to resume syncing');
          
        } else if (answer === '3') {
          console.log('\n🔄 Force syncing pending credentials...');
          console.log('⚠️  This will check blockchain for each pending credential');
          
          if (pendingCredentials.length === 0) {
            console.log('✅ No pending credentials to sync');
          } else {
            const credentialRegistryAddress = process.env.CREDENTIAL_REGISTRY_ADDRESS;
            const abi = require('./contracts-abi/CredentialRegistry.json');
            const contract = new ethers.Contract(credentialRegistryAddress, abi.abi, provider);
            
            for (const cred of pendingCredentials) {
              if (!cred.transactionHash) {
                console.log(`⚠️  Skipping ${cred._id} - no transaction hash`);
                continue;
              }
              
              try {
                // Get transaction receipt
                const receipt = await provider.getTransactionReceipt(cred.transactionHash);
                
                if (!receipt) {
                  console.log(`⚠️  Transaction not found for ${cred._id}`);
                  continue;
                }
                
                if (receipt.status !== 1) {
                  console.log(`⚠️  Transaction failed for ${cred._id}`);
                  await Credential.findByIdAndUpdate(cred._id, {
                    $set: {
                      blockchainSyncStatus: 'failed',
                      failureReason: 'Transaction reverted on blockchain'
                    }
                  });
                  continue;
                }
                
                // Extract attestationId from logs
                const eventSignature = ethers.id('CredentialIssued(uint256,address,bytes32,uint256,uint256,bool)');
                const log = receipt.logs.find(log => log.topics[0] === eventSignature);
                
                if (log) {
                  const attestationId = log.topics[1];
                  await Credential.findByIdAndUpdate(cred._id, {
                    $set: {
                      attestationId: attestationId,
                      blockchainSyncStatus: 'synced',
                      status: 'active',
                      blockNumber: receipt.blockNumber,
                    }
                  });
                  console.log(`✅ Synced ${cred._id} with attestationId ${attestationId}`);
                } else {
                  console.log(`⚠️  No CredentialIssued event found for ${cred._id}`);
                }
              } catch (error) {
                console.log(`❌ Error syncing ${cred._id}: ${error.message}`);
              }
            }
            console.log('\n✅ Force sync complete');
          }
          
        } else {
          console.log('\n👋 Exiting without changes');
        }
      } catch (error) {
        console.error('❌ Error applying fix:', error);
      } finally {
        readline.close();
        await mongoose.disconnect();
        process.exit(0);
      }
    });

  } catch (error) {
    console.error('❌ Error:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

diagnoseAndFix();
