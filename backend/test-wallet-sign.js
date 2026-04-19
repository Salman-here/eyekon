const ethers = require('ethers');

// Test wallet (this is a well-known test private key from Hardhat - DO NOT use in production)
const privateKey = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const wallet = new ethers.Wallet(privateKey);

// Get message from command line argument and convert \n to actual newlines
const message = process.argv[2] ? process.argv[2].replace(/\\n/g, '\n') : 'Test message';

wallet.signMessage(message).then(signature => {
  console.log(JSON.stringify({
    address: wallet.address,
    message: message,
    signature: signature
  }, null, 2));
}).catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
