require('dotenv').config();
const mongoose = require('mongoose');

async function checkCredentialStatus(credentialId) {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    if (!credentialId) {
      console.log('Usage: node check-credential-status.js <credentialId>');
      process.exit(1);
    }
    
    const credentialsCollection = mongoose.connection.db.collection('credentials');
    const credential = await credentialsCollection.findOne({
      _id: new mongoose.Types.ObjectId(credentialId)
    });
    
    if (!credential) {
      console.log('❌ Credential not found');
      process.exit(1);
    }
    
    console.log('='.repeat(80));
    console.log('CREDENTIAL STATUS');
    console.log('='.repeat(80));
    console.log();
    console.log('Credential ID:', credential._id.toString());
    console.log('Credential Type ID:', credential.credentialTypeId.toString());
    console.log('Recipient Address:', credential.recipientAddress);
    console.log();
    console.log('Status:', credential.status);
    console.log('Blockchain Sync Status:', credential.blockchainSyncStatus || 'N/A');
    console.log();
    console.log('Credential Hash:', credential.credentialHash);
    console.log('Attestation ID:', credential.attestationId || 'Not yet assigned');
    console.log('Transaction Hash:', credential.transactionHash || 'Not yet submitted');
    console.log('Block Number:', credential.blockNumber || 'Not yet confirmed');
    console.log();
    console.log('Issued At:', credential.issuedAt);
    console.log('Expires At:', credential.expiresAt || 'Never');
    console.log();
    
    if (credential.blockchainSyncError) {
      console.log('❌ Blockchain Sync Error:');
      console.log(credential.blockchainSyncError);
      console.log();
    }
    
    // Check credential type
    const credentialTypesCollection = mongoose.connection.db.collection('credentialtypes');
    const credentialType = await credentialTypesCollection.findOne({
      _id: credential.credentialTypeId
    });
    
    if (credentialType) {
      console.log('Credential Type:', credentialType.name);
      console.log('Description:', credentialType.description);
      console.log('Transferable:', credentialType.transferable);
      console.log('Expiry Type:', credentialType.expiryType);
      console.log();
    }
    
    // Status indicators
    console.log('='.repeat(80));
    console.log('STATUS INDICATORS');
    console.log('='.repeat(80));
    console.log();
    
    const indicators = [];
    
    if (credential.status === 'pending') {
      indicators.push('⏳ Credential created in database');
    } else if (credential.status === 'active') {
      indicators.push('✅ Credential is active');
    } else if (credential.status === 'revoked') {
      indicators.push('❌ Credential is revoked');
    }
    
    if (credential.transactionHash) {
      indicators.push('✅ Transaction submitted to blockchain');
      indicators.push(`   Hash: ${credential.transactionHash}`);
    } else {
      indicators.push('⏳ Waiting for blockchain transaction');
    }
    
    if (credential.blockNumber) {
      indicators.push(`✅ Transaction confirmed at block ${credential.blockNumber}`);
    } else if (credential.transactionHash) {
      indicators.push('⏳ Waiting for transaction confirmation');
    }
    
    if (credential.attestationId) {
      indicators.push('✅ Attestation ID assigned');
      indicators.push(`   ID: ${credential.attestationId}`);
    } else if (credential.blockchainSyncStatus === 'synced') {
      indicators.push('⚠️  Synced but no attestation ID');
    } else {
      indicators.push('⏳ Waiting for attestation ID from blockchain');
    }
    
    if (credential.blockchainSyncStatus === 'synced') {
      indicators.push('✅ Fully synced with blockchain');
    } else if (credential.blockchainSyncStatus === 'failed') {
      indicators.push('❌ Blockchain sync failed');
    } else if (credential.blockchainSyncStatus === 'pending') {
      indicators.push('⏳ Blockchain sync pending');
    }
    
    indicators.forEach(indicator => console.log(indicator));
    console.log();
    
    // Next steps
    if (credential.blockchainSyncStatus === 'failed') {
      console.log('='.repeat(80));
      console.log('TROUBLESHOOTING');
      console.log('='.repeat(80));
      console.log();
      console.log('The credential issuance failed. Common causes:');
      console.log('1. Invalid ObjectId format (should be fixed now)');
      console.log('2. Insufficient gas or MATIC balance');
      console.log('3. Contract permission issues');
      console.log('4. Network connectivity problems');
      console.log();
      console.log('Error:', credential.blockchainSyncError);
      console.log();
    } else if (!credential.transactionHash) {
      console.log('='.repeat(80));
      console.log('NEXT STEPS');
      console.log('='.repeat(80));
      console.log();
      console.log('To issue this credential on blockchain:');
      console.log(`POST /api/credentials/${credentialId}/issue-blockchain`);
      console.log('Body: { "walletAddress": "0x..." }');
      console.log();
    } else if (!credential.attestationId) {
      console.log('='.repeat(80));
      console.log('NEXT STEPS');
      console.log('='.repeat(80));
      console.log();
      console.log('Transaction is pending. Wait for:');
      console.log('1. Transaction confirmation on blockchain');
      console.log('2. Blockchain sync service to process the event');
      console.log();
      console.log('Check transaction status:');
      console.log(`https://amoy.polygonscan.com/tx/${credential.transactionHash}`);
      console.log();
    }
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

const credentialId = process.argv[2];
checkCredentialStatus(credentialId);
