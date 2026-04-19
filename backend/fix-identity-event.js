const mongoose = require('mongoose');
const ethers = require('ethers');

async function fixIdentityEvent() {
  try {
    await mongoose.connect('mongodb+srv://salmaniqbal2008_db_user:wShOeUdEmYYTLR5c@cluster0.dxlqmkq.mongodb.net/eyekon');
    
    console.log('========================================');
    console.log('Manually Processing Identity Creation Event');
    console.log('========================================\n');
    
    // Configuration
    const TX_HASH = '0x67a3b404b96af185fee2645c78b7bbd31125bc4f46cda0115e5845e0d064e791';
    const IDENTITY_ID = '6976ae3cf22fa473b0fd3c9f';
    const IPFS_HASH = 'QmXjaL7ues8YTx6gjUJrN9nm2oW6qTgcVMjvmYChkj8sim';
    
    // Step 1: Get transaction receipt from blockchain
    console.log('Step 1: Fetching transaction receipt from blockchain...');
    const provider = new ethers.JsonRpcProvider('https://rpc-amoy.polygon.technology');
    const receipt = await provider.getTransactionReceipt(TX_HASH);
    
    if (!receipt) {
      console.log('❌ Transaction receipt not found');
      return;
    }
    
    console.log('✅ Transaction receipt found');
    console.log('   Block:', receipt.blockNumber);
    console.log('   Status:', receipt.status === 1 ? 'Success' : 'Failed');
    console.log('   Events:', receipt.logs.length);
    console.log('');
    
    // Step 2: Find IdentityCreated event
    console.log('Step 2: Parsing IdentityCreated event...');
    
    // IdentityCreated event signature (note: holderDiscount is uint8, not uint256)
    const eventSignature = 'IdentityCreated(uint256,address,string,uint256,uint256,bool,uint256,uint8,uint256)';
    const eventTopic = ethers.id(eventSignature);
    
    console.log('   Looking for event topic:', eventTopic);
    console.log('');
    
    const identityCreatedLog = receipt.logs.find(log => log.topics[0] === eventTopic);
    
    if (!identityCreatedLog) {
      console.log('❌ IdentityCreated event not found in transaction');
      console.log('   Available topics:', receipt.logs.map(l => l.topics[0]));
      
      // Try to decode all logs to see what they are
      console.log('\n   Attempting to decode all logs:');
      for (let i = 0; i < receipt.logs.length; i++) {
        console.log(`   Log ${i}: Topic ${receipt.logs[i].topics[0]}`);
      }
      
      return;
    }
    
    console.log('✅ IdentityCreated event found');
    
    // Decode event data (note: holderDiscount is uint8)
    const iface = new ethers.Interface([
      'event IdentityCreated(uint256 indexed identityId, address indexed creator, string metadataURI, uint256 maxSupply, uint256 price, bool isMultiEdition, uint256 requiredPreviousId, uint8 holderDiscount, uint256 createdAt)'
    ]);
    
    const decodedEvent = iface.decodeEventLog('IdentityCreated', identityCreatedLog.data, identityCreatedLog.topics);
    
    console.log('   Blockchain Identity ID:', decodedEvent.identityId.toString());
    console.log('   Creator:', decodedEvent.creator);
    console.log('   Metadata URI:', decodedEvent.metadataURI);
    console.log('   Max Supply:', decodedEvent.maxSupply.toString());
    console.log('   Price:', ethers.formatEther(decodedEvent.price), 'MATIC');
    console.log('   Is Multi-Edition:', decodedEvent.isMultiEdition);
    console.log('   Created At:', new Date(Number(decodedEvent.createdAt) * 1000).toISOString());
    console.log('');
    
    // Step 3: Extract IPFS hash from metadata URI
    console.log('Step 3: Extracting IPFS hash...');
    const metadataURI = decodedEvent.metadataURI;
    const extractedHash = metadataURI.replace('ipfs://', '').replace('https://ipfs.io/ipfs/', '');
    
    console.log('   Metadata URI:', metadataURI);
    console.log('   Extracted Hash:', extractedHash);
    console.log('   Expected Hash:', IPFS_HASH);
    console.log('   Match:', extractedHash === IPFS_HASH ? '✅' : '❌');
    console.log('');
    
    // Step 4: Find identity in database
    console.log('Step 4: Finding identity in database...');
    const Identity = mongoose.model('Identity', new mongoose.Schema({}, { strict: false }), 'identities');
    
    const identity = await Identity.findOne({
      _id: new mongoose.Types.ObjectId(IDENTITY_ID)
    });
    
    if (!identity) {
      console.log('❌ Identity not found in database');
      return;
    }
    
    console.log('✅ Identity found');
    console.log('   Name:', identity.name);
    console.log('   IPFS Hash:', identity.ipfsHash);
    console.log('   Current Status:', identity.blockchainSyncStatus);
    console.log('   Current Blockchain ID:', identity.blockchainIdentityId || 'NOT SET');
    console.log('');
    
    // Step 5: Update identity with blockchain data
    console.log('Step 5: Updating identity with blockchain data...');
    
    // Use findByIdAndUpdate for atomic update
    const updateResult = await Identity.findByIdAndUpdate(
      IDENTITY_ID,
      {
        $set: {
          blockchainIdentityId: decodedEvent.identityId.toString(),
          blockchainCreatedAt: new Date(Number(decodedEvent.createdAt) * 1000),
          blockchainSyncStatus: 'synced',
          blockchainSyncError: null,
          maxSupply: Number(decodedEvent.maxSupply) || undefined,
          price: decodedEvent.price.toString(),
          isFree: decodedEvent.price.toString() === '0',
          tokenStandard: decodedEvent.isMultiEdition ? 'ERC1155' : 'ERC721',
          holderDiscount: Number(decodedEvent.holderDiscount) || undefined,
        }
      },
      { new: true }
    );
    
    if (!updateResult) {
      console.log('❌ Failed to update identity');
      return;
    }
    
    console.log('✅ Identity updated successfully');
    console.log('   Blockchain Identity ID:', updateResult.blockchainIdentityId);
    console.log('   Blockchain Sync Status:', updateResult.blockchainSyncStatus);
    console.log('   Blockchain Created At:', updateResult.blockchainCreatedAt);
    console.log('');
    
    // Step 6: Create activity log entry
    console.log('Step 6: Creating activity log entry...');
    
    const Activity = mongoose.model('Activity', new mongoose.Schema({}, { strict: false }), 'activities');
    
    const activity = new Activity({
      type: 'identity_minted',
      actorAddress: decodedEvent.creator,
      identityId: identity._id,
      title: 'Identity Created on Blockchain',
      description: `Identity "${identity.name}" was created on blockchain`,
      metadata: {
        blockchainIdentityId: decodedEvent.identityId.toString(),
        creator: decodedEvent.creator,
        transactionHash: TX_HASH,
        blockNumber: receipt.blockNumber,
      },
      isPublic: true,
      createdAt: new Date(),
    });
    
    await activity.save();
    
    console.log('✅ Activity log entry created');
    console.log('');
    
    // Step 7: Verify final state
    console.log('Step 7: Verifying final state...');
    const updatedIdentity = await Identity.findById(IDENTITY_ID);
    
    console.log('Final Identity State:');
    console.log('   ID:', updatedIdentity._id.toString());
    console.log('   Name:', updatedIdentity.name);
    console.log('   Blockchain Identity ID:', updatedIdentity.blockchainIdentityId);
    console.log('   Blockchain Sync Status:', updatedIdentity.blockchainSyncStatus);
    console.log('   Blockchain Created At:', updatedIdentity.blockchainCreatedAt);
    console.log('');
    
    console.log('========================================');
    console.log('✅ Identity Event Processing Complete');
    console.log('========================================');
    
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error.stack);
  } finally {
    await mongoose.disconnect();
  }
}

fixIdentityEvent();
