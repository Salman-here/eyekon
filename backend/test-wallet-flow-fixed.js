const ethers = require('ethers');
const fs = require('fs');
const https = require('https');
const http = require('http');

// Test wallet
const privateKey = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const wallet = new ethers.Wallet(privateKey);

async function testWalletFlow() {
  console.log('=== Step 1: Request message to sign ===');
  
  // Step 1: Get message from backend
  const response1 = await fetch('http://localhost:3000/api/auth/wallet/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ walletAddress: wallet.address })
  });
  
  const data1 = await response1.json();
  const message = data1.message;
  
  console.log('Message received:');
  console.log(message);
  console.log('');
  
  // Step 2: Sign the message
  console.log('=== Step 2: Sign message with test wallet ===');
  const signature = await wallet.signMessage(message);
  console.log('Wallet address:', wallet.address);
  console.log('Signature:', signature);
  console.log('');
  
  // Step 3: Verify and authenticate
  console.log('=== Step 3: Verify signature and authenticate ===');
  const response2 = await fetch('http://localhost:3000/api/auth/wallet/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      walletAddress: wallet.address,
      signature: signature,
      message: message
    })
  });
  
  const data2 = await response2.json();
  console.log(JSON.stringify(data2, null, 2));
  
  if (data2.accessToken) {
    console.log('');
    console.log('✅ SUCCESS! Wallet authentication working!');
    console.log('User ID:', data2.user._id);
    console.log('User name:', data2.user.name);
    console.log('Wallet address:', data2.user.primaryWalletAddress);
  } else {
    console.log('');
    console.log('❌ FAILED! Authentication did not work.');
  }
}

testWalletFlow().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
