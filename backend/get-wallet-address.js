// Get wallet address from private key
const { ethers } = require('ethers');
require('dotenv').config();

const privateKey = process.env.PRIVATE_KEY;
if (!privateKey) {
  console.error('PRIVATE_KEY not found in .env');
  process.exit(1);
}

const wallet = new ethers.Wallet(privateKey);
console.log('Backend Wallet Address:', wallet.address);
