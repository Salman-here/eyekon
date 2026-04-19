require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');
const path = require('path');

const IdentityNFT_ABI = require(path.join(__dirname, '../contracts/artifacts/contracts/IdentityNFT.sol/IdentityNFT.json')).abi;

async function syncIdentity() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    const identityId = process.argv[2] || '697be29e26deb9ca7017ed23';
    const txHash = process.argv[3] || '0x508ed3a0a56443c24361927c29105913fb6e4c422b6ae42697b7897e399cb283';
    
    // Setup provider
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const iface = new ethers.Interface(IdentityNFT_ABI);
    
    console.log(`Syncing identity: ${identityId}`);
    console.log(`Transaction: ${txHash}\n`);
    
    // Get receipt
    const receipt = await provider.getTransactionReceipt(txHash);
    
    if (!receipt || receipt.status !== 1) {
      console.log('❌ Transaction failed or not found');
      process.exit(1);
    }
    
    console.log(`✅ Transaction confirmed at block ${receipt.blockNumber}`);
    
    // Find IdentityCreated event
    let blockchainIdentityId = null;
    let eventArgs = null;
    
    for (const log of receipt.logs) {
      try {
        const parsed = iface.parseLog(log);
        if (parsed && parsed.name === 'IdentityCreated') {
          blockchainIdentityId = parsed.args[0].toString();
          eventArgs = parsed.args;
          break;
        }
      } catch (e) {
        // Not this event
      }
    }
    
    if (!blockchainIdentityId) {
      console.log('❌ No IdentityCreated event found');
      process.exit(1);
    }
    
    console.log(`✅ Blockchain Identity ID: ${blockchainIdentityId}`);
    
    // Get block to get timestamp
    const block = await provider.getBlock(receipt.blockNumber);
    const blockchainCreatedAt = new Date(block.timestamp * 1000);
    
    console.log(`✅ Created at: ${blockchainCreatedAt.toISOString()}\n`);
    
    // Update identity directly
    const collection = mongoose.connection.db.collection('identities');
    
    const result = await collection.updateOne(
      { _id: new mongoose.Types.ObjectId(identityId) },
      {
        $set: {
          blockchainIdentityId: blockchainIdentityId,
          blockchainSyncStatus: 'synced',
          blockchainCreatedAt: blockchainCreatedAt,
          blockchainSyncError: null,
          // Update fields from blockchain (blockchain is source of truth)
          maxSupply: parseInt(eventArgs[3].toString()) || undefined,
          price: eventArgs[4].toString(),
          isFree: eventArgs[4].toString() === '0',
          tokenStandard: eventArgs[5] ? 'ERC1155' : 'ERC721',
          holderDiscount: parseInt(eventArgs[7].toString()) || undefined,
        }
      }
    );
    
    if (result.modifiedCount > 0) {
      console.log('✅ Identity synced successfully!');
    } else {
      console.log('⚠️  No changes made (identity may already be synced)');
    }
    
    // Verify
    const updated = await collection.findOne({ _id: new mongoose.Types.ObjectId(identityId) });
    console.log('\n=== Updated Identity ===');
    console.log('Blockchain Sync Status:', updated.blockchainSyncStatus);
    console.log('Blockchain Identity ID:', updated.blockchainIdentityId);
    console.log('Blockchain Created At:', updated.blockchainCreatedAt);
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

syncIdentity();
