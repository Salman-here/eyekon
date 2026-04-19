require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');
const path = require('path');

const IdentityNFT_ABI = require(path.join(__dirname, '../contracts/artifacts/contracts/IdentityNFT.sol/IdentityNFT.json')).abi;

async function deepSyncCheck() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    // Setup provider
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const contractAddress = process.env.IDENTITY_NFT_ADDRESS;
    const contract = new ethers.Contract(contractAddress, IdentityNFT_ABI, provider);
    
    console.log('='.repeat(80));
    console.log('DEEP BLOCKCHAIN SYNC CHECK');
    console.log('='.repeat(80));
    console.log();
    
    // 1. Check current blockchain state
    console.log('1. BLOCKCHAIN STATE');
    console.log('-'.repeat(80));
    const currentBlock = await provider.getBlockNumber();
    console.log(`Current Block: ${currentBlock}`);
    console.log(`Contract Address: ${contractAddress}`);
    console.log();
    
    // 2. Check sync states
    console.log('2. SYNC STATES');
    console.log('-'.repeat(80));
    const syncCollection = mongoose.connection.db.collection('blockchainsyncs');
    const syncStates = await syncCollection.find({}).sort({ contractType: 1 }).toArray();
    
    for (const state of syncStates) {
      const gap = currentBlock - state.lastSyncedBlock;
      const status = state.status === 'active' ? '✅' : '❌';
      console.log(`${status} ${state.contractType.padEnd(20)} Block: ${state.lastSyncedBlock.toString().padStart(8)} | Gap: ${gap.toString().padStart(6)} blocks | Status: ${state.status}`);
      if (state.lastError) {
        console.log(`   Error: ${state.lastError}`);
      }
    }
    console.log();
    
    // 3. Check identities in database
    console.log('3. DATABASE IDENTITIES');
    console.log('-'.repeat(80));
    const identitiesCollection = mongoose.connection.db.collection('identities');
    const allIdentities = await identitiesCollection.find({}).sort({ createdAt: -1 }).limit(10).toArray();
    
    const statusCounts = {
      synced: 0,
      pending: 0,
      failed: 0,
      not_created: 0
    };
    
    console.log('Latest 10 identities:');
    for (const identity of allIdentities) {
      const status = identity.blockchainSyncStatus || 'unknown';
      statusCounts[status] = (statusCounts[status] || 0) + 1;
      
      const statusIcon = status === 'synced' ? '✅' : status === 'pending' ? '⏳' : status === 'failed' ? '❌' : '🔵';
      console.log(`${statusIcon} ${identity.name.padEnd(30)} | Status: ${status.padEnd(12)} | BC ID: ${(identity.blockchainIdentityId || 'N/A').toString().padEnd(5)} | IPFS: ${identity.ipfsHash?.substring(0, 10)}...`);
    }
    
    console.log();
    console.log('Status Summary:');
    console.log(`  Synced: ${statusCounts.synced}`);
    console.log(`  Pending: ${statusCounts.pending}`);
    console.log(`  Failed: ${statusCounts.failed}`);
    console.log(`  Not Created: ${statusCounts.not_created}`);
    console.log();
    
    // 4. Check blockchain state vs database
    console.log('4. BLOCKCHAIN VS DATABASE VERIFICATION');
    console.log('-'.repeat(80));
    
    // Get total identities from blockchain
    let blockchainIdentityCount = 0;
    try {
      // Try to get the next identity ID (which tells us how many exist)
      const nextId = await contract.nextIdentityId();
      blockchainIdentityCount = parseInt(nextId.toString()) - 1; // Subtract 1 because IDs start at 1
    } catch (err) {
      console.log('⚠️  Could not get blockchain identity count:', err.message);
    }
    
    const dbSyncedCount = statusCounts.synced;
    
    console.log(`Blockchain Identities: ${blockchainIdentityCount}`);
    console.log(`Database Synced: ${dbSyncedCount}`);
    
    if (blockchainIdentityCount === dbSyncedCount) {
      console.log('✅ Database is in sync with blockchain!');
    } else {
      console.log(`⚠️  Mismatch detected! Missing ${blockchainIdentityCount - dbSyncedCount} identities in database`);
    }
    console.log();
    
    // 5. Verify each synced identity exists on blockchain
    console.log('5. IDENTITY VERIFICATION');
    console.log('-'.repeat(80));
    const syncedIdentities = await identitiesCollection.find({ 
      blockchainSyncStatus: 'synced',
      blockchainIdentityId: { $exists: true, $ne: null }
    }).toArray();
    
    console.log(`Verifying ${syncedIdentities.length} synced identities...\n`);
    
    let verified = 0;
    let failed = 0;
    
    for (const identity of syncedIdentities.slice(0, 5)) { // Check first 5 to avoid rate limits
      try {
        const bcId = identity.blockchainIdentityId;
        const identityData = await contract.identities(bcId);
        
        if (identityData.creator !== '0x0000000000000000000000000000000000000000') {
          console.log(`✅ ID ${bcId}: ${identity.name} - Verified on blockchain`);
          verified++;
        } else {
          console.log(`❌ ID ${bcId}: ${identity.name} - NOT FOUND on blockchain`);
          failed++;
        }
      } catch (err) {
        console.log(`❌ ID ${identity.blockchainIdentityId}: ${identity.name} - Error: ${err.message}`);
        failed++;
      }
    }
    
    if (syncedIdentities.length > 5) {
      console.log(`\n... and ${syncedIdentities.length - 5} more identities`);
    }
    
    console.log();
    console.log(`Verification: ${verified} verified, ${failed} failed`);
    console.log();
    
    // 6. Check for pending transactions
    console.log('6. PENDING TRANSACTIONS');
    console.log('-'.repeat(80));
    const transactionsCollection = mongoose.connection.db.collection('transactions');
    const pendingTxs = await transactionsCollection.find({ 
      type: 'identity_creation',
      status: 'pending'
    }).toArray();
    
    console.log(`Found ${pendingTxs.length} pending identity creation transactions\n`);
    
    for (const tx of pendingTxs.slice(0, 5)) {
      try {
        const receipt = await provider.getTransactionReceipt(tx.transactionHash);
        if (receipt) {
          const status = receipt.status === 1 ? '✅ Confirmed' : '❌ Failed';
          console.log(`${status} ${tx.transactionHash} | Block: ${receipt.blockNumber}`);
        } else {
          console.log(`⏳ Pending ${tx.transactionHash} | Not yet mined`);
        }
      } catch (err) {
        console.log(`❌ Error checking ${tx.transactionHash}: ${err.message}`);
      }
    }
    console.log();
    
    // 7. Check recent blockchain events
    console.log('7. RECENT BLOCKCHAIN EVENTS');
    console.log('-'.repeat(80));
    
    const identityNFTSync = syncStates.find(s => s.contractType === 'IdentityNFT');
    const fromBlock = Math.max(identityNFTSync.lastSyncedBlock - 100, 0);
    const toBlock = currentBlock;
    
    console.log(`Checking events from block ${fromBlock} to ${toBlock}...\n`);
    
    try {
      const filter = contract.filters.IdentityCreated();
      const events = await contract.queryFilter(filter, fromBlock, toBlock);
      
      console.log(`Found ${events.length} IdentityCreated events in last 100 blocks:`);
      
      for (const event of events.slice(-5)) { // Show last 5
        const args = event.args;
        console.log(`  Block ${event.blockNumber}: Identity ID ${args[0]} created by ${args[1].substring(0, 10)}...`);
      }
    } catch (err) {
      console.log(`⚠️  Could not fetch events: ${err.message}`);
    }
    console.log();
    
    // 8. Final assessment
    console.log('='.repeat(80));
    console.log('ASSESSMENT');
    console.log('='.repeat(80));
    
    const issues = [];
    
    // Check sync gaps
    for (const state of syncStates) {
      const gap = currentBlock - state.lastSyncedBlock;
      if (gap > 1000) {
        issues.push(`⚠️  ${state.contractType} is ${gap} blocks behind`);
      }
      if (state.status !== 'active') {
        issues.push(`❌ ${state.contractType} sync is in ${state.status} state`);
      }
    }
    
    // Check pending identities
    if (statusCounts.pending > 0) {
      issues.push(`⚠️  ${statusCounts.pending} identities stuck in pending state`);
    }
    
    // Check failed identities
    if (statusCounts.failed > 0) {
      issues.push(`❌ ${statusCounts.failed} identities in failed state`);
    }
    
    // Check blockchain mismatch
    if (blockchainIdentityCount > dbSyncedCount) {
      issues.push(`⚠️  Database missing ${blockchainIdentityCount - dbSyncedCount} identities from blockchain`);
    }
    
    if (issues.length === 0) {
      console.log('✅ ALL CHECKS PASSED - Blockchain sync is working correctly!');
    } else {
      console.log('⚠️  ISSUES DETECTED:\n');
      issues.forEach(issue => console.log(issue));
      console.log();
      console.log('RECOMMENDATIONS:');
      console.log('1. Run: node backend/fix-blockchain-sync-status.js');
      console.log('2. Run: node backend/sync-all-pending-identities.js');
      console.log('3. Monitor logs: tail -f backend/logs/blockchain.log');
    }
    
    console.log('='.repeat(80));
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Fatal Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

deepSyncCheck();
