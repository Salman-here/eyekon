const { ethers } = require('ethers');
require('dotenv').config();

const IDENTITY_NFT_ADDRESS = process.env.IDENTITY_NFT_ADDRESS;
const RPC_URL = process.env.RPC_URL;

const IdentityNFTABI = require('../contracts/artifacts/contracts/IdentityNFT.sol/IdentityNFT.json');

async function checkNFTs() {
  const salWallet = '0x0a2622d2f2d5bd7bac5ebe33117de1dc7b70c238';
  
  console.log('=== Checking Blockchain NFTs for Sal ===');
  console.log('Wallet:', salWallet);
  console.log('Contract:', IDENTITY_NFT_ADDRESS);
  console.log('RPC:', RPC_URL);
  
  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const contract = new ethers.Contract(IDENTITY_NFT_ADDRESS, IdentityNFTABI.abi, provider);
  
  // Get balance
  const balance = await contract.balanceOf(salWallet);
  console.log('\nBalance:', balance.toString());
  
  if (balance > 0) {
    console.log('\n=== Owned NFTs ===');
    
    // Get total tokens
    const totalTokens = await contract.getTotalTokens();
    console.log('Total tokens minted:', totalTokens.toString());
    
    // Check each token
    for (let tokenId = 1; tokenId <= Number(totalTokens); tokenId++) {
      try {
        const owner = await contract.ownerOf(tokenId);
        
        if (owner.toLowerCase() === salWallet.toLowerCase()) {
          const identityId = await contract.tokenToIdentity(tokenId);
          console.log(`\nToken ID: ${tokenId}`);
          console.log(`Identity ID: ${identityId}`);
          console.log(`Owner: ${owner}`);
        }
      } catch (err) {
        // Token doesn't exist
      }
    }
  } else {
    console.log('\n✗ No NFTs owned by this wallet');
  }
}

checkNFTs().catch(console.error);
