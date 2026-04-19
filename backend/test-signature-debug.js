const ethers = require('ethers');

// Test wallet
const privateKey = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const wallet = new ethers.Wallet(privateKey);

// Create a simple message
const message = "Welcome to EYEKON!\n\nSign this message to authenticate your wallet.\n\nWallet: 0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266\nNonce: test123\n\nThis request will not trigger a blockchain transaction or cost any gas fees.";

console.log('Wallet address:', wallet.address);
console.log('Message to sign:');
console.log(message);
console.log('');

wallet.signMessage(message).then(signature => {
  console.log('Signature:', signature);
  console.log('');
  
  // Verify the signature
  const recoveredAddress = ethers.verifyMessage(message, signature);
  console.log('Recovered address:', recoveredAddress);
  console.log('Match:', recoveredAddress.toLowerCase() === wallet.address.toLowerCase());
}).catch(err => {
  console.error('Error:', err);
});
