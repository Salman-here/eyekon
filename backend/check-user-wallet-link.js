/**
 * Check if user accounts are linked via wallet
 */

require('dotenv').config();
const mongoose = require('mongoose');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/eyekon';

const UserSchema = new mongoose.Schema({
  name: String,
  email: String,
  walletAddresses: [String],
  primaryWalletAddress: String,
}, { collection: 'users' });

async function checkWalletLink() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI);
    console.log('Connected successfully\n');

    const User = mongoose.model('User', UserSchema);

    // Find both users
    const emailUser = await User.findOne({ email: 'sal@gmail.com' });
    const walletUser = await User.findOne({ email: '0x0a2622d2f2d5bd7bac5ebe33117de1dc7b70c238@wallet.eyekon.io' });

    console.log('=== Email User (sal@gmail.com) ===');
    if (emailUser) {
      console.log(`ID: ${emailUser._id}`);
      console.log(`Name: ${emailUser.name}`);
      console.log(`Email: ${emailUser.email}`);
      console.log(`Wallet Addresses: ${JSON.stringify(emailUser.walletAddresses || [])}`);
      console.log(`Primary Wallet: ${emailUser.primaryWalletAddress || 'None'}`);
    } else {
      console.log('Not found');
    }

    console.log('\n=== Wallet User (0x0a26...c238) ===');
    if (walletUser) {
      console.log(`ID: ${walletUser._id}`);
      console.log(`Name: ${walletUser.name}`);
      console.log(`Email: ${walletUser.email}`);
      console.log(`Wallet Addresses: ${JSON.stringify(walletUser.walletAddresses || [])}`);
      console.log(`Primary Wallet: ${walletUser.primaryWalletAddress || 'None'}`);
    } else {
      console.log('Not found');
    }

    console.log('\n=== Analysis ===');
    if (emailUser && walletUser) {
      const wallet = '0x0a2622d2f2d5bd7bac5ebe33117de1dc7b70c238';
      const emailUserHasWallet = emailUser.walletAddresses?.includes(wallet.toLowerCase()) || 
                                 emailUser.primaryWalletAddress?.toLowerCase() === wallet.toLowerCase();
      
      if (emailUserHasWallet) {
        console.log('✓ Email user HAS the wallet linked');
      } else {
        console.log('✗ Email user does NOT have the wallet linked');
        console.log('\nThis is the problem! You have two separate accounts:');
        console.log('1. Email account (sal@gmail.com) - currently logged in');
        console.log('2. Wallet account (0x0a26...c238) - owns Top Interests');
        console.log('\nSolution: Link the wallet to your email account');
      }
    }

  } catch (error) {
    console.error('Error:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\nDisconnected from MongoDB');
  }
}

checkWalletLink();
