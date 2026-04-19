/**
 * Force sync pending credentials by checking blockchain
 * Run with: heroku run node force-sync-pending-credentials.js --app eyekon
 */

const mongoose = require('mongoose');
const { ethers } = require('ethers');

const MONGODB_URI = process.env.MONGODB_URI;
const RPC_URL = process.env.RPC_URL || process.env.POLYGON_RPC_URL;
const CREDENTIAL_REGISTRY_ADDRESS = process.env.CREDENTIAL_REGISTRY_ADDRESS;

const CredentialSchema = new mongoose.Schema({}, { strict: false, collection: 'credentials' });

async function forceSyncPendingCredentials() {
  try {
    console.log('🔄 FORCE SYNCING PENDING CREDENTIALS\n');
    
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected\n');

    console.log('Connecting to blockchain...');
    const provider = new ethers.JsonRpcProvider(RPC_URL);
    console.log('✅ Connected\n');

    const Credential = mongoose.model('Credential', CredentialSchema);
    
    const pendingCredentials = await Credential.find({
      blockchainSyncStatus: 'pending'
    });
    
    console.log(`Found ${pendingCredentials.length} pending credentials\n`);

    if (pendingCredentials.length === 0) {
      console.log('✅ No pending credentials to sync');
      await mongoose.disconnect();
      process.exit(0);
      return;
    }

    const abi = [
      "event CredentialIssued(bytes32 indexed attestationId, address indexed issuer, address indexed recipient, bytes32 credentialHash, uint256 issuedAt, uint256 expiresAt)"
    ];
    
    let synced = 0;
    let failed = 0;
    let skipped = 0;

    for (const cred of pendingCredentials) {
      console.log(`\nProcessing credential ${cred._id}...`);
      
      if (!cred.transactionHash) {
        console.log('  ⚠️  No transaction hash - skipping');
        skipped++;
        continue;
      }
      
      try {
        // Get transaction receipt
        const receipt = await provider.getTransactionReceipt(cred.transactionHash);
        
        if (!receipt) {
          console.log('  ⚠️  Transaction not found on blockchain');
          skipped++;
          continue;
        }
        
        if (receipt.status !== 1) {
          console.log('  ❌ Transaction failed on blockchain');
          await Credential.findByIdAndUpdate(cred._id, {
            $set: {
              blockchainSyncStatus: 'failed',
              failureReason: 'Transaction reverted on blockchain',
              status: 'draft'
            }
          });
          failed++;
          continue;
        }
        
        // Extract attestationId from logs
        const eventSignature = ethers.id('CredentialIssued(bytes32,address,address,bytes32,uint256,uint256)');
        const log = receipt.logs.find(log => 
          log.address.toLowerCase() === CREDENTIAL_REGISTRY_ADDRESS.toLowerCase() &&
          log.topics[0] === eventSignature
        );
        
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
          console.log(`  ✅ Synced with attestationId ${attestationId}`);
          synced++;
        } else {
          console.log('  ⚠️  No CredentialIssued event found in transaction');
          skipped++;
        }
      } catch (error) {
        console.log(`  ❌ Error: ${error.message}`);
        failed++;
      }
    }

    console.log('\n=== SUMMARY ===');
    console.log(`Total: ${pendingCredentials.length}`);
    console.log(`✅ Synced: ${synced}`);
    console.log(`❌ Failed: ${failed}`);
    console.log(`⚠️  Skipped: ${skipped}`);

    await mongoose.disconnect();
    process.exit(0);

  } catch (error) {
    console.error('❌ Error:', error);
    await mongoose.disconnect();
    process.exit(1);
  }
}

forceSyncPendingCredentials();
