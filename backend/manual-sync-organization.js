require('dotenv').config();
const mongoose = require('mongoose');
const { ethers } = require('ethers');
const path = require('path');

const AccessControl_ABI = require(path.join(__dirname, '../contracts/artifacts/contracts/AccessControl.sol/EyekonAccessControl.json')).abi;

async function syncOrganization() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB\n');
    
    const orgId = process.argv[2] || '697bebcebd1d4f79d6910fe1';
    const txHash = process.argv[3] || '0x12668d7204b427880fd1b6f40ea9de484a31f4a91ffd5223bbfab52c5a99dc2e';
    
    // Setup provider
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const iface = new ethers.Interface(AccessControl_ABI);
    
    console.log(`Syncing organization: ${orgId}`);
    console.log(`Transaction: ${txHash}\n`);
    
    // Get receipt
    const receipt = await provider.getTransactionReceipt(txHash);
    
    if (!receipt || receipt.status !== 1) {
      console.log('❌ Transaction failed or not found');
      process.exit(1);
    }
    
    console.log(`✅ Transaction confirmed at block ${receipt.blockNumber}`);
    
    // Find OrganizationRegistered event
    let blockchainOrgId = null;
    let eventArgs = null;
    
    for (const log of receipt.logs) {
      try {
        const parsed = iface.parseLog(log);
        if (parsed && parsed.name === 'OrganizationRegistered') {
          blockchainOrgId = parsed.args[0].toString();
          eventArgs = parsed.args;
          break;
        }
      } catch (e) {
        // Not this event
      }
    }
    
    if (!blockchainOrgId) {
      console.log('❌ No OrganizationRegistered event found');
      process.exit(1);
    }
    
    console.log(`✅ Blockchain Organization ID: ${blockchainOrgId}`);
    
    // Get block to get timestamp
    const block = await provider.getBlock(receipt.blockNumber);
    const blockchainRegisteredAt = new Date(block.timestamp * 1000);
    
    console.log(`✅ Registered at: ${blockchainRegisteredAt.toISOString()}\n`);
    
    // Update organization directly
    const collection = mongoose.connection.db.collection('organizations');
    
    const result = await collection.updateOne(
      { _id: new mongoose.Types.ObjectId(orgId) },
      {
        $set: {
          blockchainOrgId: blockchainOrgId,
          blockchainSyncStatus: 'synced',
          blockchainRegisteredAt: blockchainRegisteredAt,
          blockchainSyncError: null,
        }
      }
    );
    
    if (result.modifiedCount > 0) {
      console.log('✅ Organization synced successfully!');
    } else {
      console.log('⚠️  No changes made (organization may already be synced)');
    }
    
    // Verify
    const updated = await collection.findOne({ _id: new mongoose.Types.ObjectId(orgId) });
    console.log('\n=== Updated Organization ===');
    console.log('Name:', updated.name);
    console.log('Blockchain Sync Status:', updated.blockchainSyncStatus);
    console.log('Blockchain Org ID:', updated.blockchainOrgId);
    console.log('Blockchain Registered At:', updated.blockchainRegisteredAt);
    
    await mongoose.disconnect();
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

syncOrganization();
