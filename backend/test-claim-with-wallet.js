/**
 * Test claiming an identity with a wallet
 */

const { ethers } = require('ethers');
require('dotenv').config();

const IDENTITY_NFT_ABI = [
  'function identities(uint256) view returns (uint256 id, address creator, string metadataURI, uint256 supply, uint256 maxSupply, uint256 price, bool isMultiEdition, bool isActive, uint256 requiredPreviousId, uint8 holderDiscount, uint256 createdAt)',
  'function claimIdentity(uint256 identityId, bytes32 invitationHash) payable returns (uint256)',
  'function balanceOf(address owner) view returns (uint256)',
];

async function testClaim() {
  try {
    console.log('🧪 Testing Identity Claim with Wallet\n');

    // Connect to blockchain
    const provider = new ethers.JsonRpcProvider(process.env.POLYGON_RPC_URL);
    const wallet = new ethers.Wallet(process.env.PRIVATE_KEY, provider);
    
    console.log(`👛 Wallet Address: ${wallet.address}`);
    
    // Check balance
    const balance = await provider.getBalance(wallet.address);
    console.log(`💰 Balance: ${ethers.formatEther(balance)} MATIC\n`);

    // Connect to contract
    const identityNFTAddress = process.env.IDENTITY_NFT_ADDRESS;
    const contract = new ethers.Contract(identityNFTAddress, IDENTITY_NFT_ABI, wallet);

    // Test with identity ID 1 (free identity)
    const identityId = 1;
    console.log(`📋 Testing claim for Identity ID: ${identityId}`);

    // Get identity details
    const identity = await contract.identities(identityId);
    console.log(`   Name: ${identity.metadataURI}`);
    console.log(`   Price: ${ethers.formatEther(identity.price)} MATIC`);
    console.log(`   Supply: ${identity.supply}/${identity.maxSupply}`);
    console.log(`   Active: ${identity.isActive}\n`);

    // Try to estimate gas
    console.log('⛽ Estimating gas...');
    try {
      const gasEstimate = await contract.claimIdentity.estimateGas(
        identityId,
        '0x0000000000000000000000000000000000000000000000000000000000000000',
        { value: identity.price }
      );
      console.log(`   Estimated gas: ${gasEstimate.toString()}\n`);

      // Try to claim
      console.log('🚀 Attempting to claim identity...');
      const tx = await contract.claimIdentity(
        identityId,
        '0x0000000000000000000000000000000000000000000000000000000000000000',
        { 
          value: identity.price,
          gasLimit: gasEstimate * 120n / 100n // 20% buffer
        }
      );

      console.log(`   Transaction hash: ${tx.hash}`);
      console.log('   Waiting for confirmation...');

      const receipt = await tx.wait();
      console.log(`   ✅ Claimed successfully!`);
      console.log(`   Block: ${receipt.blockNumber}`);
      console.log(`   Gas used: ${receipt.gasUsed.toString()}`);

      // Check new balance
      const newNFTBalance = await contract.balanceOf(wallet.address);
      console.log(`\n   🎉 NFT Balance: ${newNFTBalance.toString()}`);

    } catch (error) {
      console.error(`\n   ❌ Error: ${error.message}`);
      
      // Try to decode the error
      if (error.data) {
        console.log(`   Error data: ${error.data}`);
      }
      if (error.reason) {
        console.log(`   Reason: ${error.reason}`);
      }
    }

  } catch (error) {
    console.error('❌ Fatal error:', error);
  }
}

testClaim();
