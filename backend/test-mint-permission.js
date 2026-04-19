// Test mint permission directly
const axios = require('axios');

const BASE_URL = 'http://localhost:3000/api';
const ORG_ID = process.argv[2];
const IDENTITY_ID = process.argv[3];
const TOKEN = process.argv[4];

if (!ORG_ID || !IDENTITY_ID || !TOKEN) {
  console.error('Usage: node test-mint-permission.js <orgId> <identityId> <token>');
  process.exit(1);
}

async function test() {
  try {
    // First, get the identity to see its details
    console.log('Fetching identity details...');
    const identityResponse = await axios.get(`${BASE_URL}/identities/${IDENTITY_ID}`, {
      headers: { Authorization: `Bearer ${TOKEN}` }
    });
    
    console.log('Identity Details:');
    console.log(`  ID: ${identityResponse.data._id}`);
    console.log(`  Name: ${identityResponse.data.name}`);
    console.log(`  Organization ID: ${identityResponse.data.organizationId}`);
    console.log(`  Blockchain Sync Status: ${identityResponse.data.blockchainSyncStatus}`);
    console.log('');
    
    // Try to mint
    console.log('Attempting to mint...');
    const mintResponse = await axios.post(
      `${BASE_URL}/identities/${IDENTITY_ID}/mint`,
      {
        recipientAddress: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
        quantity: 1
      },
      {
        headers: { Authorization: `Bearer ${TOKEN}` }
      }
    );
    
    console.log('✅ Mint successful!');
    console.log(`  Transaction Hash: ${mintResponse.data.transactionHash}`);
    console.log(`  Token ID: ${mintResponse.data.tokenId}`);
    
  } catch (error) {
    if (error.response) {
      console.error('❌ Mint failed:');
      console.error(`  Status: ${error.response.status}`);
      console.error(`  Message: ${error.response.data.message}`);
      console.error(`  Error Code: ${error.response.data.errorCode}`);
    } else {
      console.error('❌ Request failed:', error.message);
    }
    process.exit(1);
  }
}

test();
