/**
 * Test script to verify identity claim readiness
 * Checks:
 * 1. Database has synced identities with blockchainIdentityId
 * 2. Smart contract has matching identities
 * 3. Identities are active and claimable
 */

const mongoose = require('mongoose');
const { ethers } = require('ethers');
require('dotenv').config();

// Contract ABI (minimal - just what we need)
const IDENTITY_NFT_ABI = [
  'function identities(uint256) view returns (uint256 id, address creator, string metadataURI, uint256 supply, uint256 maxSupply, uint256 price, bool isMultiEdition, bool isActive, uint256 requiredPreviousId, uint8 holderDiscount, uint256 createdAt)',
  'function getTotalIdentities() view returns (uint256)',
  'function claimIdentity(uint256 identityId, bytes32 invitationHash) payable returns (uint256)',
];

async function testIdentityClaimReadiness() {
  try {
    console.log('🔍 Testing Identity Claim Readiness...\n');

    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    // Define Identity schema (minimal)
    const identitySchema = new mongoose.Schema({}, { strict: false, collection: 'identities' });
    const Identity = mongoose.models.Identity || mongoose.model('Identity', identitySchema);

    // Find synced identities
    const syncedIdentities = await Identity.find({
      blockchainSyncStatus: 'synced',
      blockchainIdentityId: { $exists: true, $ne: null },
      isActive: true,
      visibility: 'public',
    })
      .limit(5)
      .lean();

    console.log(`\n📊 Found ${syncedIdentities.length} synced, active, public identities in database\n`);

    if (syncedIdentities.length === 0) {
      console.log('❌ No synced identities found. Cannot test claiming.');
      process.exit(1);
    }

    // Connect to blockchain
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const identityNFTAddress = process.env.IDENTITY_NFT_ADDRESS;
    const identityNFTContract = new ethers.Contract(identityNFTAddress, IDENTITY_NFT_ABI, provider);

    console.log(`🔗 Connected to blockchain: ${process.env.POLYGON_RPC_URL}`);
    console.log(`📝 IdentityNFT Contract: ${identityNFTAddress}\n`);

    // Get total identities from contract
    const totalOnChain = await identityNFTContract.getTotalIdentities();
    console.log(`📊 Total identities on blockchain: ${totalOnChain.toString()}\n`);

    // Test each synced identity
    console.log('🧪 Testing each synced identity:\n');
    console.log('='.repeat(80));

    for (const identity of syncedIdentities) {
      console.log(`\n📋 Identity: ${identity.name}`);
      console.log(`   MongoDB _id: ${identity._id}`);
      console.log(`   Blockchain ID: ${identity.blockchainIdentityId}`);
      console.log(`   Price: ${identity.price} wei (${ethers.formatEther(identity.price || '0')} MATIC)`);
      console.log(`   Supply: ${identity.supply}/${identity.maxSupply || 'unlimited'}`);

      try {
        // Query blockchain
        const blockchainIdentity = await identityNFTContract.identities(identity.blockchainIdentityId);

        console.log(`\n   ✅ Found on blockchain:`);
        console.log(`      - ID: ${blockchainIdentity.id.toString()}`);
        console.log(`      - Creator: ${blockchainIdentity.creator}`);
        console.log(`      - Price: ${blockchainIdentity.price.toString()} wei (${ethers.formatEther(blockchainIdentity.price)} MATIC)`);
        console.log(`      - Supply: ${blockchainIdentity.supply.toString()}/${blockchainIdentity.maxSupply.toString() || 'unlimited'}`);
        console.log(`      - Active: ${blockchainIdentity.isActive}`);
        console.log(`      - Multi-Edition: ${blockchainIdentity.isMultiEdition}`);
        console.log(`      - Metadata URI: ${blockchainIdentity.metadataURI}`);

        // Check if claimable
        const isSoldOut = blockchainIdentity.maxSupply > 0 && blockchainIdentity.supply >= blockchainIdentity.maxSupply;
        const isClaimable = blockchainIdentity.isActive && !isSoldOut;

        if (isClaimable) {
          console.log(`\n   ✅ CLAIMABLE - This identity can be claimed!`);
          
          // Try to estimate gas (without actually claiming)
          try {
            const gasEstimate = await identityNFTContract.claimIdentity.estimateGas(
              identity.blockchainIdentityId,
              '0x0000000000000000000000000000000000000000000000000000000000000000',
              { value: blockchainIdentity.price }
            );
            console.log(`   ⛽ Estimated gas: ${gasEstimate.toString()}`);
          } catch (gasError) {
            console.log(`   ⚠️  Gas estimation failed: ${gasError.message}`);
          }
        } else {
          console.log(`\n   ❌ NOT CLAIMABLE`);
          if (!blockchainIdentity.isActive) console.log(`      - Reason: Not active`);
          if (isSoldOut) console.log(`      - Reason: Sold out`);
        }
      } catch (error) {
        console.log(`\n   ❌ Error querying blockchain: ${error.message}`);
      }

      console.log('\n' + '-'.repeat(80));
    }

    console.log('\n✅ Test complete!\n');
  } catch (error) {
    console.error('❌ Error:', error);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

testIdentityClaimReadiness();
